// net.cpp — ver net.h
//
// Dos tareas, cada una con su propia conexión HTTPS persistente:
//
//   «cmd»  (prioridad 2): solo envía goles y confirmaciones. Cuando no hay
//          nada que enviar, manda el latido cada HEARTBEAT_MS por la MISMA
//          conexión, que así se mantiene abierta (sin handshake TLS de ~1-2 s
//          en el siguiente gol) y la tablet ve justo el camino que importa.
//   «poll» (prioridad 1): inicia sesión, carga liga/temporada/jugadores y lee
//          la partida cada POLL_MS con un plazo corto.
//
// Antes todo iba en una sola tarea en serie: una lectura atascada (hasta 8 s de
// timeout, más reintentos) retrasaba los goles y se comía los latidos, y la
// tablet daba la placa por perdida aunque siguiera viva.
//
// Todo el estado de red compartido (token, sesión, revisión, jugadores en
// pista...) va protegido por netMtx; lo que lee la pantalla, por viewMtx.
#include "net.h"
#include "config.h"
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <esp_random.h>
#include <time.h>
#include <atomic>

#if !TLS_INSECURE
// Paquete de certificados raíz de Mozilla que el core ESP32 (3.x) ya lleva
// compilado dentro de mbedTLS. Así se verifica supabase.co sin fijar un
// certificado concreto que caduque o cambie de CA.
extern const uint8_t rootCaBundleStart[] asm("_binary_x509_crt_bundle_start");
extern const uint8_t rootCaBundleEnd[] asm("_binary_x509_crt_bundle_end");
#endif

#if __has_include("secrets.h")
  #include "secrets.h"
#else
  #warning "No hay secrets.h: usando secrets.example.h (no conectará a nada real)"
  #include "secrets.example.h"
#endif

namespace {

enum CmdType : uint8_t { C_GOAL, C_RESULT };
struct Cmd {
  uint8_t type;
  uint8_t team;       // C_GOAL: equipo; C_RESULT: ganador
  int8_t delta;       // C_GOAL
  uint8_t post;       // C_GOAL: DEFENDER/FORWARD = gol de ese jugador, NO_POST = del equipo
  uint32_t round;     // partida en la que se pulsó (para no aplicarlo a la siguiente)
  uint32_t at;        // millis() de la pulsación (para medir la latencia real)
};

const char* TEAM[2] = {"blue", "red"};          // BARCA, MADRID
const char* POST[2] = {"defender", "forward"};

QueueHandle_t cmdQ;
SemaphoreHandle_t viewMtx;      // V, pend
SemaphoreHandle_t netMtx;       // estado de red compartido entre las dos tareas
SemaphoreHandle_t loginMtx;     // un solo login a la vez
LiveView V;
int pend[2] = {0, 0};           // goles locales sin confirmar
std::atomic<int> inflight{0};   // comandos en cola o enviándose
// El pendiente del comando en curso ya se ha descontado (viewMtx). Lo pone
// parseSession en el mismo instante en que entra el marcador nuevo; si no llega
// a hacerlo, cmdTask lo descuenta al terminar, sea cual sea el motivo. Así
// ninguna salida puede dejar un gol fantasma sumado en pantalla.
bool pendSettled = false;
std::atomic<uint32_t> lastPressAt{0};    // millis() de la última pulsación

// --- Estado de red compartido (netMtx) ---
String token, userId, leagueId, seasonId, sessionId, sessionSeason;
bool seasonStale = false;
uint32_t tokenAt = 0, tokenTtl = 0;
long revision = -1;
uint32_t curRound = 0;
String courtIds[2][2];          // id de cada jugador en pista [equipo][puesto]
int seasonTarget = DEFAULT_TARGET;

struct Player { char id[37]; char name[NAME_LEN]; };
Player players[MAX_PLAYERS];
size_t nPlayers = 0;
bool playersStale = false;
uint32_t playersAt = 0;

// --- Métricas para el latido (solo enteros atómicos) ---
std::atomic<uint32_t> lastCmdMs{0};      // pulsación -> respuesta del último comando
std::atomic<uint32_t> lastPollOkAt{0};   // millis() de la última lectura correcta
std::atomic<uint32_t> netFails{0};       // peticiones sin respuesta (timeout/red)
std::atomic<uint32_t> wifiDrops{0};      // desconexiones de WiFi desde el arranque

// Una conexión por tarea: HTTPClient y WiFiClientSecure no son reentrantes.
struct Conn {
  WiFiClientSecure tls;
  HTTPClient http;
  void setup() {
#if TLS_INSECURE
    tls.setInsecure();
#else
    // setCACertBundle carga el paquete en una variable global de mbedTLS (libera
    // la anterior): se llama desde begin(), antes de arrancar las tareas, para
    // que nunca coincida con un handshake en curso.
    tls.setCACertBundle(rootCaBundleStart, rootCaBundleEnd - rootCaBundleStart);
#endif
    // Por defecto el handshake TLS espera hasta 120 s: un microcorte de WiFi a
    // mitad lo dejaba colgado ~2 min (visto en producción el 21/12). Con 5 s se
    // corta y se reintenta en el siguiente ciclo.
    tls.setHandshakeTimeout(5);
    // Conexión viva: TCP keepalive para que los routers no la corten en silencio.
    http.setReuse(true);
  }
};
Conn pollConn, cmdConn;

// ---------------------------------------------------------------- utilidades
void vLock() { xSemaphoreTake(viewMtx, portMAX_DELAY); }
void vUnlock() { xSemaphoreGive(viewMtx); }
void nLock() { xSemaphoreTake(netMtx, portMAX_DELAY); }
void nUnlock() { xSemaphoreGive(netMtx); }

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
  vLock();
  if (*e && strcmp(e, V.err) != 0) Serial.printf("[net] %s\n", e);
  copyUtf8(V.err, e, sizeof(V.err));
  vUnlock();
}

