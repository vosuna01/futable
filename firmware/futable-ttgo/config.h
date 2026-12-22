// config.h — Hardware y parámetros. Credenciales en secrets.h (no se sube a git).
#pragma once

// ---------------------------------------------------------------------------
// Variante de placa. Mira la serigrafía:
//   1 = TTGO LoRa32 V2.1 / T3 v1.6.x (la más común hoy, con ranura microSD)
//   2 = TTGO LoRa32 V1.0 (OLED con reset en GPIO16)
//   3 = LilyGO T3 V1.3 (OLED en 21/22, LoRa reset en GPIO14)  <- la del prototipo
#ifndef BOARD_VARIANT
#define BOARD_VARIANT 3
#endif
// ---------------------------------------------------------------------------

// Botones de jugador: un cable al GPIO y el otro a GND (pull-up interno).
//   BUTTON_PINS = {Barça defensa, Barça delantero, Madrid defensa, Madrid delantero}
#if BOARD_VARIANT == 1
  #define PIN_OLED_SDA 21
  #define PIN_OLED_SCL 22
  #define PIN_OLED_RST -1
  // Sin probar en esta placa. 13/14/15 son de la microSD: deja la ranura vacía.
  static const int BUTTON_PINS[4] = {13, 4, 14, 15};
#elif BOARD_VARIANT == 2
  #define PIN_OLED_SDA 4
  #define PIN_OLED_SCL 15
  #define PIN_OLED_RST 16
  // Sin probar en esta placa.
  static const int BUTTON_PINS[4] = {13, 17, 23, 25};
#elif BOARD_VARIANT == 3
  #define PIN_OLED_SDA 21
  #define PIN_OLED_SCL 22
  #define PIN_OLED_RST -1
  // Evita 14 (reset LoRa), 5/18/19/26/27 (LoRa), 34/35 (radio), 21/22 (pantalla)
  // y los de arranque 0/2/12/15. Todos tienen pull-up interno: sin resistencias.
  // 32 y 33 NO: en esta placa están tirados a GND (probado: leen 0 sin pulsar, radio LoRa).
  static const int BUTTON_PINS[4] = {17, 4, 13, 23};
#else
  #error "BOARD_VARIANT no soportada"
#endif

#define BUTTON_DEBOUNCE_MS 40      // botones de jugador (cables largos: algo más)
#define LONG_PRESS_MS      1000    // mantener un botón = quitar el último gol de ese jugador
// Tras contar un gol, se ignoran las pulsaciones (de cualquier botón) durante este
// tiempo: evita rebotes, dobles toques o que dos jugadores apunten el mismo gol.
#define GOAL_COOLDOWN_MS   2000
// Al llegar a los goles para ganar, un botón del equipo ganador confirma la
// victoria, pero solo pasado este tiempo (evita que el doble toque del gol
// ganador la confirme sin querer).
#define CONFIRM_AFTER_MS   2000
#define POLL_MS            2000    // cada cuánto se consulta la partida en directo
#define RETRY_MS           5000    // reintento si falla el login o la web no responde
#define DATA_REFRESH_MS    600000  // releer temporada y jugadores cada 10 min
#define HTTP_TIMEOUT_MS    8000    // login y datos de la liga (no tienen prisa)
// La lectura de la partida tiene plazo corto: la web responde en ~0,1 s, así que
// si en 3 s no hay respuesta es que la red ha tropezado y conviene reintentar ya.
#define POLL_TIMEOUT_MS    3000
// Goles: la web responde en ~0,3 s (p95 0,5 s). Cada intento espera hasta 4 s y
// se repite la misma petición (la web no la duplica) mientras siga la partida.
#define CMD_TIMEOUT_MS     4000
#define CMD_RETRY_MS       300
// Tiempo máximo desde la pulsación, cortes de WiFi incluidos. Pasado, se avisa en
// pantalla y se abandona: un gol más tardío confundiría más que ayudaría.
#define CMD_MAX_AGE_MS     20000
// Señal de vida para la tablet («Marcador conectado»). Va por la conexión de los
// goles (la mantiene abierta) y nunca retrasa uno: se envía solo si no hay
// ninguno en cola y con plazo corto.
#define HEARTBEAT_MS       4000
#define BEAT_TIMEOUT_MS    1500
#define BEAT_QUIET_MS      1500    // sin latidos justo después de pulsar un botón
#define MEM_LOG_MS         30000   // memoria y señal por el monitor serie
#define FW_VERSION         "2026-12-22"
#define DEFAULT_TARGET     3       // goles para ganar si ni la sesión ni la temporada lo indican
#define MAX_PLAYERS        128     // jugadores de la liga que se guardan para los nombres
// 1 = no verificar el certificado HTTPS (SOLO para depurar si falla la conexión).
#ifndef TLS_INSECURE
#define TLS_INSECURE 0
#endif
#define NTP_SERVER        "pool.ntp.org"
#define TZ_INFO            "CET-1CEST,M3.5.0,M10.5.0/3"   // Europa/Madrid

// 1 = modo prueba de botones: solo imprime lo que se pulsa (para validar cableado).
#ifndef BUTTON_TEST_ONLY
#define BUTTON_TEST_ONLY 0
#endif
