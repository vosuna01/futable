// net.cpp — ver net.h
#include "net.h"
#include "config.h"
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <esp_random.h>
#include <time.h>
#include <atomic>

#if __has_include("secrets.h")
  #include "secrets.h"
#else
  #warning "No hay secrets.h: usando secrets.example.h (no conectará a nada real)"
  #include "secrets.example.h"
#endif

namespace {

// La placa suma/quita goles y confirma la victoria cuando pulsa un ganador.
// Empezar la partida sigue haciéndose en la tablet.
enum CmdType : uint8_t { C_GOAL, C_RESULT };
struct Cmd {
  uint8_t type;
  uint8_t team;       // C_GOAL: equipo; C_RESULT: ganador
  int8_t delta;       // C_GOAL
  uint8_t post;       // C_GOAL: DEFENDER/FORWARD = gol de ese jugador, NO_POST = del equipo
  uint32_t round;     // partida en la que se pulsó (para no aplicarlo a la siguiente)
};

const char* TEAM[2] = {"blue", "red"};          // BARCA, MADRID
const char* POST[2] = {"defender", "forward"};

QueueHandle_t cmdQ;
SemaphoreHandle_t mtx;
LiveView V;                     // protegido por mtx
int pend[2] = {0, 0};           // goles locales sin confirmar (protegido por mtx)
std::atomic<int> inflight{0};   // comandos en cola o enviándose
// Gol que se está confirmando: su "pendiente" se descuenta en el mismo
// instante en que llega el marcador nuevo, para que la pantalla no parpadee.
const Cmd* finishing = nullptr;
bool pendDone = false;

// --- Estado de la tarea de red (solo la usa la tarea) ---
String token, userId, leagueId, seasonId, sessionId;
// Temporada de la sesión de la mesa (Liga o Copa pueden estar abiertas a la vez):
// los comandos y los goles para ganar salen de ella, no de "la primera activa".
String sessionSeason;
bool seasonStale = false;
uint32_t tokenAt = 0, tokenTtl = 0;
long revision = -1;
uint32_t curRound = 0;
String nextIds[4];
String courtIds[2][2];          // id de cada jugador en pista [equipo][puesto]
int seasonTarget = DEFAULT_TARGET;
uint32_t lastPoll = 0, dataAt = 0;
bool needNetCheck = false, netChecked = false;   // diagnóstico de red, una vez por conexión

struct Player { char id[37]; char name[NAME_LEN]; };
Player players[MAX_PLAYERS];
size_t nPlayers = 0;
bool playersStale = false;
uint32_t playersAt = 0;

WiFiClientSecure tls;
HTTPClient http;

// ---------------------------------------------------------------- utilidades
void lock() { xSemaphoreTake(mtx, portMAX_DELAY); }
void unlock() { xSemaphoreGive(mtx); }

void copyUtf8(char* dst, const char* src, size_t len) {
  strncpy(dst, src, len - 1);
  dst[len - 1] = '\0';
  size_t n = strlen(dst);
  if (strlen(src) > n) {                       // recortado: no dejar medio carácter
    while (n && (dst[n] & 0xC0) == 0x80) n--;
    dst[n] = '\0';
  }
}

void setErr(const char* e) {
  lock();
  if (*e && strcmp(e, V.err) != 0) Serial.printf("[net] %s\n", e);
  copyUtf8(V.err, e, sizeof(V.err));
  unlock();
}

void setNote(const char* n) {
  Serial.printf("[net] %s\n", n);
  lock();
  copyUtf8(V.note, n, sizeof(V.note));
  V.noteAt = millis();
  unlock();
}

String newUuid() {
  uint8_t u[16];
  esp_fill_random(u, sizeof(u));
  u[6] = (u[6] & 0x0F) | 0x40;
  u[8] = (u[8] & 0x3F) | 0x80;
  char s[37];
  snprintf(s, sizeof(s), "%02x%02x%02x%02x-%02x%02x-%02x%02x-%02x%02x-%02x%02x%02x%02x%02x%02x",
           u[0], u[1], u[2], u[3], u[4], u[5], u[6], u[7],
           u[8], u[9], u[10], u[11], u[12], u[13], u[14], u[15]);
  return String(s);
}

// ---------------------------------------------------------------- HTTP
int request(bool post, const String& path, const String& body, String& resp, bool auth,
            uint32_t timeoutMs = HTTP_TIMEOUT_MS) {
  http.setReuse(true);                 // mantiene la conexión TLS abierta: mucho más rápido
  http.setTimeout(timeoutMs);
  if (!http.begin(tls, String(SUPABASE_URL) + path)) return -100;
  http.addHeader("apikey", SUPABASE_ANON_KEY);
  http.addHeader("Content-Type", "application/json");
  if (auth) http.addHeader("Authorization", "Bearer " + token);
  int code = post ? http.POST(body) : http.GET();
  resp = code > 0 ? http.getString() : HTTPClient::errorToString(code);
  if (code < 0) {
    // "connection refused" agrupa cualquier fallo al abrir HTTPS: el error TLS
    // real dice si es la red (DNS, cortafuegos) o el certificado/hora.
    char e[100] = "";
    int te = tls.lastError(e, sizeof(e));
    Serial.printf("[net] HTTPS falló (%d): TLS %d %s · hora %s · señal %d dBm\n", code, te, e,
                  time(nullptr) > 1700000000 ? "ok" : "sin hora", WiFi.RSSI());
  }
  http.end();
  return code;
}

String apiMessage(const String& resp) {
  JsonDocument d;
  if (!deserializeJson(d, resp))
    for (const char* k : {"message", "msg", "error_description"}) {
      const char* m = d[k] | (const char*)nullptr;
      if (m) return String(m);
    }
  return resp.substring(0, 60);
}

// ---------------------------------------------------------------- sesión y datos
bool sessionOk() { return token.length() && millis() - tokenAt < tokenTtl; }

bool login() {
  JsonDocument b;
  b["email"] = DEVICE_EMAIL;
  b["password"] = DEVICE_PASSWORD;
  String body, resp;
  serializeJson(b, body);
  int code = request(true, "/auth/v1/token?grant_type=password", body, resp, false);
  if (code != 200) {
    Serial.printf("[net] Login HTTP %d: %s\n", code, apiMessage(resp).c_str());
    if (code < 0) needNetCheck = true;
    setErr(code == 400 ? "Login: email o contraseña" : "Login: sin conexión con la web");
    return false;
  }
  JsonDocument f;
  f["access_token"] = true; f["expires_in"] = true; f["user"]["id"] = true;
  JsonDocument d;
  if (deserializeJson(d, resp, DeserializationOption::Filter(f))) { setErr("Login: respuesta rara"); return false; }
  token = d["access_token"].as<String>();
  userId = d["user"]["id"].as<String>();
  uint32_t exp = d["expires_in"] | 3600;
  tokenAt = millis();
  tokenTtl = (exp > 300 ? exp - 120 : exp / 2) * 1000UL;
  Serial.println("[net] Sesión iniciada");
  return token.length() > 0;
}

bool loadLeague() {
#ifdef LEAGUE_ID
  leagueId = LEAGUE_ID;
  return true;
#else
  String resp;
  int code = request(false, "/rest/v1/league_memberships?select=league_id,role&active=eq.true&user_id=eq." + userId, "", resp, true);
  if (code == 401) { token = ""; return false; }
  JsonDocument d;
  if (code != 200 || deserializeJson(d, resp)) { setErr("No puedo leer la liga"); return false; }
  JsonArray a = d.as<JsonArray>();
  if (a.size() == 0) { setErr("La cuenta no es de ninguna liga"); return false; }
  if (a.size() > 1) { setErr("Varias ligas: define LEAGUE_ID"); return false; }
  leagueId = a[0]["league_id"].as<String>();
  const char* role = a[0]["role"] | "?";
  Serial.printf("[net] Liga OK, rol de la cuenta: %s\n", role);
  // admin y scoreboard (cuenta de tablet/marcador, migración 008) llevan la
  // partida; un jugador normal solo puede si está fichado en ella.
  if (strcmp(role, "admin") != 0 && strcmp(role, "scoreboard") != 0)
    setNote("Cuenta de jugador: usa una cuenta Tablet");
  return true;
#endif
}

bool loadSeason() {
  String resp;
  // Con sesión abierta, su temporada; si aún no hay sesión, la activa más reciente.
  String q = sessionSeason.length()
               ? "/rest/v1/seasons?select=id,name,target&id=eq." + sessionSeason
               : "/rest/v1/seasons?select=id,name,target&status=eq.active&order=starts_at.desc&limit=1&league_id=eq." + leagueId;
  int code = request(false, q, "", resp, true);
  if (code == 401) { token = ""; return false; }
  JsonDocument d;
  if (code != 200 || deserializeJson(d, resp)) { setErr("No puedo leer la temporada"); return false; }
  if (d.as<JsonArray>().size() == 0) { setErr("No hay temporada activa"); return false; }
  seasonId = d[0]["id"].as<String>();
  int target = d[0]["target"] | DEFAULT_TARGET;
  seasonTarget = target;
  lock(); V.target = target; unlock();
  Serial.printf("[net] Temporada \"%s\": partidas a %d goles\n", d[0]["name"] | "?", target);
  return true;
}

bool loadPlayers() {
  playersAt = millis();
  String resp;
  int code = request(false, "/rest/v1/players?select=id,name&league_id=eq." + leagueId, "", resp, true);
  if (code == 401) { token = ""; return false; }
  JsonDocument d;
  if (code != 200 || deserializeJson(d, resp)) { setErr("No puedo leer los jugadores"); return false; }
  nPlayers = 0;
  for (JsonObject p : d.as<JsonArray>()) {
    if (nPlayers >= MAX_PLAYERS) break;
    copyUtf8(players[nPlayers].id, p["id"] | "", sizeof(players[0].id));
    copyUtf8(players[nPlayers].name, p["name"] | "?", NAME_LEN);
    nPlayers++;
  }
  playersStale = false;
  Serial.printf("[net] %u jugadores cargados\n", (unsigned)nPlayers);
  return nPlayers > 0;
}

void playerName(const char* id, char* out) {
  for (size_t i = 0; i < nPlayers; i++)
    if (strcmp(players[i].id, id) == 0) { strcpy(out, players[i].name); return; }
  strcpy(out, "?");
  playersStale = true;                           // jugador nuevo: recargar lista
}

// Vuelca una fila de live_sessions (o null) en V.
void parseSession(JsonVariant row) {
  LiveView n;
  lock(); n = V; unlock();
  if (row.isNull() || strcmp(row["status"] | "active", "active") != 0) {
    sessionId = ""; revision = -1;
    n.session = false; n.court = false; n.queueLen = 0;
  } else {
    sessionId = row["id"].as<String>();
    // Si la mesa pasa de Liga a Copa (u otra temporada), se relee la temporada.
    String ss = row["season_id"] | "";
    if (ss.length() && ss != seasonId) { sessionSeason = ss; seasonStale = true; }
    revision = row["revision"] | -1L;
    JsonVariant st = row["state"];
    n.session = true;
    n.round = st["round"] | 0;
    JsonVariant court = st["court"];
    n.court = court.is<JsonObject>();
    // Goles para ganar: la app puede fijarlos por sesión (migración 010).
    n.bestOf = st["series"]["best_of"] | 0;
    for (uint8_t t = 0; t < 2; t++) n.seriesWins[t] = st["series"]["wins"][TEAM[t]] | 0;
    int stTarget = st["target"] | 0;
    n.target = stTarget > 0 ? stTarget : seasonTarget;
    for (uint8_t t = 0; t < 2; t++) {
      n.goals[t] = st["goals"][TEAM[t]] | 0;
      for (uint8_t p = 0; p < 2; p++) {
        n.pgoals[t][p] = 0;
        courtIds[t][p] = n.court ? court[TEAM[t]][POST[p]]["id"].as<String>() : String();
        if (n.court) playerName(courtIds[t][p].c_str(), n.names[t][p]);
        else n.names[t][p][0] = '\0';
      }
    }
    // Goleadores de la partida (migración 008): [{team, player}, ...]
    JsonArray goalLog = st["goal_log"].as<JsonArray>();
    for (JsonObject g : goalLog) {
      const char* gt = g["team"] | "";
      const char* gp = g["player"] | "";
      for (uint8_t t = 0; t < 2; t++)
        if (strcmp(gt, TEAM[t]) == 0)
          for (uint8_t p = 0; p < 2; p++)
            if (*gp && courtIds[t][p] == gp) n.pgoals[t][p]++;
    }
    JsonArray q = st["queue"].as<JsonArray>();
    n.queueLen = q.size();
    for (uint8_t i = 0; i < 4; i++) {
      nextIds[i] = i < q.size() ? q[i]["id"].as<String>() : String();
      if (i < q.size()) playerName(nextIds[i].c_str(), n.next[i]);
      else n.next[i][0] = '\0';
    }
  }
  curRound = n.round;
  lock();
  // Conserva los campos que gestiona la propia tarea.
  n.wifi = V.wifi; n.online = V.online;
  if (!n.session) n.target = seasonTarget;
  memcpy(n.err, V.err, sizeof(n.err));
  memcpy(n.note, V.note, sizeof(n.note)); n.noteAt = V.noteAt;
  V = n;
  if (finishing && finishing->type == C_GOAL && !pendDone) {
    pend[finishing->team] -= finishing->delta;
    pendDone = true;
  }
  unlock();
}

bool fetchSession() {
  String resp;
  int code = request(false, "/rest/v1/live_sessions?select=id,revision,status,season_id,state&status=eq.active&league_id=eq." + leagueId, "", resp, true);
  if (code == 401) { Serial.println("[net] Partida: sesión caducada, vuelvo a entrar"); token = ""; return false; }
  JsonDocument d;
  DeserializationError je = code == 200 ? deserializeJson(d, resp) : DeserializationError::Ok;
  if (code != 200 || je) {
    // Diagnóstico: código HTTP, error de JSON y memoria libre.
    Serial.printf("[net] Partida: HTTP %d, JSON %s, %u bytes de respuesta, heap libre %u: %s\n",
                  code, je.c_str(), (unsigned)resp.length(), (unsigned)ESP.getFreeHeap(),
                  resp.substring(0, 100).c_str());
    setErr("No puedo leer la partida");
    return false;
  }
  JsonArray a = d.as<JsonArray>();
  parseSession(a.size() ? a[0].as<JsonVariant>() : JsonVariant());
  // Traza solo cuando cambia lo que ve la placa.
  static String last;
  LiveView v;
  lock(); v = V; unlock();
  String now = String(v.session ? "abierta" : "sin sesión") + (v.court ? ", en juego " : ", sin partida ") +
               v.goals[0] + "-" + v.goals[1] + ", cola " + v.queueLen + ", ronda " + v.round +
               ", rev " + revision;
  if (now != last) { Serial.printf("[net] Partida: %s\n", now.c_str()); last = now; }
  setErr("");
  return true;
}

// ---------------------------------------------------------------- comandos
// Envía un comando a live_session_command. Reintenta con el MISMO operation_id
// si se pierde la respuesta (la web no lo duplica). Si otro móvil cambió la
// sesión entre medias, relee y reintenta solo si sigue siendo la misma partida.
void exec(const Cmd& c) {
  const char* action = c.type == C_GOAL ? "goal" : "result";
  if (c.round != curRound) { setNote("Partida cambiada: pulsación ignorada"); return; }
  if (!sessionId.length()) { setNote("No hay partida en directo"); return; }

  String op = newUuid();
  bool staleRetried = false;
  for (int attempt = 0; attempt < 4; attempt++) {
    JsonDocument b;
    b["p_league"] = leagueId;
    b["p_action"] = action;
    JsonObject in = b["p_input"].to<JsonObject>();
    in["operation_id"] = op;
    in["season_id"] = seasonId;
    in["session_id"] = sessionId;
    in["revision"] = revision;
    if (c.type == C_RESULT) in["winner"] = TEAM[c.team];
    if (c.type == C_GOAL) {
      in["team"] = TEAM[c.team];
      in["delta"] = c.delta;
      // El botón está en el puesto: se apunta a quien ocupa ese puesto ahora.
      if (c.post <= FORWARD && courtIds[c.team][c.post].length()) in["player"] = courtIds[c.team][c.post];
    }
    String body, resp;
    serializeJson(b, body);
    int code = request(true, "/rest/v1/rpc/live_session_command", body, resp, true);
    Serial.printf("[net] %s -> HTTP %d\n", action, code);

    if (code == 200) {
      if (c.type == C_RESULT) setNote("Victoria confirmada");
      JsonDocument d;
      if (!deserializeJson(d, resp)) {
        finishing = &c;
        parseSession(d.as<JsonVariant>());
        finishing = nullptr;
      }
      return;
    }
    if (code == 401) { token = ""; if (!login()) break; continue; }
    if (code < 0 || code >= 500) { vTaskDelay(pdMS_TO_TICKS(800)); continue; }   // misma op

    String m = apiMessage(resp);
    if (m.indexOf("ha cambiado") >= 0 && !staleRetried) {
      staleRetried = true;
      if (!fetchSession() || c.round != curRound) { setNote("Partida cambiada: pulsación ignorada"); return; }
      op = newUuid();                    // petición nueva con la revisión actual
      continue;
    }
    Serial.printf("[net] La web dice: %s\n", m.c_str());
    setNote(m.c_str());
    fetchSession();
    return;
  }
  setNote("Sin respuesta de la web");
}

// ---------------------------------------------------------------- señal de vida
// La tablet muestra «Marcador conectado» con estos latidos. Van por Realtime
// Broadcast (REST): no escriben en la base de datos ni necesitan migración.
// Plazo corto y sin reintentos: un latido perdido no importa, un gol sí.
uint32_t lastBeat = 0;

void heartbeat() {
  lastBeat = millis();
  LiveView v;
  lock(); v = V; unlock();
  JsonDocument b;
  JsonObject m = b["messages"].to<JsonArray>().add<JsonObject>();
  m["topic"] = "scoreboard:" + leagueId;
  m["event"] = "heartbeat";
  JsonObject p = m["payload"].to<JsonObject>();
  p["fw"] = FW_VERSION;
  p["rssi"] = WiFi.RSSI();
  p["uptime"] = millis() / 1000;
  p["pending"] = inflight.load();
  p["heap"] = ESP.getFreeHeap();
  p["err"] = v.err;
  String body, resp;
  serializeJson(b, body);
  int code = request(true, "/realtime/v1/api/broadcast", body, resp, true, 2000);
  if (code == 401) token = "";       // el siguiente ciclo vuelve a iniciar sesión
  else if (code < 200 || code >= 300) Serial.printf("[net] Latido: HTTP %d %s\n", code, apiMessage(resp).c_str());
}

// ---------------------------------------------------------------- WiFi (diagnóstico)
const char* wifiReason(uint8_t r) {
  switch (r) {
    case 2: case 202: return "contraseña o seguridad no aceptada";
    case 15: case 204: return "contraseña incorrecta (handshake)";
    case 201: return "no encuentra la red (¿nombre? ¿solo 5 GHz?)";
    case 200: case 8: return "el router la ha desconectado";
    case 203: return "fallo de asociación";
    case 205: return "conexión fallida";
    default: return "";
  }
}

void onWifiEvent(WiFiEvent_t e, WiFiEventInfo_t info) {
  if (e == ARDUINO_EVENT_WIFI_STA_DISCONNECTED) {
    uint8_t r = info.wifi_sta_disconnected.reason;
    Serial.printf("[wifi] Desconectado, motivo %u %s\n", r, wifiReason(r));
  } else if (e == ARDUINO_EVENT_WIFI_STA_CONNECTED) {
    Serial.println("[wifi] Asociado al router, esperando IP...");
  }
}

// Busca la red configurada: si no aparece suele ser 5 GHz (el ESP32 solo usa
// 2,4 GHz), un nombre mal escrito o poca señal.
void scanWifi() {
  Serial.println("[wifi] 15 s sin conexión: buscando redes...");
  WiFi.disconnect();                   // no se puede escanear mientras intenta conectar
  vTaskDelay(pdMS_TO_TICKS(100));
  int n = WiFi.scanNetworks(false, true);
  if (n < 0) { Serial.printf("[wifi] No se pudo escanear (%d)\n", n); WiFi.begin(WIFI_SSID, WIFI_PASS); return; }
  bool found = false;
  for (int i = 0; i < n; i++)
    if (WiFi.SSID(i) == WIFI_SSID) {
      found = true;
      Serial.printf("[wifi] Red encontrada: señal %d dBm, canal %d%s\n", (int)WiFi.RSSI(i), (int)WiFi.channel(i),
                    WiFi.RSSI(i) < -75 ? " (señal débil: acerca la placa o el router)" : "");
    }
  if (!found) Serial.printf("[wifi] La red configurada no aparece entre %d redes de 2,4 GHz\n", n);
  WiFi.scanDelete();
  WiFi.begin(WIFI_SSID, WIFI_PASS);   // vuelve a intentarlo tras el escaneo
}

// Cuando no se puede abrir HTTPS, averigua por qué: DNS, salida bloqueada o
// portal cautivo (red que pide aceptar condiciones en el navegador).
void netCheck() {
  String host = String(SUPABASE_URL);
  host.replace("https://", "");
  host.replace("/", "");
  Serial.printf("[diag] IP %s · puerta de enlace %s · DNS %s\n", WiFi.localIP().toString().c_str(),
                WiFi.gatewayIP().toString().c_str(), WiFi.dnsIP().toString().c_str());
  IPAddress ip;
  bool dns = WiFi.hostByName(host.c_str(), ip);
  Serial.printf("[diag] DNS de Supabase: %s\n", dns ? ip.toString().c_str() : "NO RESUELVE");
  WiFiClient tcp;
  tcp.setTimeout(5);
  Serial.printf("[diag] TCP a Supabase:443: %s\n", dns && tcp.connect(ip, 443) ? "ok" : "BLOQUEADO");
  tcp.stop();
  Serial.printf("[diag] TCP a 1.1.1.1:443: %s\n", tcp.connect(IPAddress(1, 1, 1, 1), 443) ? "ok" : "BLOQUEADO");
  tcp.stop();
  // Internet abierta responde 204; un portal cautivo responde con su página.
  HTTPClient h;
  WiFiClient plain;
  h.setTimeout(5000);
  int code = h.begin(plain, "http://connectivitycheck.gstatic.com/generate_204") ? h.GET() : -100;
  String where = h.getLocation();
  h.end();
  Serial.printf("[diag] Prueba de portal: HTTP %d%s%s\n", code,
                code == 204 ? " (internet abierta)" : code > 0 ? " (PORTAL CAUTIVO o proxy) " : " (sin salida)",
                where.c_str());
}

// Redes que bloquean NTP: sin hora, el certificado de Supabase no se puede
// validar y todo HTTPS falla ("connection refused"). Se lee la cabecera Date
// de la propia web con una conexión sin verificar, que solo sirve para eso
// (no envía credenciales); después todo sigue con el certificado verificado.
bool timeFromHttps() {
  WiFiClientSecure c;
  c.setInsecure();
  HTTPClient h;
  h.setTimeout(HTTP_TIMEOUT_MS);
  if (!h.begin(c, String(SUPABASE_URL) + "/auth/v1/health")) return false;
  const char* keys[] = {"Date"};
  h.collectHeaders(keys, 1);
  h.addHeader("apikey", SUPABASE_ANON_KEY);
  int code = h.GET();
  String date = h.header("Date");
  h.end();
  Serial.printf("[wifi] Hora por HTTPS: HTTP %d, Date \"%s\"\n", code, date.c_str());
  if (code <= 0) {
    Serial.println("[wifi] Ni siquiera sin verificar se llega a la web: la red bloquea la salida");
    return false;
  }
  struct tm t = {};
  if (!strptime(date.c_str(), "%a, %d %b %Y %H:%M:%S", &t)) return false;
  setenv("TZ", "UTC0", 1); tzset();      // la cabecera Date va en UTC
  time_t s = mktime(&t);
  setenv("TZ", TZ_INFO, 1); tzset();
  if (s < 1700000000) return false;
  timeval tv = {s, 0};
  settimeofday(&tv, nullptr);
  Serial.println("[wifi] Hora ajustada desde la web");
  return true;
}

void task(void*) {
#if TLS_INSECURE
  tls.setInsecure();
#else
  tls.useBuiltinCACertBundle();
#endif
  uint32_t wifiSince = 0, lostSince = millis();
  bool scanned = false, ntpLogged = false;
  for (;;) {
    bool wifi = WiFi.status() == WL_CONNECTED;
    lock(); V.wifi = wifi; if (!wifi) V.online = false; unlock();
    if (!wifi) {
      if (wifiSince) { lostSince = millis(); scanned = false; }
      wifiSince = 0;
      // Tras 15 s sin WiFi, busca la red una vez para saber si se ve y con qué señal.
      if (!scanned && millis() - lostSince > 15000) { scanned = true; scanWifi(); }
      vTaskDelay(pdMS_TO_TICKS(500));
      continue;
    }
    if (!wifiSince) {
      wifiSince = millis();
      ntpLogged = false;
      netChecked = false;
      Serial.printf("[wifi] Conectado en %lu s · IP %s · señal %d dBm · canal %d\n",
                    (unsigned long)((millis() - lostSince) / 1000), WiFi.localIP().toString().c_str(),
                    (int)WiFi.RSSI(), (int)WiFi.channel());
    }
    // El certificado HTTPS se comprueba con la hora: se espera a NTP hasta 30 s.
    if (time(nullptr) < 1700000000 && millis() - wifiSince < 30000) { vTaskDelay(pdMS_TO_TICKS(300)); continue; }
    if (!ntpLogged) {
      ntpLogged = true;
      if (time(nullptr) >= 1700000000) Serial.println("[wifi] Hora NTP ok");
      else {
        Serial.println("[wifi] Sin hora NTP tras 30 s (¿puerto 123 bloqueado?): la pido a la web");
        timeFromHttps();
      }
    }

    // Cada DATA_REFRESH_MS relee temporada (goles para ganar) y jugadores.
    if (dataAt && millis() - dataAt > DATA_REFRESH_MS) { seasonId = ""; nPlayers = 0; dataAt = 0; }
    if (seasonStale) { seasonStale = false; seasonId = ""; }   // la mesa cambió de temporada
    bool ok = (sessionOk() || login())
           && (leagueId.length() || loadLeague())
           && (seasonId.length() || loadSeason())
           && (nPlayers || loadPlayers());
    if (ok && !dataAt) { dataAt = millis(); lastPoll = 0; }
    lock(); V.online = ok; unlock();
    if (!ok) {
      if (needNetCheck && !netChecked) { netChecked = true; netCheck(); }
      vTaskDelay(pdMS_TO_TICKS(RETRY_MS));
      continue;
    }

    if (playersStale && millis() - playersAt > 30000 && loadPlayers()) lastPoll = 0;

    Cmd c;
    if (xQueueReceive(cmdQ, &c, 0) == pdTRUE) {
      pendDone = false;
      exec(c);
      if (c.type == C_GOAL && !pendDone) { lock(); pend[c.team] -= c.delta; unlock(); }
      inflight--;
      lastPoll = millis();
      continue;
    }
    if (millis() - lastPoll >= POLL_MS) {
      fetchSession();
      lastPoll = millis();
      continue;                          // vuelve a mirar la cola antes del latido
    }
    if (millis() - lastBeat >= HEARTBEAT_MS && uxQueueMessagesWaiting(cmdQ) == 0) heartbeat();
    xQueuePeek(cmdQ, &c, pdMS_TO_TICKS(50));   // despierta en cuanto haya una pulsación
  }
}

void send(const Cmd& c) {
  inflight++;
  lock(); if (c.type == C_GOAL) pend[c.team] += c.delta; unlock();
  if (xQueueSend(cmdQ, &c, 0) != pdTRUE) {
    inflight--;
    lock(); if (c.type == C_GOAL) pend[c.team] -= c.delta; unlock();
  }
}

uint32_t roundNow() { lock(); uint32_t r = V.round; unlock(); return r; }

}  // namespace