void setNote(const char* n) {
  Serial.printf("[net] %s\n", n);
  vLock();
  copyUtf8(V.note, n, sizeof(V.note));
  V.noteAt = millis();
  vUnlock();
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

String currentToken() { nLock(); String t = token; nUnlock(); return t; }
void dropToken(const String& seen) {           // solo si nadie lo ha renovado ya
  nLock(); if (token == seen) token = ""; nUnlock();
}

// ---------------------------------------------------------------- HTTP
int request(Conn& c, bool post, const String& path, const String& body, String& resp,
            const String& bearer, uint32_t timeoutMs) {
  c.http.setTimeout(timeoutMs);
  c.http.setConnectTimeout(timeoutMs);
  if (!c.http.begin(c.tls, String(SUPABASE_URL) + path)) return -100;
  c.http.addHeader("apikey", SUPABASE_ANON_KEY);
  c.http.addHeader("Content-Type", "application/json");
  if (bearer.length()) c.http.addHeader("Authorization", "Bearer " + bearer);
  int code = post ? c.http.POST(body) : c.http.GET();
  resp = code > 0 ? c.http.getString() : HTTPClient::errorToString(code);
  if (code < 0) {
    netFails++;
    char e[100] = "";
    int te = c.tls.lastError(e, sizeof(e));
    Serial.printf("[net] HTTPS falló (%d) en %s: TLS %d %s · hora %s · señal %d dBm\n", code,
                  path.substring(0, 32).c_str(), te, e, time(nullptr) > 1700000000 ? "ok" : "sin hora",
                  WiFi.RSSI());
    c.tls.stop();                              // conexión dudosa: la próxima, nueva
  }
  c.http.end();                                // con setReuse(true) deja el socket abierto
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
bool sessionOk() {
  nLock();
  bool ok = token.length() && millis() - tokenAt < tokenTtl;
  nUnlock();
  return ok;
}

// Cualquiera de las dos tareas puede renovar la sesión; loginMtx evita dos
// logins simultáneos y la segunda reutiliza el token que obtuvo la primera.
bool login(Conn& c) {
  xSemaphoreTake(loginMtx, portMAX_DELAY);
  if (sessionOk()) { xSemaphoreGive(loginMtx); return true; }
  JsonDocument b;
  b["email"] = DEVICE_EMAIL;
  b["password"] = DEVICE_PASSWORD;
  String body, resp;
  serializeJson(b, body);
  int code = request(c, true, "/auth/v1/token?grant_type=password", body, resp, "", HTTP_TIMEOUT_MS);
  bool ok = false;
  if (code != 200) {
    Serial.printf("[net] Login HTTP %d: %s\n", code, apiMessage(resp).c_str());
    setErr(code == 400 ? "Login: email o contraseña" : "Login: sin conexión con la web");
  } else {
    JsonDocument f;
    f["access_token"] = true; f["expires_in"] = true; f["user"]["id"] = true;
    JsonDocument d;
    if (deserializeJson(d, resp, DeserializationOption::Filter(f))) setErr("Login: respuesta rara");
    else {
      uint32_t exp = d["expires_in"] | 3600;
      nLock();
      token = d["access_token"].as<String>();
      userId = d["user"]["id"].as<String>();
      tokenAt = millis();
      tokenTtl = (exp > 300 ? exp - 120 : exp / 2) * 1000UL;
      ok = token.length() > 0;
      nUnlock();
      Serial.println("[net] Sesión iniciada");
    }
  }
  xSemaphoreGive(loginMtx);
  return ok;
}

bool loadLeague(Conn& c) {
#ifdef LEAGUE_ID
  nLock(); leagueId = LEAGUE_ID; nUnlock();
  return true;
#else
  String resp, t = currentToken(), uid;
  nLock(); uid = userId; nUnlock();
  int code = request(c, false, "/rest/v1/league_memberships?select=league_id,role&active=eq.true&user_id=eq." + uid,
                     "", resp, t, HTTP_TIMEOUT_MS);
  if (code == 401) { dropToken(t); return false; }
  JsonDocument d;
  if (code != 200 || deserializeJson(d, resp)) { setErr("No puedo leer la liga"); return false; }
  JsonArray a = d.as<JsonArray>();
  if (a.size() == 0) { setErr("La cuenta no es de ninguna liga"); return false; }
  if (a.size() > 1) { setErr("Varias ligas: define LEAGUE_ID"); return false; }
  nLock(); leagueId = a[0]["league_id"].as<String>(); nUnlock();
  const char* role = a[0]["role"] | "?";
  Serial.printf("[net] Liga OK, rol de la cuenta: %s\n", role);
  if (strcmp(role, "admin") != 0 && strcmp(role, "scoreboard") != 0)
    setNote("Cuenta de jugador: usa una cuenta Tablet");
  return true;
#endif
}

bool loadSeason(Conn& c) {
  String resp, t = currentToken(), ss, lg;
  nLock(); ss = sessionSeason; lg = leagueId; nUnlock();
  // Con sesión abierta, su temporada; si aún no hay sesión, la activa más reciente.
  String q = ss.length()
               ? "/rest/v1/seasons?select=id,name,target&id=eq." + ss
               : "/rest/v1/seasons?select=id,name,target&status=eq.active&order=starts_at.desc&limit=1&league_id=eq." + lg;
  int code = request(c, false, q, "", resp, t, HTTP_TIMEOUT_MS);
  if (code == 401) { dropToken(t); return false; }
  JsonDocument d;
  if (code != 200 || deserializeJson(d, resp)) { setErr("No puedo leer la temporada"); return false; }
  if (d.as<JsonArray>().size() == 0) { setErr("No hay temporada activa"); return false; }
  int target = d[0]["target"] | DEFAULT_TARGET;
  nLock();
  seasonId = d[0]["id"].as<String>();
  seasonTarget = target;
  nUnlock();
  vLock(); V.target = target; vUnlock();
  Serial.printf("[net] Temporada \"%s\": partidas a %d goles\n", d[0]["name"] | "?", target);
  return true;
}

bool loadPlayers(Conn& c) {
  String resp, t = currentToken(), lg;
  nLock(); lg = leagueId; playersAt = millis(); nUnlock();
  int code = request(c, false, "/rest/v1/players?select=id,name&league_id=eq." + lg, "", resp, t, HTTP_TIMEOUT_MS);
  if (code == 401) { dropToken(t); return false; }
  JsonDocument d;
  if (code != 200 || deserializeJson(d, resp)) { setErr("No puedo leer los jugadores"); return false; }
  nLock();
  nPlayers = 0;
  for (JsonObject p : d.as<JsonArray>()) {
    if (nPlayers >= MAX_PLAYERS) break;
    copyUtf8(players[nPlayers].id, p["id"] | "", sizeof(players[0].id));
    copyUtf8(players[nPlayers].name, p["name"] | "?", NAME_LEN);
    nPlayers++;
  }
  playersStale = false;
  size_t n = nPlayers;
  nUnlock();
  Serial.printf("[net] %u jugadores cargados\n", (unsigned)n);
  return n > 0;
}

// Con netMtx tomado.
void playerName(const char* id, char* out) {
  for (size_t i = 0; i < nPlayers; i++)
    if (strcmp(players[i].id, id) == 0) { strcpy(out, players[i].name); return; }
  strcpy(out, "?");
  playersStale = true;                           // jugador nuevo: recargar lista
}

// Vuelca una fila de live_sessions (o null) en V. `confirmed` es el gol cuya
// respuesta trae esta fila: su "pendiente" se descuenta en el mismo instante en
// que llega el marcador nuevo, para que la pantalla no parpadee.
// Una lectura más antigua que la última conocida se descarta: las dos tareas
// pueden traer filas fuera de orden.
bool parseSession(JsonVariant row, const Cmd* confirmed) {
  LiveView n;
  vLock(); n = V; vUnlock();
  nLock();
  bool active = !row.isNull() && strcmp(row["status"] | "active", "active") == 0;
  if (active) {
    String id = row["id"].as<String>();
    long rev = row["revision"] | -1L;
    if (id == sessionId && rev < revision) { nUnlock(); return false; }   // fila vieja
  }
  if (!active) {
    sessionId = ""; revision = -1;
    n.session = false; n.court = false; n.queueLen = 0;
    for (uint8_t t = 0; t < 2; t++) for (uint8_t p = 0; p < 2; p++) courtIds[t][p] = String();
  } else {
    sessionId = row["id"].as<String>();
    String ss = row["season_id"] | "";
    if (ss.length() && ss != seasonId) { sessionSeason = ss; seasonStale = true; }
    revision = row["revision"] | -1L;
    JsonVariant st = row["state"];
    n.session = true;
    n.round = st["round"] | 0;
    JsonVariant court = st["court"];
    n.court = court.is<JsonObject>();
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
      if (i < q.size()) playerName(q[i]["id"] | "", n.next[i]);
      else n.next[i][0] = '\0';
    }
  }
  curRound = n.round;
  int target = seasonTarget;

  // Sin soltar netMtx: si no, la otra tarea podría publicar una fila más nueva
  // entre medias y esta la pisaría en pantalla. (Orden siempre netMtx -> viewMtx.)
  vLock();
  n.wifi = V.wifi; n.online = V.online;          // los gestiona la tarea de sondeo
  if (!n.session) n.target = target;
  memcpy(n.err, V.err, sizeof(n.err));
  memcpy(n.note, V.note, sizeof(n.note)); n.noteAt = V.noteAt;
  V = n;
  if (confirmed && confirmed->type == C_GOAL && !pendSettled) {
    pend[confirmed->team] -= confirmed->delta;
    pendSettled = true;
  }
  vUnlock();
  nUnlock();
  return true;
}

bool fetchSession(Conn& c, uint32_t timeoutMs) {
  String resp, t = currentToken(), lg;
  nLock(); lg = leagueId; nUnlock();
  int code = request(c, false, "/rest/v1/live_sessions?select=id,revision,status,season_id,state&status=eq.active&league_id=eq." + lg,
                     "", resp, t, timeoutMs);
  if (code == 401) { Serial.println("[net] Partida: sesión caducada, vuelvo a entrar"); dropToken(t); return false; }
  JsonDocument d;
  DeserializationError je = code == 200 ? deserializeJson(d, resp) : DeserializationError::Ok;
  if (code != 200 || je) {
    Serial.printf("[net] Partida: HTTP %d, JSON %s, %u bytes, heap libre %u: %s\n",
                  code, je.c_str(), (unsigned)resp.length(), (unsigned)ESP.getFreeHeap(),
                  resp.substring(0, 100).c_str());
    setErr("No puedo leer la partida");
    return false;
  }
  JsonArray a = d.as<JsonArray>();
  parseSession(a.size() ? a[0].as<JsonVariant>() : JsonVariant(), nullptr);
  lastPollOkAt = millis();
  static String last;                            // traza solo cuando cambia
  LiveView v;
  vLock(); v = V; vUnlock();
  String now = String(v.session ? "abierta" : "sin sesión") + (v.court ? ", en juego " : ", sin partida ") +
               v.goals[0] + "-" + v.goals[1] + ", cola " + v.queueLen + ", ronda " + v.round;
  if (now != last) { Serial.printf("[net] Partida: %s\n", now.c_str()); last = now; }
  setErr("");
  return true;
}

// ---------------------------------------------------------------- comandos
uint32_t cmdWifiDrops = 0;       // cortes de WiFi vistos por la conexión de comandos

// Tras un corte de WiFi el socket antiguo está muerto aunque parezca abierto:
// se cierra para no gastar un intento entero esperando una respuesta.
void refreshCmdConn() {
  uint32_t drops = wifiDrops.load();
  if (drops != cmdWifiDrops) { cmdWifiDrops = drops; cmdConn.tls.stop(); }
}

// Envía un gol o una victoria e insiste mientras siga siendo la misma partida y
// no hayan pasado CMD_MAX_AGE_MS desde la pulsación (cuenta desde que se pulsó,
// así una cola atascada caduca entera a la vez y no va sumando esperas).
//
// Un reintento por respuesta perdida repite la petición EXACTA (mismo
// operation_id y mismo contenido): si la web ya la aplicó, devuelve el resultado
// sin duplicarla. Solo si la web contesta que la sesión ha cambiado (rechazo
// seguro: no la aplicó) se relee y se prepara una petición nueva.
void exec(const Cmd& c) {
  const char* action = c.type == C_GOAL ? "goal" : "result";
  String body;                   // petición en curso; vacía = hay que prepararla
  uint32_t tries = 0;
  while (millis() - c.at < CMD_MAX_AGE_MS) {
    if (WiFi.status() != WL_CONNECTED) { vTaskDelay(pdMS_TO_TICKS(100)); continue; }   // microcorte: espera
    refreshCmdConn();
    if (!sessionOk() && !login(cmdConn)) { vTaskDelay(pdMS_TO_TICKS(CMD_RETRY_MS)); continue; }

    String t;
    if (!body.length()) {
      JsonDocument b;
      nLock();
      bool sameRound = c.round == curRound, open = sessionId.length() > 0;
      b["p_league"] = leagueId;
      b["p_action"] = action;
      JsonObject in = b["p_input"].to<JsonObject>();
      in["operation_id"] = newUuid();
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
      nUnlock();
      if (!open) { setNote("No hay partida en directo"); return; }
      if (!sameRound) { setNote("Partida cambiada: pulsación ignorada"); return; }
      serializeJson(b, body);
    }

    String resp;
    t = currentToken();
    uint32_t t0 = millis();
    tries++;
    int code = request(cmdConn, true, "/rest/v1/rpc/live_session_command", body, resp, t, CMD_TIMEOUT_MS);
    Serial.printf("[net] %s -> HTTP %d en %lu ms (pulsado hace %lu ms, intento %lu)\n", action, code,
                  (unsigned long)(millis() - t0), (unsigned long)(millis() - c.at), (unsigned long)tries);

    if (code == 200) {
      lastCmdMs = millis() - c.at;
      if (c.type == C_RESULT) setNote("Victoria confirmada");
      JsonDocument d;
      if (!deserializeJson(d, resp)) parseSession(d.as<JsonVariant>(), &c);
      return;
    }
    if (code == 401) { dropToken(t); continue; }
    if (code < 0 || code >= 500 || code == 408 || code == 429) {   // sin respuesta: misma petición
      vTaskDelay(pdMS_TO_TICKS(CMD_RETRY_MS));
      continue;
    }

    String m = apiMessage(resp);
    if (m.indexOf("ha cambiado") >= 0) {
      Serial.println("[net] Otro dispositivo cambió la sesión: releo y reintento");
      if (!fetchSession(cmdConn, CMD_TIMEOUT_MS)) vTaskDelay(pdMS_TO_TICKS(CMD_RETRY_MS));
      body = "";                 // petición nueva con la revisión actual
      continue;
    }
    Serial.printf("[net] La web dice: %s\n", m.c_str());
    setNote(m.c_str());
    fetchSession(cmdConn, CMD_TIMEOUT_MS);       // muestra lo que la web sí tiene
    return;
  }
  Serial.printf("[net] %s abandonado tras %lu ms\n", action, (unsigned long)(millis() - c.at));
  setNote(c.type == C_GOAL ? "Gol NO enviado: revisa el marcador" : "Victoria NO enviada: vuelve a pulsar");
}

// ---------------------------------------------------------------- señal de vida
// Por Realtime Broadcast (REST): no escribe en la base de datos. Va por la
// conexión de comandos para mantenerla abierta y caliente.
void heartbeat() {
  LiveView v;
  vLock(); v = V; vUnlock();
  String lg, t = currentToken();
  nLock(); lg = leagueId; nUnlock();
  if (!lg.length() || !t.length()) return;
  JsonDocument b;
  JsonObject m = b["messages"].to<JsonArray>().add<JsonObject>();
  m["topic"] = "scoreboard:" + lg;
  m["event"] = "heartbeat";
  JsonObject p = m["payload"].to<JsonObject>();
  p["fw"] = FW_VERSION;
  p["rssi"] = WiFi.RSSI();
  p["uptime"] = millis() / 1000;
  p["pending"] = inflight.load();
  p["heap"] = ESP.getFreeHeap();
  p["block"] = ESP.getMaxAllocHeap();       // mayor bloque libre: lo que necesita un handshake TLS
  p["minheap"] = ESP.getMinFreeHeap();      // mínimo desde el arranque
  p["err"] = v.err;
  p["lat"] = lastCmdMs.load();                                   // ms del último gol
  uint32_t ok = lastPollOkAt.load();
  p["poll"] = ok ? (long)((millis() - ok) / 1000) : -1L;          // s desde la última lectura
  p["fails"] = netFails.load();
  p["drops"] = wifiDrops.load();
  String body, resp;
  serializeJson(b, body);
  int code = request(cmdConn, true, "/realtime/v1/api/broadcast", body, resp, t, BEAT_TIMEOUT_MS);
  if (code == 401) dropToken(t);
  else if (code < 200 || code >= 300) Serial.printf("[net] Latido: HTTP %d %s\n", code, apiMessage(resp).c_str());
}

void cmdTask(void*) {
  uint32_t lastBeat = 0;
  for (;;) {
    Cmd c;
    uint32_t since = millis() - lastBeat;
    TickType_t wait = pdMS_TO_TICKS(since >= HEARTBEAT_MS ? 0 : HEARTBEAT_MS - since);
    if (xQueueReceive(cmdQ, &c, wait) == pdTRUE) {
      vLock(); pendSettled = false; vUnlock();
      exec(c);
      vLock();
      if (c.type == C_GOAL && !pendSettled) pend[c.team] -= c.delta;
      pendSettled = true;
      vUnlock();
      inflight--;
      continue;
    }
    // Recién pulsado un botón puede venir otro: el latido espera su turno.
    uint32_t pressed = lastPressAt.load();
    if (pressed && millis() - pressed < BEAT_QUIET_MS) { vTaskDelay(pdMS_TO_TICKS(20)); continue; }
    lastBeat = millis();
    bool ready;
    vLock(); ready = V.online; vUnlock();
    if (ready && WiFi.status() == WL_CONNECTED) { refreshCmdConn(); heartbeat(); }
  }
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
    wifiDrops++;
    Serial.printf("[wifi] Desconectado, motivo %u %s\n", r, wifiReason(r));
  } else if (e == ARDUINO_EVENT_WIFI_STA_CONNECTED) {
    Serial.println("[wifi] Asociado al router, esperando IP...");
  }
}

