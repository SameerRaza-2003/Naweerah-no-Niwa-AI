// Naweerah's face: all drawing for the 128x64 OLED lives here.
// Left side: her head. Right side: speech bubble and a plain-English label.
#pragma once
#include <U8g2lib.h>

enum Face : uint8_t {
  F_BOOT, F_HAPPY, F_DRY, F_WET, F_WATERING, F_COOLDOWN, F_HOT,
  F_COLD, F_DARK, F_ERROR, F_OFFLINE, F_STOP, F_WINK, FACE_COUNT
};

// name sent over serial | bubble line 1 | 2 | 3 | plain label
// The bubble is word for word what her voice says on the website, so keep it
// the same as web/lib/moods.ts. (Kept in flash memory, because RAM is tiny.)
const char FACE_TEXT[FACE_COUNT][5][12] PROGMEM = {
  {"boot",     "Ohayou",   "gozai-",   "masu!",    "WAKING UP"},
  {"happy",    "Ureshii",  "na~",      "",         "SOIL OK"},
  {"dry",      "Mou",      "ugokenai", "ya...",    "SOIL DRY"},
  {"wet",      "Fura",     "fura~...", "",         "TOO WET"},
  {"watering", "Ima",      "tasukeru", "kara ne!", "WATERING"},
  {"cooldown", "Mattete",  "ne!",      "",         "WAIT"},
  {"hot",      "Chotto",   "yabai",    "kamo...",  "TOO HOT"},
  {"cold",     "Chotto",   "kitsui",   "ya...",    "TOO COLD"},
  {"dark",     "Ato",      "onegai",   "ne...",    "NIGHT"},
  {"error",    "Mazui",    "yo~!",     "",         "SENSOR ERR"},
  {"offline",  "Maigo",    "nano",     "nya?",     "AI: OFFLINE"},
  {"stop",     "Ryoukai",  "desu!",    "",         "STOPPED"},
  {"wink",     "Ganbarou", "ne!",      "",         "HELLO"},
};

enum Eyes : uint8_t { E_OPEN, E_BIG, E_HAPPY, E_SLEEP, E_HALF, E_SWIRL, E_STAR, E_X, E_SQUINT, E_SMALL };
enum Mouth : uint8_t { M_CAT, M_OPEN, M_SAD, M_WAVY, M_TINY, M_POUT };

typedef U8G2_SSD1306_128X64_NONAME_1_HW_I2C Screen;

class NaweerahFace {
 public:
  NaweerahFace(Screen &screen) : s(screen) {}

  // Draws one strip-pass. f = face, ms = time since this face began,
  // seconds = number shown beside the label (-1 hides it)
  // offline = show "AI: OFFLINE" in the label instead
  void draw(Face f, unsigned long ms, int seconds, bool offline = false) {
    t = ms / 120;                       // animation tick
    cx = 36;
    if (f == F_COLD) cx += (t & 1) ? 1 : -1;   // shivering
    head(f);
    extras(f);
    bubble(f, ms, seconds, offline);
  }

 private:
  Screen &s;
  int16_t cx;
  uint16_t t;

  void ink(uint8_t c) { s.setDrawColor(c); }

  // ---------- head ----------
  void head(Face f) {
    bool droop = (f == F_DRY || f == F_COLD || f == F_HOT);
    bool flat = (f == F_STOP || f == F_ERROR);
    ear(-1, droop, flat, (t % 22) < 2);
    ear(1, droop, flat, f == F_HAPPY && (t % 10) < 2);

    // hair: white outline, dark inside
    ink(1); s.drawRBox(cx - 30, 10, 61, 54, 25);
    ink(0); s.drawRBox(cx - 28, 12, 57, 52, 24);
    // shine on the hair
    ink(1);
    s.drawCircle(cx, 36, 21, U8G2_DRAW_UPPER_LEFT);
    ink(0); s.drawBox(cx - 8, 12, 10, 8);
    s.drawBox(cx - 28, 26, 8, 12);

    // face
    ink(1);
    s.drawFilledEllipse(cx, 42, 23, 18);
    if (f == F_STOP) {                 // puffed cheeks
      s.drawDisc(cx - 19, 49, 7);
      s.drawDisc(cx + 19, 49, 7);
    }
    // fringe
    ink(0);
    s.drawTriangle(cx - 24, 22, cx - 9, 22, cx - 18, 35);
    s.drawTriangle(cx - 13, 21, cx + 3, 21, cx - 5, 33);
    s.drawTriangle(cx - 1, 21, cx + 13, 21, cx + 7, 32);
    s.drawTriangle(cx + 9, 22, cx + 24, 22, cx + 18, 35);

    petal(cx + 18, 20);
    features(f);
  }

