// buttons.h — 4 botones de jugador (pulsador entre GPIO y GND, activo a LOW).
// Pulsación corta = evento SHORT al soltar; mantener >= LONG_PRESS_MS = evento LONG
// (una vez, sin esperar a soltar).
#pragma once
#include <Arduino.h>

enum ButtonEvent : uint8_t { BTN_NONE, BTN_SHORT, BTN_LONG };

class PlayerButtons {
 public:
  void begin(const int pins[4], uint16_t debounceMs, uint16_t longMs);
  // Devuelve el siguiente evento y en `index` qué botón (0..3).
  ButtonEvent poll(uint8_t& index);
  bool pressed(uint8_t i) const { return stable_[i]; }   // para el test de cableado

 private:
  int pins_[4];
  uint16_t debounce_, long_;
  bool raw_[4] = {}, stable_[4] = {}, longFired_[4] = {};
  uint32_t changedAt_[4] = {}, downAt_[4] = {};
};
