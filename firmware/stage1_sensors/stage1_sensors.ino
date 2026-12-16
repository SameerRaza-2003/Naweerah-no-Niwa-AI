#include <DHT.h>

// Pins
const int SOIL_POWER_PIN = 3;
const int SOIL_PIN = A0;
const int LIGHT_PIN = A1;
const int DHT_PIN = 2;

DHT dht(DHT_PIN, DHT22);

void setup() {
  pinMode(SOIL_POWER_PIN, OUTPUT);
  digitalWrite(SOIL_POWER_PIN, LOW);   // soil probe off by default
  Serial.begin(9600);
  dht.begin();
}

int readSoil() {
  digitalWrite(SOIL_POWER_PIN, HIGH);  // power the probe
  delay(50);                           // let the reading settle
  int value = analogRead(SOIL_PIN);
  digitalWrite(SOIL_POWER_PIN, LOW);   // power it off again
  return value;
}

void loop() {
  int soil = readSoil();
  int light = analogRead(LIGHT_PIN);
  float temp = dht.readTemperature();
  float hum = dht.readHumidity();

  if (isnan(temp) || isnan(hum)) {
    Serial.println("ERR,dht");
  } else {
    Serial.print("DATA,");
    Serial.print(soil);
    Serial.print(",");
    Serial.print(temp, 1);
    Serial.print(",");
    Serial.print(hum, 1);
    Serial.print(",");
    Serial.println(light);
  }
  delay(2000);
}
