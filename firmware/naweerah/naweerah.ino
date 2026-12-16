// Naweerah: live sensors, reacting faces and the pump rules.
// Serial messages are described in docs/PLAN.md. Two extra commands:
//   SHOW,a .. SHOW,m  hold one face for up to 30 s (SHOW,- = back to normal)
//   SHOT              send a screenshot of the OLED
#include <Wire.h>
#include <avr/wdt.h>
#include "face.h"

// Pins
const int DHT_PIN = 2;
const int BUTTON_PIN = 10;                  // to GND when pressed
const int SOIL_POWER_PIN = 3;
const int SOIL_PIN = A0;
const int LIGHT_PIN = A1;
const int RELAY_PIN = 7;

// Change to true only when the relay is wired and tested (plan step 4).
// Until then every watering is a practice run and D7 is never touched.
const bool PUMP_FITTED = true;
const uint8_t RELAY_ON = LOW;               // checked on the real relay, 17 December 2026
const uint8_t RELAY_OFF = HIGH;

// When faces change. The second number is where she calms down again, so a
// reading sitting on the edge does not make her flicker between two faces.
// Soil numbers are provisional until real soil is measured.
const int DRY_ON = 700, DRY_OFF = 670;
const int WET_ON = 500, WET_OFF = 530;
const int DARK_ON = 150, DARK_OFF = 200;
const int HOT_ON = 380, HOT_OFF = 365;      // tenths of a degree
const int COLD_ON = 120, COLD_OFF = 135;

const unsigned long READ_EVERY = 1600;      // rest between rounds; a full round takes about 2 s
const unsigned long SOIL_SETTLE = 100;      // the probe needs this long after power-on
const unsigned long DHT_QUIET = 200;        // let the power settle before asking the DHT22
const unsigned long LINK_TIMEOUT = 10000;
const unsigned long FACE_REPEAT = 10000;
const unsigned long FACE_HOLD = 2000;
const unsigned long SHOW_LIMIT = 30000;

// Pump limits. Enforced here even if the laptop freezes.
const unsigned long MAX_RUN = 10000;
const unsigned long REST = 600000;
const unsigned long REST_DEMO = 30000;      // only when the laptop says DEMO,1
const unsigned long DEBOUNCE = 30;          // button contacts bounce for a moment
const unsigned long PAGE_LIMIT = 20000;     // then back to her face
const unsigned long POUT = 4000;            // how long the STOP face stays

Screen screen(U8G2_R0, U8X8_PIN_NONE);
NaweerahFace naweerah(screen);

int soil, light, temp10, hum10;             // temp10: 198 means 19.8 C
uint8_t badReads = 0;                       // 2 = a real fault. One missed reading is normal
bool haveReading = false;
bool dry, wet, dark, hot, cold;

Face face = F_BOOT;
unsigned long faceStart = 0, faceSent = 0;
char shown = '-';                           // face held by SHOW, or '-'

unsigned long lastRead = 0;
unsigned long stepStart = 0;
enum Step : uint8_t { REST_STEP, PROBE_STEP, DHT_STEP } step = REST_STEP;
unsigned long lastHeard = 0;
bool linked = false;                        // is Python talking to us?
unsigned long linkLost = 0;
bool everLinked = false;

bool pumpOn = false, rested = true, demo = false, pouting = false;
unsigned long pumpStart = 0, pumpEnd = 0, stoppedAt = 0;

bool buttonDown = false;
unsigned long buttonChanged = 0, pageStart = 0;
uint8_t page = 0;                           // 0 her face, 1 readings, 2 pump
const uint8_t PAGES = 3;

char inbox[16];
uint8_t inboxLen = 0;
bool screenshot = false;

// ---------- messages ----------
void sendFace() {
  char name[12];
  strcpy_P(name, FACE_TEXT[face][0]);
  Serial.print(F("FACE,"));
  Serial.println(name);
  faceSent = millis();
}

void printTenths(int v) {
  if (v < 0) { Serial.print('-'); v = -v; }
  Serial.print(v / 10);
  Serial.print('.');
  Serial.print(v % 10);
}

// ---------- pump ----------
unsigned long restTime() { return demo ? REST_DEMO : REST; }

void sendPump() { Serial.print(PUMP_FITTED ? F("PUMP,") : F("PRACTICE,")); }

