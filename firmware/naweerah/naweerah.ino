// Naweerah: live sensors, reacting faces and the pump rules.
// Serial messages are described in docs/PLAN.md. Two extra commands:
//   SHOW,a .. SHOW,m  hold one face for up to 30 s (SHOW,- = back to normal)
//   SHOT              send a screenshot of the OLED
#include <DHT.h>
#include <Wire.h>
#include "face.h"

// Pins
const int DHT_PIN = 2;
const int SOIL_POWER_PIN = 3;
const int SOIL_PIN = A0;
const int LIGHT_PIN = A1;
const int RELAY_PIN = 7;

// Change to true only when the relay is wired and tested (plan step 4).
// Until then every watering is a practice run and D7 is never touched.
const bool PUMP_FITTED = false;
const uint8_t RELAY_ON = LOW;               // to be checked against the real relay
const uint8_t RELAY_OFF = HIGH;

// When faces change. The second number is where she calms down again, so a
// reading sitting on the edge does not make her flicker between two faces.
// Soil numbers are provisional until real soil is measured.
const int DRY_ON = 700, DRY_OFF = 670;
const int WET_ON = 500, WET_OFF = 530;
const int DARK_ON = 150, DARK_OFF = 200;
const int HOT_ON = 380, HOT_OFF = 365;      // tenths of a degree
const int COLD_ON = 120, COLD_OFF = 135;

const unsigned long READ_EVERY = 2000;
const unsigned long SOIL_SETTLE = 50;
const unsigned long LINK_TIMEOUT = 10000;
const unsigned long FACE_REPEAT = 10000;
const unsigned long FACE_HOLD = 2000;
const unsigned long SHOW_LIMIT = 30000;

// Pump limits. Enforced here even if the laptop freezes.
const unsigned long MAX_RUN = 10000;
const unsigned long REST = 600000;
const unsigned long REST_DEMO = 30000;      // only when the laptop says DEMO,1
const unsigned long POUT = 4000;            // how long the STOP face stays

DHT dht(DHT_PIN, DHT22);
Screen screen(U8G2_R0, U8X8_PIN_NONE);
NaweerahFace naweerah(screen);

int soil, light, temp10, hum10;             // temp10: 198 means 19.8 C
uint8_t badReads = 0;
bool haveReading = false;
bool dry, wet, dark, hot, cold;

Face face = F_BOOT;
unsigned long faceStart = 0, faceSent = 0;
char shown = '-';                           // face held by SHOW, or '-'

unsigned long lastRead = 0;
bool probeOn = false;
unsigned long lastHeard = 0;
bool linked = false;                        // is Python talking to us?
unsigned long linkLost = 0;
bool everLinked = false;

bool pumpOn = false, rested = true, demo = false, pouting = false;
unsigned long pumpStart = 0, pumpEnd = 0, stoppedAt = 0;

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
  if (pumpOn || !rested || !linked || !haveReading || badReads || wet) return;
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

void checkPump() {
  unsigned long now = millis();
  if (!rested && now - pumpEnd >= restTime()) rested = true;
  if (pouting && now - stoppedAt >= POUT) pouting = false;
  if (!pumpOn) return;
  if (now - pumpStart >= MAX_RUN) stopPump(F("limit"));
  else if (badReads) stopPump(F("error"));
  else if (now - lastHeard >= LINK_TIMEOUT) stopPump(F("link"));
}

void handleLine() {
  if (!strncmp_P(inbox, PSTR("REC,"), 4)) {
    lastHeard = millis();
    linked = everLinked = true;
  } else if (!strcmp_P(inbox, PSTR("CMD,STOP"))) {
    if (pumpOn) stopPump(F("stop"));
    else { sendPump(); Serial.println(F("0,stop")); }   // always answer, in case the first answer got lost
    rested = false;                         // a manual stop always starts the rest
    pumpEnd = stoppedAt = millis();
    if (!pouting || shown != '-') {
      pouting = true;
      shown = '-';
      setFace(F_STOP);
    }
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

void readSensors(unsigned long now) {
  // The soil probe gets power only for a moment, so it corrodes less
  if (!probeOn && now - lastRead >= READ_EVERY - SOIL_SETTLE) {
    digitalWrite(SOIL_POWER_PIN, HIGH);
    probeOn = true;
  }
  if (now - lastRead < READ_EVERY) return;
  lastRead = now;
  soil = analogRead(SOIL_PIN);
  digitalWrite(SOIL_POWER_PIN, LOW);
  probeOn = false;
  light = analogRead(LIGHT_PIN);

  float t = dht.readTemperature();
  float h = dht.readHumidity();
  if (isnan(t) || isnan(h)) {
    Serial.println(F("ERR,dht"));
    if (badReads < 255) badReads++;
    return;
  }
  // Limits for a plant in a room. Bad wiring has given 125 C and 68 C.
  if (t < -10 || t > 60 || h < 0 || h > 100) {
    Serial.println(F("ERR,range"));
    if (badReads < 255) badReads++;
    return;
  }
  badReads = 0;
  haveReading = true;
  temp10 = t * 10 + (t < 0 ? -0.5 : 0.5);
  hum10 = h * 10 + 0.5;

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

void drawScreen(unsigned long now) {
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

  if (shot) Serial.print(F("SHOT,"));
  screen.firstPage();
  do {
    naweerah.draw(face, age, seconds, offline);
    if (shot) sendStrip();
    else { readSerial(); checkPump(); }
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
  dht.begin();
  screen.setBusClock(400000);
  screen.begin();
  setFace(F_BOOT);
}

void loop() {
  readSerial();
  checkPump();
  readSensors(millis());
  updateFace(millis());
  drawScreen(millis());
}
