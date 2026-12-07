// display.h — Pantalla OLED 128x64 de la TTGO en modo marcador.
#pragma once
#include "net.h"

namespace Display {
  void begin();
  void splash(const char* l1, const char* l2);
  // score: marcador mostrado (web + goles pendientes de confirmar).
  // ending: un equipo ha llegado a los goles para ganar (se confirma en la tablet).
  void render(const LiveView& v, const int score[2], bool ending, const char* msg);
}