void startPump() {
  // The last word on safety. Python has already checked the same rules.
  if (pumpOn || !rested || !linked || !haveReading || badReads >= 2 || wet) return;
  if (digitalRead(BUTTON_PIN) == LOW) return;   // held or stuck: it could not stop the pump
  if (PUMP_FITTED) digitalWrite(RELAY_PIN, RELAY_ON);
  pumpOn = true;
  pumpStart = millis();
  sendPump();
  Serial.println('1');
  shown = '-';
  setFace(F_WATERING);
}

void stopPump(const __FlashStringHelper *reason) {
  if (PUMP_FITTED) digitalWrite(RELAY_PIN, RELAY_OFF);
  if (!pumpOn) return;
  pumpOn = false;
  rested = false;
  pumpEnd = millis();
  sendPump();
  Serial.print(F("0,"));
  Serial.println(reason);
}

void manualStop() {
  rested = false;                           // a manual stop always starts the rest
  pumpEnd = stoppedAt = millis();
  if (!pouting || shown != '-') {
    pouting = true;
    shown = '-';
    setFace(F_STOP);
  }
}

void checkButton() {
  bool down = digitalRead(BUTTON_PIN) == LOW;
  unsigned long now = millis();
  if (down && pumpOn) {                     // stop first, without waiting for the bounce to end
    stopPump(F("button"));
    manualStop();
    buttonDown = true;
    buttonChanged = now;
    return;
  }
  if (down == buttonDown || now - buttonChanged < DEBOUNCE) return;
  buttonDown = down;
  buttonChanged = now;
  if (!down) return;
  page = (page + 1) % PAGES;
  pageStart = now;
  Serial.print(F("PAGE,"));
  Serial.println(page);
}

void checkPump() {
  unsigned long now = millis();
  if (!rested && now - pumpEnd >= restTime()) rested = true;
  if (pouting && now - stoppedAt >= POUT) pouting = false;
  if (!pumpOn) return;
  if (now - pumpStart >= MAX_RUN) stopPump(F("limit"));
  else if (badReads >= 2) stopPump(F("error"));
  else if (now - lastHeard >= LINK_TIMEOUT) stopPump(F("link"));
}

void handleLine() {
  if (!strncmp_P(inbox, PSTR("REC,"), 4)) {
    lastHeard = millis();
    linked = everLinked = true;
  } else if (!strcmp_P(inbox, PSTR("CMD,STOP"))) {
    if (pumpOn) stopPump(F("stop"));
    else { sendPump(); Serial.println(F("0,stop")); }   // always answer, in case the first answer got lost
    manualStop();
  } else if (!strcmp_P(inbox, PSTR("CMD,PUMP"))) {
    startPump();
  } else if (!strncmp_P(inbox, PSTR("DEMO,"), 5)) {
    demo = inbox[5] == '1';
  } else if (!strncmp_P(inbox, PSTR("SHOW,"), 5) && !pumpOn) {
    shown = inbox[5];
    if (shown >= 'a' && shown < 'a' + FACE_COUNT) setFace((Face)(shown - 'a'));
    else shown = '-';
  } else if (!strcmp_P(inbox, PSTR("SHOT"))) {
    screenshot = true;
  }
}

void readSerial() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') {
      inbox[inboxLen] = 0;
      if (inboxLen) handleLine();
      inboxLen = 0;
    } else if (c != '\r' && inboxLen < sizeof(inbox) - 1) {
      inbox[inboxLen++] = c;
    }
  }
}

// ---------- sensors ----------
void hysteresisHigh(bool &state, int value, int on, int off) { if (value > on) state = true; else if (value < off) state = false; }
void hysteresisLow(bool &state, int value, int on, int off) { if (value < on) state = true; else if (value > off) state = false; }

// Reads the DHT22 by following its signal edge by edge. The usual library waits a fixed
// time instead, and sometimes lost its place here: it then gave exactly half the real value.
bool readDht() {
  uint8_t b[5] = {0, 0, 0, 0, 0};
  pinMode(DHT_PIN, OUTPUT);
  digitalWrite(DHT_PIN, LOW);
  delayMicroseconds(1200);                  // "please answer"
  noInterrupts();
  pinMode(DHT_PIN, INPUT_PULLUP);
  // It answers with 80 us low, 80 us high, then 40 bits: a short high pulse is 0, a long one is 1
  bool ok = false;
  uint8_t wait = 0;
  while (!digitalRead(DHT_PIN) && ++wait) {}            // our own low ends
  wait = 0;
  while (digitalRead(DHT_PIN) && ++wait) {}             // its low begins
  if (wait && pulseIn(DHT_PIN, HIGH, 300) > 60) {
    ok = true;
    for (uint8_t i = 0; i < 40 && ok; i++) {
      uint8_t width = pulseIn(DHT_PIN, HIGH, 200);
      ok = width > 0;
      b[i / 8] = (b[i / 8] << 1) | (width > 48);
    }
  }
  interrupts();
  if (!ok || (uint8_t)(b[0] + b[1] + b[2] + b[3]) != b[4]) return false;
  hum10 = (b[0] << 8) | b[1];
  temp10 = ((b[2] & 0x7F) << 8) | b[3];
  if (b[2] & 0x80) temp10 = -temp10;
  return true;
}