void scanWifi() {
  Serial.println("[wifi] 15 s sin conexión: buscando redes...");
  WiFi.disconnect();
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
  WiFi.begin(WIFI_SSID, WIFI_PASS);
}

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

// Redes que bloquean NTP: se lee la cabecera Date de la propia web con una
// conexión sin verificar que solo sirve para eso (no envía credenciales).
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
  if (code <= 0) { Serial.println("[wifi] Ni siquiera sin verificar se llega a la web: la red bloquea la salida"); return false; }
  struct tm t = {};
  if (!strptime(date.c_str(), "%a, %d %b %Y %H:%M:%S", &t)) return false;
  setenv("TZ", "UTC0", 1); tzset();
  time_t s = mktime(&t);
  setenv("TZ", TZ_INFO, 1); tzset();
  if (s < 1700000000) return false;
  timeval tv = {s, 0};
  settimeofday(&tv, nullptr);
  Serial.println("[wifi] Hora ajustada desde la web");
  return true;
}

void pollTask(void*) {
  uint32_t wifiSince = 0, lostSince = millis(), dataAt = 0, lastPoll = 0, memAt = 0;
  bool scanned = false, ntpLogged = false, netChecked = false;
  for (;;) {
    if (millis() - memAt >= MEM_LOG_MS) {
      memAt = millis();
      Serial.printf("[mem] %lu s · libre %u · mayor bloque %u · mínimo %u · señal %d dBm · fallos %lu · cortes %lu · último gol %lu ms\n",
                    (unsigned long)(millis() / 1000), (unsigned)ESP.getFreeHeap(), (unsigned)ESP.getMaxAllocHeap(),
                    (unsigned)ESP.getMinFreeHeap(), (int)WiFi.RSSI(), (unsigned long)netFails.load(),
                    (unsigned long)wifiDrops.load(), (unsigned long)lastCmdMs.load());
    }
    bool wifi = WiFi.status() == WL_CONNECTED;
    vLock(); V.wifi = wifi; if (!wifi) V.online = false; vUnlock();
    if (!wifi) {
      if (wifiSince) { lostSince = millis(); scanned = false; }
      wifiSince = 0;
      if (!scanned && millis() - lostSince > 15000) { scanned = true; scanWifi(); }
      vTaskDelay(pdMS_TO_TICKS(250));
      continue;
    }
    if (!wifiSince) {
      wifiSince = millis();
      ntpLogged = false;
      netChecked = false;
      pollConn.tls.stop();                     // IP nueva: conexiones nuevas
      Serial.printf("[wifi] Conectado en %lu s · IP %s · señal %d dBm · canal %d\n",
                    (unsigned long)((millis() - lostSince) / 1000), WiFi.localIP().toString().c_str(),
                    (int)WiFi.RSSI(), (int)WiFi.channel());
    }
    if (time(nullptr) < 1700000000 && millis() - wifiSince < 30000) { vTaskDelay(pdMS_TO_TICKS(300)); continue; }
    if (!ntpLogged) {
      ntpLogged = true;
      if (time(nullptr) >= 1700000000) Serial.println("[wifi] Hora NTP ok");
      else { Serial.println("[wifi] Sin hora NTP tras 30 s (¿puerto 123 bloqueado?): la pido a la web"); timeFromHttps(); }
    }

    bool needSeason, needPlayers, needLeague;
    nLock();
    if (dataAt && millis() - dataAt > DATA_REFRESH_MS) { seasonId = ""; nPlayers = 0; dataAt = 0; }
    if (seasonStale) { seasonStale = false; seasonId = ""; }
    needLeague = !leagueId.length();
    needSeason = !seasonId.length();
    needPlayers = !nPlayers;
    nUnlock();
    bool ok = (sessionOk() || login(pollConn))
           && (!needLeague || loadLeague(pollConn))
           && (!needSeason || loadSeason(pollConn))
           && (!needPlayers || loadPlayers(pollConn));
    if (ok && !dataAt) { dataAt = millis(); lastPoll = 0; }
    vLock(); V.online = ok; vUnlock();
    if (!ok) {
      if (netFails > 0 && !netChecked) { netChecked = true; netCheck(); }
      vTaskDelay(pdMS_TO_TICKS(RETRY_MS));
      continue;
    }

    bool reload;
    nLock(); reload = playersStale && millis() - playersAt > 30000; nUnlock();
    if (reload && loadPlayers(pollConn)) lastPoll = 0;

    if (millis() - lastPoll >= POLL_MS) {
      lastPoll = millis();
      // Plazo corto: si la red tropieza, se reintenta en el siguiente ciclo en
      // vez de quedarse 8 s esperando.
      fetchSession(pollConn, POLL_TIMEOUT_MS);
      continue;
    }
    vTaskDelay(pdMS_TO_TICKS(50));
  }
}

