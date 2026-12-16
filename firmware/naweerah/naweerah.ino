// Naweerah, step 1: show every face in turn as a demo.
// Serial test keys: a..m = hold one face, R = resume demo, S = send a screenshot.
#include <Wire.h>
#include "face.h"

Screen screen(U8G2_R0, U8X8_PIN_NONE);
NaweerahFace naweerah(screen);

const unsigned long FACE_TIME = 5000;   // each face shows for 5 seconds
Face face = F_BOOT;
unsigned long faceStart = 0;
bool demo = true;
bool screenshot = false;

void setFace(Face f) {
  face = f;
  faceStart = millis();
  char name[12];
  strcpy_P(name, FACE_TEXT[f][0]);
  Serial.print(F("FACE,"));
  Serial.println(name);
}

void sendStrip() {                      // one strip of the screen, as hex
  const char hex[] = "0123456789ABCDEF";
  uint8_t *b = screen.getBufferPtr();
  for (uint8_t i = 0; i < 128; i++) {
    Serial.write(hex[b[i] >> 4]);
    Serial.write(hex[b[i] & 15]);
  }
}

void setup() {
  Serial.begin(9600);
  screen.setBusClock(400000);
  screen.begin();
  setFace(F_BOOT);
}

void loop() {
  unsigned long now = millis();

  if (Serial.available()) {
    char c = Serial.read();
    if (c >= 'a' && c < 'a' + FACE_COUNT) { demo = false; setFace((Face)(c - 'a')); }
    else if (c == 'R') demo = true;
    else if (c == 'S') screenshot = true;
    now = millis();
  }
  if (demo && now - faceStart > FACE_TIME) {
    setFace((Face)((face + 1) % FACE_COUNT));
    now = millis();
  }

  unsigned long age = now - faceStart;
  int seconds = -1;
  if (face == F_WATERING) seconds = age / 1000;
  if (face == F_COOLDOWN) seconds = 599 - age / 1000;

  bool shot = screenshot;
  screenshot = false;
  if (shot) Serial.print(F("SHOT,"));
  screen.firstPage();
  do {
    naweerah.draw(face, age, seconds);
    if (shot) sendStrip();
  } while (screen.nextPage());
  if (shot) Serial.println();
}