// One round: rest, power the soil probe and let it settle, then the DHT22 on quiet power.
// Each step waits for its own clock, however long the screen takes to draw.
void readSensors(unsigned long now) {
  if (step == REST_STEP) {
    if (now - lastRead < READ_EVERY) return;
    digitalWrite(SOIL_POWER_PIN, HIGH);     // only for a moment, so the probe corrodes less
    step = PROBE_STEP;
    stepStart = now;
    return;
  }
  if (step == PROBE_STEP) {
    if (now - stepStart < SOIL_SETTLE) return;
    soil = analogRead(SOIL_PIN);
    light = analogRead(LIGHT_PIN);
    digitalWrite(SOIL_POWER_PIN, LOW);
    step = DHT_STEP;
    stepStart = now;
    return;
  }
  if (now - stepStart < DHT_QUIET) return;
  step = REST_STEP;
  lastRead = now;

  if (!readDht()) {
    Serial.println(F("ERR,dht"));
    if (badReads < 255) badReads++;
    return;
  }
  // Limits for a plant in a room. Bad wiring has given 125 C and 68 C.
  if (temp10 < -100 || temp10 > 600 || hum10 > 1000) {
    Serial.println(F("ERR,range"));
    badReads = 2;                           // an impossible value gets no second chance
    return;
  }
  badReads = 0;
  haveReading = true;

  hysteresisHigh(dry, soil, DRY_ON, DRY_OFF);
  hysteresisLow(wet, soil, WET_ON, WET_OFF);
  hysteresisLow(dark, light, DARK_ON, DARK_OFF);
  hysteresisHigh(hot, temp10, HOT_ON, HOT_OFF);
  hysteresisLow(cold, temp10, COLD_ON, COLD_OFF);

  Serial.print(F("DATA,"));
  Serial.print(soil);
  Serial.print(',');
  printTenths(temp10);
  Serial.print(',');
  printTenths(hum10);
  Serial.print(',');
  Serial.println(light);
}

// ---------- mood ----------
void setFace(Face f) {
  if (f == F_ERROR || f == F_STOP || f == F_WATERING) page = 0;   // these must be seen
  face = f;
  faceStart = millis();
  sendFace();
}

Face mood(unsigned long now) {
  if (badReads >= 2) return F_ERROR;        // one missed reading is normal
  if (pouting) return F_STOP;
  if (pumpOn) return F_WATERING;
  if (everLinked && !linked && now - linkLost < LINK_TIMEOUT) return F_OFFLINE;
  if (dry) return F_DRY;
  if (wet) return F_WET;
  if (!rested) return F_COOLDOWN;
  if (hot) return F_HOT;
  if (cold) return F_COLD;
  if (dark) return F_DARK;
  return (now / 1000) % 150 < 4 ? F_WINK : F_HAPPY;   // a little wink now and then
}

void updateFace(unsigned long now) {
  if (linked && now - lastHeard >= LINK_TIMEOUT) {
    linked = false;
    linkLost = now;
  }
  if (shown != '-' && now - faceStart >= SHOW_LIMIT) shown = '-';
  if (shown == '-') {
    unsigned long age = now - faceStart;
    bool waking = face == F_BOOT && (age < 4000 || (!haveReading && badReads < 2));
    if (!waking) {
      Face next = mood(now);
      bool urgent = next == F_STOP || next == F_WATERING || (next == F_ERROR && face != F_STOP);
      if (next != face && (urgent || age >= FACE_HOLD)) setFace(next);
    }
  }
  if (millis() - faceSent >= FACE_REPEAT) sendFace();
}

// ---------- screen ----------
void sendStrip() {                          // one strip of the screen, as hex
  uint8_t *b = screen.getBufferPtr();
  for (uint8_t i = 0; i < 128; i++) {
    for (int8_t shift = 4; shift >= 0; shift -= 4) {
      uint8_t n = (b[i] >> shift) & 15;
      Serial.write(n < 10 ? '0' + n : 'A' - 10 + n);
    }
  }
}

