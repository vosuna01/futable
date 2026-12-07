#include "buttons.h"

void PlayerButtons::begin(const int pins[4], uint16_t debounceMs, uint16_t longMs) {
  debounce_ = debounceMs;
  long_ = longMs;
  for (uint8_t i = 0; i < 4; i++) {
    pins_[i] = pins[i];
    // 34..39 son solo entrada y no tienen pull-up interno (necesitan 10 kΩ a 3V3).
    pinMode(pins_[i], pins_[i] >= 34 ? INPUT : INPUT_PULLUP);
  }
}

ButtonEvent PlayerButtons::poll(uint8_t& index) {
  uint32_t now = millis();
  for (uint8_t i = 0; i < 4; i++) {
    bool down = digitalRead(pins_[i]) == LOW;
    if (down != raw_[i]) { raw_[i] = down; changedAt_[i] = now; }
    if (now - changedAt_[i] >= debounce_ && stable_[i] != raw_[i]) {
      stable_[i] = raw_[i];
      if (stable_[i]) {                       // acaba de pulsarse
        downAt_[i] = now;
        longFired_[i] = false;
      } else if (!longFired_[i]) {            // se suelta antes del largo: corta
        index = i;
        return BTN_SHORT;
      }
    }
    if (stable_[i] && !longFired_[i] && now - downAt_[i] >= long_) {
      longFired_[i] = true;
      index = i;
      return BTN_LONG;
    }
  }
  return BTN_NONE;
}
