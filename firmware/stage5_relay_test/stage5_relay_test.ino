// Relay test, with NO pump and NO batteries connected.
// D7 stays untouched until a letter arrives: L = drive LOW, H = drive HIGH, Z = let go.
// The relay is let go by itself after 3 seconds.
const int RELAY_PIN = 7;
unsigned long since = 0;
bool driving = false;

void letGo() {
  pinMode(RELAY_PIN, INPUT);
  digitalWrite(RELAY_PIN, LOW);
  driving = false;
  Serial.println(F("RELAY,released"));
}

void drive(int level) {
  digitalWrite(RELAY_PIN, level);   // level first, so the pin never shows the wrong one
  pinMode(RELAY_PIN, OUTPUT);
  driving = true;
  since = millis();
  Serial.println(level == HIGH ? F("RELAY,HIGH") : F("RELAY,LOW"));
}

void setup() {
  Serial.begin(9600);
  Serial.println(F("RELAY,ready"));
}

void loop() {
  if (Serial.available()) {
    char c = Serial.read();
    if (c == 'L') drive(LOW);
    else if (c == 'H') drive(HIGH);
    else if (c == 'Z') letGo();
  }
  if (driving && millis() - since >= 3000) letGo();
}
