// Stage 2 test: blink the three LEDs one after another
const int GREEN_PIN = 4;
const int RED_PIN = 5;
const int YELLOW_PIN = 6;

const int LEDS[] = {GREEN_PIN, RED_PIN, YELLOW_PIN};

void setup() {
  for (int i = 0; i < 3; i++) {
    pinMode(LEDS[i], OUTPUT);
    digitalWrite(LEDS[i], LOW);
  }
}

void loop() {
  // Each LED is on for one second, in turn
  for (int i = 0; i < 3; i++) {
    digitalWrite(LEDS[i], HIGH);
    delay(1000);
    digitalWrite(LEDS[i], LOW);
  }
}