void drawLine(uint8_t y, const __FlashStringHelper *label, const char *value) {
  screen.setCursor(0, y);
  screen.print(label);
  screen.setCursor(66, y);
  screen.print(value);
}

void tenthsText(char *out, int v, char unit) {
  snprintf_P(out, 10, PSTR("%s%d.%d %c"), v < 0 ? "-" : "", abs(v) / 10, abs(v) % 10, unit);
}

void drawPage() {
  char text[12];
  screen.setDrawColor(1);
  screen.setFont(u8g2_font_6x10_tr);
  if (page == 1) {
    if (!haveReading) { drawLine(34, F("No reading"), ""); return; }
    snprintf_P(text, sizeof text, PSTR("%d %s"), soil, dry ? "DRY" : wet ? "WET" : "OK");
    drawLine(12, F("Soil"), text);
    tenthsText(text, temp10, 'C');
    drawLine(27, F("Heat"), text);
    tenthsText(text, hum10, '%');
    drawLine(42, F("Humidity"), text);
    snprintf_P(text, sizeof text, PSTR("%d"), light);
    drawLine(57, F("Light"), badReads ? "ERROR" : text);
    return;
  }
  drawLine(12, F("Pump"), PUMP_FITTED ? "OFF" : "NOT FITTED");
  unsigned long gone = millis() - pumpEnd;
  if (rested || gone >= restTime()) strcpy_P(text, PSTR("READY"));
  else snprintf_P(text, sizeof text, PSTR("%d s"), (int)((restTime() - gone + 999) / 1000));
  drawLine(32, F("Rest"), text);
  drawLine(52, F("AI"), linked ? "ONLINE" : "OFFLINE");
}

// A loose screen wire once froze the whole program. Now a missing screen is skipped,
// and switched on again when it comes back.
bool screenReady(unsigned long now) {
  static bool lost = false;
  static unsigned long checked = 0;
  if (Wire.getWireTimeoutFlag()) lost = true;
  else if (now - checked < 1000) return !lost;
  if (lost && now - checked < 1000) return false;
  checked = now;
  Wire.clearWireTimeoutFlag();
  Wire.beginTransmission(0x3C);
  bool answers = Wire.endTransmission() == 0;
  if (answers && lost) {
    screen.initDisplay();
    screen.setPowerSave(0);
  }
  if (answers == lost) {
    Serial.print(F("SCREEN,"));
    Serial.println(answers);
  }
  lost = !answers;
  return answers;
}

void drawScreen(unsigned long now) {
  if (!screenReady(now)) return;
  bool shot = screenshot;
  screenshot = false;
  unsigned long age = now - faceStart;
  // Without Python the label takes turns: her mood, then "AI: OFFLINE"
  bool offline = shown == '-' && !linked && (now / 3000) % 2;
  int seconds = -1;
  if (face == F_WATERING) seconds = age / 1000;
  if (face == F_COOLDOWN && !rested) {
    unsigned long done = now - pumpEnd;
    seconds = done < restTime() ? (restTime() - done + 999) / 1000 : 0;
  }

  if (page && now - pageStart >= PAGE_LIMIT) page = 0;
  uint8_t drawn = page;                     // a press halfway must not mix two pages
  if (shot) Serial.print(F("SHOT,"));
  screen.firstPage();
  do {
    wdt_reset();
    if (drawn) drawPage();
    else naweerah.draw(face, age, seconds, offline);
    if (shot) sendStrip();
    else { readSerial(); checkButton(); checkPump(); }
  } while (screen.nextPage());
  if (shot) Serial.println();
}

void setup() {
  pinMode(SOIL_POWER_PIN, OUTPUT);
  digitalWrite(SOIL_POWER_PIN, LOW);
  if (PUMP_FITTED) {
    digitalWrite(RELAY_PIN, RELAY_OFF);     // decide the level first, then switch the pin on
    pinMode(RELAY_PIN, OUTPUT);
  }
  Serial.begin(9600);
  pinMode(DHT_PIN, INPUT_PULLUP);
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  screen.setBusClock(400000);
  Wire.begin();
  Wire.setWireTimeout(5000, true);          // never wait forever for the screen
  wdt_enable(WDTO_2S);                      // a frozen program restarts, and a restart means pump off
  screen.begin();
  setFace(F_BOOT);
}

void loop() {
  wdt_reset();
  readSerial();
  checkButton();
  checkPump();
  readSensors(millis());
  updateFace(millis());
  drawScreen(millis());
}