  void ear(int8_t d, bool droop, bool flat, bool twitch) {
    int8_t tipX = 25, tipY = 0;
    if (droop) {                        // floppy, folded down at the sides
      ink(1);
      s.drawTriangle(cx + d * 7, 7, cx + d * 28, 34, cx + d * 34, 18 + (t >> 2) % 2);
      ink(0);
      s.drawTriangle(cx + d * 15, 12, cx + d * 28, 27, cx + d * 31, 19);
      return;
    }
    if (flat) { tipX = 33; tipY = 5; }
    else if (twitch) { tipX = 28; tipY = 2; }
    ink(1);
    s.drawTriangle(cx + d * 29, 29, cx + d * 7, 12, cx + d * tipX, tipY);
    ink(0);
    s.drawTriangle(cx + d * 26, 24, cx + d * 13, 13, cx + d * (tipX - 1), tipY + 4);
  }

  // her flower hairpin
  void petal(int16_t x, int16_t y) {
    ink(1);
    s.drawDisc(x, y - 3, 2); s.drawDisc(x - 3, y, 2); s.drawDisc(x + 3, y, 2);
    s.drawDisc(x - 2, y + 3, 2); s.drawDisc(x + 2, y + 3, 2);
    ink(0); s.drawDisc(x, y, 1);
  }

  void features(Face f) {
    Eyes left = E_OPEN; Mouth m = M_CAT; bool blush = true;
    bool blink = (t % 30) < 2;
    switch (f) {
      case F_BOOT:     left = t < 8 ? E_SLEEP : (t < 14 ? E_HALF : E_BIG); m = t < 14 ? M_TINY : M_OPEN; break;
      case F_HAPPY:    left = blink ? E_SLEEP : E_BIG; m = M_OPEN; break;
      case F_DRY:      left = E_BIG; m = M_SAD; break;
      case F_WET:      left = E_SWIRL; m = M_WAVY; break;
      case F_WATERING: left = E_STAR; m = M_OPEN; break;
      case F_COOLDOWN: left = blink ? E_SLEEP : E_OPEN; m = M_TINY; break;
      case F_HOT:      left = E_HALF; m = M_OPEN; break;
      case F_COLD:     left = E_SQUINT; m = M_WAVY; break;
      case F_DARK:     left = E_SLEEP; m = M_TINY; break;
      case F_ERROR:    left = E_X; m = M_OPEN; blush = false; break;
      case F_OFFLINE:  left = E_SMALL; m = M_TINY; break;
      case F_STOP:     left = E_SQUINT; m = M_POUT; break;
      default:         left = blink ? E_SLEEP : E_BIG; break;
    }
    Eyes right = (f == F_WINK && (t % 16) > 6) ? E_HAPPY : left;
    eye(-1, left);
    eye(1, right);
    mouth(m);
    if (blush) { cheek(cx - 21); cheek(cx + 13); }
  }

