// futable-ttgo — Marcador de futbolín para FutABLE "Partida en directo".
// TTGO LoRa32 (ESP32 + OLED) + 4 botones de jugador.
//
// La app y la tablet llevan la cola, empiezan y confirman las partidas.
// La placa solo muestra quién juega y apunta goles:
//   Botón de cada jugador (Barça def/del, Madrid def/del):
//     pulsar          -> gol de ese jugador
//     mantener 1 s    -> quitar el último gol de ese jugador
//     otra pulsación en menos de 2 s -> se ignora (cuenta un solo gol)
// Al llegar a los goles para ganar muestra "FIN DE PARTIDA" y deja de sumar.
// La victoria se confirma pulsando el botón de cualquier jugador del equipo
// ganador (pasados 2 s) o en la tablet; entonces carga a los siguientes.
//
// Librerías: U8g2 (olikraus) y ArduinoJson (Benoit Blanchon, v7).

#include "config.h"
#include "buttons.h"
#include "display.h"
#include "net.h"

static PlayerButtons buttons;
static uint32_t lastDraw = 0;

// Botón i -> equipo y puesto (orden de BUTTON_PINS en config.h).
static const uint8_t BTN_TEAM[4] = {BARCA, BARCA, MADRID, MADRID};
static const uint8_t BTN_POST[4] = {DEFENDER, FORWARD, DEFENDER, FORWARD};
[[maybe_unused]] static const char* BTN_NAME[4] = {"Barça defensa", "Barça delantero", "Madrid defensa", "Madrid delantero"};

static char msg[48] = "";
static uint32_t lastGoalAt = 0;       // millis() del último gol contado (0 = ninguno)
static uint32_t reachedAt = 0;        // millis() en que se llegó a los goles para ganar
static uint32_t resultAt = 0;         // millis() en que se pidió confirmar (0 = no)
static uint32_t msgAt = 0;

static void say(const char* m) {
  strncpy(msg, m, sizeof(msg) - 1);
  msg[sizeof(msg) - 1] = '\0';
  msgAt = millis();
}

static void scoreOf(const LiveView& v, int score[2]) {
  for (uint8_t t = 0; t < 2; t++) {
    score[t] = v.goals[t] + v.pending[t];
    if (score[t] < 0) score[t] = 0;
  }
}

static bool targetReached(const LiveView& v, const int score[2]) {
  return v.court && v.target > 0 && score[BARCA] != score[MADRID] &&
         (score[BARCA] >= v.target || score[MADRID] >= v.target);
}

static void handleButton(ButtonEvent e, uint8_t i, const LiveView& v) {
  // En un microcorte con partida en juego el gol se guarda y sale al reconectar.
  if (!v.online && !v.court) { say("Sin conexión con la web"); return; }
  if (!v.session) { say("Fichaos en la app"); return; }
  if (!v.court) { say("Empezad en la tablet"); return; }

  int score[2];
  scoreOf(v, score);
  uint8_t t = BTN_TEAM[i], p = BTN_POST[i];

  if (e == BTN_LONG) {                         // mantener: quita su último gol (también en FIN)
    if (v.pgoals[t][p] <= 0 && v.pending[t] <= 0) { say("Ese jugador no tiene goles"); return; }
    Net::goal(t, -1, p);
    return;
  }
  if (targetReached(v, score)) {
    uint8_t winner = score[BARCA] > score[MADRID] ? BARCA : MADRID;
    if (t != winner) { say(winner == BARCA ? "Confirma un jugador del Barça" : "Confirma un jugador del Madrid"); return; }
    if (resultAt && millis() - resultAt < 5000) return;               // ya enviado
    if (reachedAt && millis() - reachedAt < CONFIRM_AFTER_MS) { say("Espera y vuelve a pulsar"); return; }
    if (Net::busy()) { say("Enviando, espera..."); return; }
    Serial.printf("[btn] Botón %u confirma la victoria\n", i + 1);
    resultAt = millis();
    Net::result(winner);
    say("Confirmando victoria...");
    return;
  }
  // Dos pulsaciones en menos de GOAL_COOLDOWN_MS cuentan como un solo gol.
  if (lastGoalAt && millis() - lastGoalAt < GOAL_COOLDOWN_MS) {
    Serial.printf("[btn] Botón %u ignorado: gol contado hace %lu ms\n", i + 1, (unsigned long)(millis() - lastGoalAt));
    say("Gol ya contado");
    return;
  }
  lastGoalAt = millis();
  Net::goal(t, +1, p);
  if (!v.online) say("Gol guardado: sin red");
}

void setup() {
  Serial.begin(115200);
  delay(200);
  Display::begin();
  buttons.begin(BUTTON_PINS, BUTTON_DEBOUNCE_MS, LONG_PRESS_MS);

#if BUTTON_TEST_ONLY
  Display::splash("TEST BOTONES", "pulsa un botón...");
  return;
#endif

  Display::splash("Futbolín", "Conectando WiFi...");
  Net::begin();
}

void loop() {
  uint8_t bi = 0;
  ButtonEvent be = buttons.poll(bi);

#if BUTTON_TEST_ONLY
  if (be != BTN_NONE) {
    Serial.printf("Botón %u (%s, GPIO %d): %s\n", bi + 1, BTN_NAME[bi], BUTTON_PINS[bi],
                  be == BTN_LONG ? "MANTENIDO" : "pulsación");
    char b[40]; snprintf(b, sizeof(b), "%s%s", BTN_NAME[bi], be == BTN_LONG ? " (largo)" : "");
    Display::splash("TEST BOTONES", b);
  }
  // Cada segundo, el nivel de cada pin: 1 = suelto (bien), 0 = pulsado o algo lo tira a GND.
  static uint32_t lastRaw = 0;
  if (millis() - lastRaw > 1000) {
    lastRaw = millis();
    Serial.printf("Pines:");
    for (uint8_t i = 0; i < 4; i++) Serial.printf("  GPIO%d=%d", BUTTON_PINS[i], digitalRead(BUTTON_PINS[i]));
    Serial.println();
  }
  delay(2);
  return;
#endif

  LiveView v = Net::view();
  {
    // Cuándo se llegó al objetivo (para el retardo de confirmación).
    int s0[2];
    scoreOf(v, s0);
    if (!targetReached(v, s0)) { reachedAt = 0; resultAt = 0; }
    else if (!reachedAt) reachedAt = millis();
  }
  if (be != BTN_NONE) {
    handleButton(be, bi, v);
    v = Net::view();                           // incluye el gol recién pulsado
  }

  if (be != BTN_NONE || millis() - lastDraw > 150) {
    int score[2];
    scoreOf(v, score);
    Display::render(v, score, targetReached(v, score), millis() - msgAt < 3000 ? msg : "");
    lastDraw = millis();
  }
  delay(2);
}
