#include "display.h"
#include "config.h"
#include <U8g2lib.h>
#include <Wire.h>

static U8G2_SSD1306_128X64_NONAME_F_HW_I2C oled(
    U8G2_R0, PIN_OLED_RST < 0 ? U8X8_PIN_NONE : PIN_OLED_RST, PIN_OLED_SCL, PIN_OLED_SDA);

static const uint8_t* FONT  = u8g2_font_6x10_tf;   // Latin-1: ç, º, ¿, á...
static const uint8_t* SMALL = u8g2_font_5x8_tf;
static const uint8_t* MID   = u8g2_font_10x20_tf;
static const uint8_t* BIG   = u8g2_font_logisoso22_tn;
static const uint32_t NOTE_MS = 4000;

void Display::begin() {
  oled.begin();
  oled.enableUTF8Print();
}

// Texto recortado (sin romper caracteres UTF-8) para que quepa en maxW.
static void drawFit(int x, int y, const char* s, int maxW) {
  char b[80];
  strncpy(b, s, sizeof(b) - 1); b[sizeof(b) - 1] = '\0';
  size_t n = strlen(b);
  while (n && oled.getUTF8Width(b) > maxW) {
    do { n--; } while (n && (b[n] & 0xC0) == 0x80);
    b[n] = '\0';
  }
  oled.drawUTF8(x, y, b);
}

static void centered(int y, const char* s) {
  int w = oled.getUTF8Width(s);
  oled.drawUTF8(w < 128 ? (128 - w) / 2 : 0, y, s);
}

// Texto partido por espacios en varias líneas.
static void wrapped(const char* s, int y, int maxLines, int lineH) {
  char line[80];
  while (*s && maxLines--) {
    int take = strlen(s), lastSpace = -1;
    for (int i = 1; i <= (int)strlen(s) && i < (int)sizeof(line); i++) {
      if (s[i] != ' ' && s[i] != '\0') continue;
      strncpy(line, s, i); line[i] = '\0';
      if (oled.getUTF8Width(line) > 128) break;
      lastSpace = i;
    }
    if (lastSpace > 0) take = lastSpace;
    if (take >= (int)sizeof(line)) take = sizeof(line) - 1;
    strncpy(line, s, take); line[take] = '\0';
    drawFit(0, y, line, 128);
    s += take; while (*s == ' ') s++;
    y += lineH;
  }
}

static bool noteActive(const LiveView& v) { return v.note[0] && millis() - v.noteAt < NOTE_MS; }

void Display::splash(const char* l1, const char* l2) {
  oled.clearBuffer();
  oled.setFont(FONT);
  oled.drawUTF8(0, 24, l1);
  oled.drawUTF8(0, 40, l2);
  oled.sendBuffer();
}

static void title(const char* t) {
  oled.setFont(FONT);
  oled.drawUTF8(0, 9, t);
  oled.drawHLine(0, 11, 128);
}

void Display::render(const LiveView& v, const int score[2], bool ending, const char* msg) {
  oled.clearBuffer();
  char b[64];
  const char* bottom = msg && msg[0] ? msg : noteActive(v) ? v.note : nullptr;

  if (!v.wifi) {
    title("FUTBOLÍN");
    oled.drawUTF8(0, 30, "Conectando WiFi...");
    oled.setFont(SMALL);
    if (bottom) drawFit(0, 63, bottom, 128);
  } else if (!v.online) {
    title("FUTBOLÍN");
    oled.drawUTF8(0, 26, "Conectando FutABLE...");
    oled.setFont(SMALL);
    if (bottom) drawFit(0, 63, bottom, 128);
    else if (v.err[0]) wrapped(v.err, 42, 3, 9);
  } else if (!v.session) {
    title("EN DIRECTO");
    oled.drawUTF8(0, 28, "No hay partida en");
    oled.drawUTF8(0, 40, "directo. Fichaos en");
    oled.drawUTF8(0, 52, "la app o la tablet.");
  } else if (!v.court) {
    snprintf(b, sizeof(b), "EN COLA: %u", v.queueLen);
    title(b);
    oled.setFont(SMALL);
    if (v.queueLen >= 4) {
      snprintf(b, sizeof(b), "Barça : %s / %s", v.next[0], v.next[1]);
      drawFit(0, 23, b, 128);
      snprintf(b, sizeof(b), "Madrid: %s / %s", v.next[2], v.next[3]);
      drawFit(0, 33, b, 128);
      oled.setFont(FONT);
      oled.drawUTF8(0, 50, "Empezad en la tablet");
    } else {
      oled.setFont(FONT);
      snprintf(b, sizeof(b), "Faltan %u para jugar", 4 - v.queueLen);
      oled.drawUTF8(0, 34, b);
    }
  } else if (ending) {
    // Fin de partida: se confirma en la tablet.
    uint8_t w = score[BARCA] > score[MADRID] ? BARCA : MADRID;
    oled.setFont(FONT);
    oled.drawUTF8(0, 9, "FIN DE PARTIDA");
    oled.drawHLine(0, 11, 128);
    oled.setFont(MID);
    centered(32, w == BARCA ? "GANA BARÇA" : "GANA MADRID");
    oled.setFont(FONT);
    snprintf(b, sizeof(b), "Barça %d - %d Madrid", score[BARCA], score[MADRID]);
    centered(46, b);
    oled.setFont(SMALL);
    drawFit(0, 63, bottom ? bottom : w == BARCA ? "Ganador: pulsa tu botón (Barça)" : "Ganador: pulsa tu botón (Madrid)", 128);
  } else {
    // Marcador. Barça a la izquierda, Madrid a la derecha.
    oled.setFont(FONT);
    oled.drawUTF8(0, 9, "BARÇA");
    oled.drawUTF8(128 - oled.getUTF8Width("MADRID"), 9, "MADRID");
    if (v.bestOf > 0) snprintf(b, sizeof(b), "a %d · %d-%d de %d", v.target, v.seriesWins[BARCA], v.seriesWins[MADRID], v.bestOf);
    else snprintf(b, sizeof(b), "a %d", v.target);
    oled.setFont(SMALL);
    centered(8, b);
    oled.setFont(SMALL);
    // "D Pol      2": puesto, nombre y goles de cada jugador (a la derecha de su columna).
    for (uint8_t t = 0; t < 2; t++)
      for (uint8_t p = 0; p < 2; p++) {
        int x = t == BARCA ? 0 : 66, y = 19 + p * 8, colW = 61, gw = 0;
        if (v.pgoals[t][p] > 0) {
          char g[12];
          snprintf(g, sizeof(g), "%d", v.pgoals[t][p]);
          gw = oled.getUTF8Width(g) + 2;
          oled.drawUTF8(x + colW - gw + 2, y, g);
        }
        snprintf(b, sizeof(b), "%s %s", p == DEFENDER ? "D" : "A", v.names[t][p]);
        drawFit(x, y, b, colW - gw);
      }
    oled.setFont(BIG);
    for (uint8_t t = 0; t < 2; t++) {
      snprintf(b, sizeof(b), "%d", score[t]);
      int w = oled.getUTF8Width(b), cx = t == BARCA ? 32 : 96;
      oled.drawUTF8(cx - w / 2, 53, b);
    }
    oled.drawBox(61, 40, 6, 3);   // guion central
    oled.setFont(SMALL);
    drawFit(0, 63, bottom ? bottom : "botón=gol  mantener=quitar", 128);
  }
  oled.sendBuffer();
}