  void eye(int8_t d, Eyes e) {
    int16_t x = cx + d * 11, y = 42;
    ink(0);
    switch (e) {
      case E_OPEN: case E_BIG: case E_STAR: case E_HALF: {
        uint8_t ry = e == E_OPEN ? 6 : 7;
        s.drawFilledEllipse(x, y, 5, ry);
        s.drawLine(x + d * 4, y - 5, x + d * 7, y - 6);      // lash
        ink(1);
        if (e == E_STAR) {
          uint8_t r = (t & 2) ? 3 : 2;                       // twinkle
          s.drawVLine(x, y - 1 - r, 2 * r + 1);
          s.drawHLine(x - r, y - 1, 2 * r + 1);
          s.drawBox(x - 1, y - 2, 3, 3);
        } else if (e == E_HALF) {
          s.drawBox(x - 6, y - 8, 13, 8);                    // heavy eyelid
          ink(0); s.drawHLine(x - 6, y, 13);
          ink(1); s.drawBox(x - 2, y + 2, 2, 2);
        } else {
          s.drawDisc(x - 1, y - 3, 2);
          s.drawBox(x + 1, y + 3, 2, 2);
        }
        break;
      }
      case E_HAPPY:
        s.drawCircle(x, y + 3, 6, U8G2_DRAW_UPPER_LEFT | U8G2_DRAW_UPPER_RIGHT);
        s.drawCircle(x, y + 4, 6, U8G2_DRAW_UPPER_LEFT | U8G2_DRAW_UPPER_RIGHT);
        break;
      case E_SLEEP:
        s.drawCircle(x, y - 2, 6, U8G2_DRAW_LOWER_LEFT | U8G2_DRAW_LOWER_RIGHT);
        s.drawCircle(x, y - 1, 6, U8G2_DRAW_LOWER_LEFT | U8G2_DRAW_LOWER_RIGHT);
        break;
      case E_SWIRL: {
        uint8_t gap = (t >> 1) & 3;                          // spins
        s.drawCircle(x, y, 6, U8G2_DRAW_ALL & ~(1 << gap));
        s.drawCircle(x, y, 4, U8G2_DRAW_ALL & ~(1 << ((gap + 2) & 3)));
        s.drawCircle(x, y, 2, U8G2_DRAW_ALL & ~(1 << gap));
        s.drawPixel(x, y);
        break;
      }
      case E_X:
        for (int8_t i = 0; i < 3; i++) {
          s.drawLine(x - 5 + i, y - 5, x + 3 + i, y + 5);
          s.drawLine(x + 3 + i, y - 5, x - 5 + i, y + 5);
        }
        break;
      case E_SQUINT:                                         // > <
        for (int8_t i = 0; i < 2; i++) {
          s.drawLine(x + d * 5, y - 5 + i, x - d * 4, y + i);
          s.drawLine(x + d * 5, y + 5 + i, x - d * 4, y + i);
        }
        break;
      case E_SMALL: {                                        // looks side to side
        int8_t look = (t % 16) < 8 ? -2 : 2;
        s.drawEllipse(x, y, 5, 6);
        s.drawDisc(x + look, y, 2);
        break;
      }
    }
  }

  void mouth(Mouth m) {
    const uint8_t LOW_HALF = U8G2_DRAW_LOWER_LEFT | U8G2_DRAW_LOWER_RIGHT;
    const uint8_t TOP_HALF = U8G2_DRAW_UPPER_LEFT | U8G2_DRAW_UPPER_RIGHT;
    int16_t y = 50;
    ink(0);
    switch (m) {
      case M_CAT:
        s.drawCircle(cx - 3, y, 3, LOW_HALF);
        s.drawCircle(cx + 3, y, 3, LOW_HALF);
        break;
      case M_OPEN:
        s.drawHLine(cx - 4, y, 9);
        s.drawDisc(cx, y, 4, LOW_HALF);
        ink(1); s.drawTriangle(cx + 1, y + 1, cx + 4, y + 1, cx + 3, y + 4);  // little fang
        break;
      case M_SAD:  s.drawCircle(cx, y + 5, 4, TOP_HALF); break;
      case M_WAVY:
        for (int8_t i = -5; i <= 5; i++) s.drawPixel(cx + i, y + 2 + ((i + 6) / 2 & 1));
        break;
      case M_TINY: s.drawCircle(cx, y + 2, 1); break;
      case M_POUT:
        s.drawLine(cx - 3, y + 4, cx, y + 1);
        s.drawLine(cx, y + 1, cx + 3, y + 4);
        break;
    }
  }

  void cheek(int16_t x) {
    ink(0);
    for (uint8_t i = 0; i < 3; i++) s.drawLine(x + i * 3, 53, x + 2 + i * 3, 50);
  }

