// net.h — Conexión con FutABLE (Supabase) para el modo "Partida en directo".
//
// Una tarea en segundo plano (core 0):
//   - inicia sesión con la cuenta de la placa,
//   - lee liga, temporada activa (incluye "target" = goles para ganar) y jugadores,
//   - consulta la sesión en directo cada POLL_MS,
//   - envía los goles de los botones con live_session_command (acción "goal"),
//     la misma función que usa la app, y la victoria ("result") cuando, al
//     acabar, pulsa el botón un jugador del equipo ganador. Empezar, en la tablet.
#pragma once
#include <Arduino.h>

enum TeamIdx : uint8_t { BARCA = 0, MADRID = 1 };   // Barça = "blue", Madrid = "red"
enum PostIdx : uint8_t { DEFENDER = 0, FORWARD = 1, NO_POST = 0xFF };
static const size_t NAME_LEN = 24;

struct LiveView {
  bool wifi;          // WiFi conectado
  bool online;        // sesión iniciada y datos de la liga cargados
  bool session;       // hay una sesión "en directo" abierta
  bool court;         // hay partida en juego
  uint32_t round;     // cambia en cada partida guardada
  int goals[2];       // marcador según la web
  int pending[2];     // goles pulsados aquí aún sin confirmar por la web
  int target;         // goles para ganar (de la sesión si la app lo fija, si no de la temporada)
  char names[2][2][NAME_LEN];   // [equipo][0=defensa, 1=delantero]
  int pgoals[2][2];   // goles de cada jugador en esta partida (según la web)
  int bestOf;         // serie "al mejor de N" en juego (0 = partida normal)
  int seriesWins[2];  // partidas ganadas en la serie [BARCA, MADRID]
  uint8_t queueLen;
  char next[4][NAME_LEN];       // primeros 4 de la cola (para empezar)
  char err[48];       // último problema, "" si todo bien
  char note[64];      // aviso breve (p.ej. "Guardado" o el error de un comando)
  uint32_t noteAt;    // millis() del aviso
};

namespace Net {
  void begin();
  LiveView view();                       // copia del estado actual

  // Comandos (se envían en orden, en segundo plano).
  // +1 / -1. Con post (DEFENDER/FORWARD) el gol se apunta a ese jugador;
  // -1 con post quita el último gol de ese jugador.
  void goal(uint8_t team, int delta, uint8_t post = NO_POST);
  void result(uint8_t winner);           // confirma la victoria (botón de un ganador)

  bool busy();                          // hay comandos por enviar
}