void Net::begin() {
  mtx = xSemaphoreCreateMutex();
  cmdQ = xQueueCreate(16, sizeof(Cmd));
  memset(&V, 0, sizeof(V));
  V.target = DEFAULT_TARGET;

  WiFi.persistent(false);              // no reescribir la flash en cada arranque
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);                // sin ahorro de energía: conecta y responde más rápido
  WiFi.setAutoReconnect(true);
  // Con varios routers con el mismo nombre, conecta al que mejor se oye.
  WiFi.setScanMethod(WIFI_ALL_CHANNEL_SCAN);
  WiFi.setSortMethod(WIFI_CONNECT_AP_BY_SIGNAL);
  WiFi.onEvent(onWifiEvent);
  Serial.println("[wifi] Conectando...");
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  configTzTime(TZ_INFO, NTP_SERVER);

  xTaskCreatePinnedToCore(task, "net", 16384, nullptr, 1, nullptr, 0);
}

LiveView Net::view() {
  lock();
  LiveView v = V;
  v.pending[0] = pend[0]; v.pending[1] = pend[1];   // misma foto que el marcador
  unlock();
  return v;
}

void Net::goal(uint8_t team, int delta, uint8_t post) { send({C_GOAL, team, (int8_t)delta, post, roundNow()}); }
void Net::result(uint8_t winner) { send({C_RESULT, winner, 0, NO_POST, roundNow()}); }
bool Net::busy() { return inflight > 0; }