  // ---------- things around her ----------
  void drop(int16_t x, int16_t y) {
    s.drawDisc(x, y, 2);
    s.drawTriangle(x - 2, y - 1, x + 3, y - 1, x, y - 5);
  }

  // a tear or sweat drop that shows up on her white face
  void outlinedDrop(int16_t x, int16_t y) {
    ink(0); s.drawDisc(x, y, 3); s.drawTriangle(x - 3, y - 1, x + 4, y - 1, x, y - 7);
    ink(1); s.drawDisc(x, y, 1); s.drawVLine(x, y - 3, 3);
  }

  // little scenes in the gap between the bubble and the label
  void extras(Face f) {
    uint8_t slow = t >> 2;
    ink(1);
    switch (f) {
      case F_BOOT:                                           // sunrise
        s.drawDisc(100, 50, 7, U8G2_DRAW_UPPER_LEFT | U8G2_DRAW_UPPER_RIGHT);
        s.drawHLine(80, 50, 41);
        s.drawVLine(100, 37 - (slow & 1), 4);
        s.drawLine(90, 41, 87, 38); s.drawLine(110, 41, 113, 38);
        break;
      case F_HAPPY:
        sprout(100, slow & 1, false);
        heart(84, 41 - (t >> 1) % 5); heart(116, 37 + (t >> 1) % 5);
        break;
      case F_WINK:
        heart(84, 40 - (t >> 1) % 4); heart(100, 36 + (t >> 1) % 4); heart(116, 40 - (t >> 1) % 4);
        break;
      case F_DRY:
        outlinedDrop(cx - 13, 51 + t % 8);
        outlinedDrop(cx + 13, 51 + (t + 4) % 8);
        ink(1); sprout(100, 0, true);
        break;
      case F_WET:                                            // moving water
        for (uint8_t i = 0; i < 52; i++) {
          uint8_t w = (i + t) % 8;
          s.drawPixel(75 + i, 40 + (w < 4 ? w : 7 - w));
          s.drawPixel(75 + i, 46 + (w < 4 ? 3 - w : w - 4));
        }
        break;
      case F_WATERING:                                       // falling drops
        for (uint8_t i = 0; i < 4; i++) drop(79 + i * 14, 34 + (t * 2 + i * 7) % 14);
        break;
      case F_COOLDOWN:                                       // cup of tea
        ink(0); s.drawRBox(cx - 9, 53, 21, 11, 2);
        ink(1); s.drawRBox(cx - 7, 55, 14, 9, 2);
        s.drawCircle(cx + 8, 59, 2);
        ink(0); s.drawVLine(cx - 3 + ((t >> 1) & 1), 57, 3); s.drawVLine(cx + 1 + ((t >> 1) & 1), 57, 3);
        ink(1);                                              // sand clock dots
        for (uint8_t i = 0; i <= slow % 4; i++) s.drawDisc(88 + i * 8, 44, 1);
        break;
      case F_HOT: {                                          // blazing sun
        outlinedDrop(cx + 21, 36 + t % 10);
        ink(1); s.drawDisc(100, 39, 5);
        uint8_t r = 8 + (slow & 1);
        s.drawVLine(100, 39 - r - 2, 3); s.drawVLine(100, 39 + r, 3);
        s.drawHLine(100 - r - 2, 39, 3); s.drawHLine(100 + r, 39, 3);
        s.drawLine(93, 32, 92, 31); s.drawLine(107, 32, 108, 31);
        s.drawLine(93, 46, 92, 47); s.drawLine(107, 46, 108, 47);
        break;
      }
      case F_COLD:                                           // snow
        for (uint8_t i = 0; i < 4; i++) {
          int16_t x = 80 + i * 14, y = 31 + (t + i * 9) % 17;
          s.drawHLine(x - 2, y, 5); s.drawVLine(x, y - 2, 5);
          s.drawPixel(x - 1, y - 1); s.drawPixel(x + 1, y + 1);
        }
        break;
      case F_DARK:                                           // moon and zzz
        s.drawDisc(114, 39, 7); ink(0); s.drawDisc(111, 37, 6); ink(1);
        s.setFont(u8g2_font_5x8_tr);
        for (uint8_t i = 0; i <= slow % 3; i++) s.drawStr(76 + i * 9, 49 - i * 6, "z");
        break;
      case F_ERROR:                                          // warning sign
        s.drawTriangle(92, 50, 109, 50, 100, 36);
        ink(0); s.drawVLine(100, 41, 5); s.drawPixel(100, 48); ink(1);
        break;
      case F_OFFLINE:                                        // unplugged cable
        s.drawHLine(76, 44, 13); s.drawBox(89, 41, 5, 7); s.drawHLine(94, 42, 3); s.drawHLine(94, 46, 3);
        s.drawFrame(104 + (slow & 1), 41, 5, 7); s.drawHLine(109 + (slow & 1), 44, 14);
        break;
      case F_STOP:                                           // no-entry sign
        s.drawDisc(100, 44, 6); ink(0); s.drawBox(96, 43, 9, 3); ink(1);
        break;
      default: break;
    }
  }