void send(const Cmd& c) {
  lastPressAt = millis();
  inflight++;
  vLock(); if (c.type == C_GOAL) pend[c.team] += c.delta; vUnlock();
  if (xQueueSend(cmdQ, &c, 0) != pdTRUE) {
    inflight--;
    vLock(); if (c.type == C_GOAL) pend[c.team] -= c.delta; vUnlock();
    setNote("Demasiados goles por enviar: espera");
  }
}

uint32_t roundNow() { vLock(); uint32_t r = V.round; vUnlock(); return r; }

}  // namespace

void Net::begin() {
  viewMtx = xSemaphoreCreateMutex();
  netMtx = xSemaphoreCreateMutex();
  loginMtx = xSemaphoreCreateMutex();
  cmdQ = xQueueCreate(16, sizeof(Cmd));
  memset(&V, 0, sizeof(V));
  V.target = DEFAULT_TARGET;

  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);                // sin ahorro de energía: responde al momento
  WiFi.setAutoReconnect(true);
  WiFi.setScanMethod(WIFI_ALL_CHANNEL_SCAN);
  WiFi.setSortMethod(WIFI_CONNECT_AP_BY_SIGNAL);
  WiFi.onEvent(onWifiEvent);
  Serial.println("[wifi] Conectando...");
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  WiFi.setTxPower(WIFI_POWER_19_5dBm); // máxima potencia: la placa vive junto a la mesa
  configTzTime(TZ_INFO, NTP_SERVER);

  pollConn.setup();
  cmdConn.setup();
  // Ambas en el core 0 (el loop de botones y pantalla va en el 1). Los goles
  // tienen más prioridad: si coinciden, se envían antes que la lectura.
  xTaskCreatePinnedToCore(pollTask, "poll", 16384, nullptr, 1, nullptr, 0);
  xTaskCreatePinnedToCore(cmdTask, "cmd", 16384, nullptr, 2, nullptr, 0);
}

LiveView Net::view() {
  vLock();
  LiveView v = V;
  v.pending[0] = pend[0]; v.pending[1] = pend[1];
  vUnlock();
  return v;
}

void Net::goal(uint8_t team, int delta, uint8_t post) { send({C_GOAL, team, (int8_t)delta, post, roundNow(), millis()}); }
void Net::result(uint8_t winner) { send({C_RESULT, winner, 0, NO_POST, roundNow(), millis()}); }
bool Net::busy() { return inflight > 0; }