  void sprout(int16_t x, uint8_t sway, bool wilted) {
    s.drawBox(x - 5, 48, 11, 2); s.drawBox(x - 4, 50, 9, 2);
    if (wilted) {
      s.drawLine(x, 47, x, 42); s.drawLine(x, 42, x + 4, 39);
      s.drawLine(x + 4, 39, x + 7, 42); s.drawDisc(x + 8, 44, 1);
      s.drawLine(x, 43, x - 4, 45);
    } else {
      s.drawVLine(x, 39, 9);
      s.drawFilledEllipse(x - 4, 37 + sway, 3, 2);
      s.drawFilledEllipse(x + 4, 38 - sway, 3, 2);
    }
  }

  void heart(int16_t x, int16_t y) {
    s.drawDisc(x - 2, y, 2); s.drawDisc(x + 2, y, 2);
    s.drawTriangle(x - 4, y + 1, x + 5, y + 1, x, y + 6);
  }

  // ---------- speech bubble and label ----------
  void bubble(Face f, unsigned long ms, int seconds, bool offline) {
    char line[12];
    const uint8_t left = 73, width = 55;
    uint8_t lines = pgm_read_byte(&FACE_TEXT[f][3][0]) ? 3 : 2;
    uint8_t h = lines * 10 + 5;

    ink(0); s.drawRBox(left, 0, width, h, 5);                // nothing shows through the bubble
    ink(1);
    s.drawRFrame(left, 0, width, h, 5);
    s.drawLine(left, 18, left - 5, 22);                      // little tail
    s.drawLine(left - 5, 22, left, 13);
    ink(0); s.drawVLine(left, 14, 4);
    ink(1);

    s.setFont(u8g2_font_6x10_tr);
    int shown = ms / 60;                                     // typing effect
    for (uint8_t i = 1; i <= lines; i++) {
      strcpy_P(line, FACE_TEXT[f][i]);
      int len = strlen(line);
      uint8_t x = left + (width - len * 6) / 2;
      if (shown < len) line[shown < 0 ? 0 : shown] = 0;
      s.drawStr(x, i * 10, line);
      shown -= len;
    }

    // plain-English label, white box with dark letters
    if (offline) seconds = -1;
    strcpy_P(line, FACE_TEXT[offline ? F_OFFLINE : f][4]);
    char full[18];
    strcpy(full, line);
    if (seconds >= 60) {                                     // "WAIT 9:42"
      char *p = full + strlen(full);
      *p++ = ' ';
      itoa(seconds / 60, p, 10);
      p += strlen(p);
      *p++ = ':';
      *p++ = '0' + (seconds % 60) / 10;
      *p++ = '0' + seconds % 10;
      *p = 0;
    } else if (seconds >= 0) {                               // "WATERING 3"
      char *p = full + strlen(full);
      *p++ = ' ';
      itoa(seconds, p, 10);
    }
    s.setFont(u8g2_font_5x8_tr);
    uint8_t w = strlen(full) * 5;
    s.drawRBox(left - 3, 53, width + 3, 11, 2);
    ink(0);
    s.drawStr(left - 3 + (width + 4 - w) / 2, 61, full);
    ink(1);
  }
};
