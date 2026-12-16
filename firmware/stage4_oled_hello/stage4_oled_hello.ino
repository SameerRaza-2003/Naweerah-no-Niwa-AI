// OLED test: show "Hello" (SSD1306 128x64, I2C on A4/A5)
#include <Wire.h>
#include <U8g2lib.h>

// _1_ = page buffer: draws the screen in small strips to save memory
U8G2_SSD1306_128X64_NONAME_1_HW_I2C screen(U8G2_R0, U8X8_PIN_NONE);

void setup() {
  Serial.begin(9600);

  // Ask at the two usual screen addresses, so we know if it answers
  Wire.begin();
  Wire.setWireTimeout(25000, true);  // do not freeze if the wiring is wrong
  bool found = false;
  for (byte address = 0x3C; address <= 0x3D; address++) {
    Wire.beginTransmission(address);
    if (Wire.endTransmission() == 0) {
      screen.setI2CAddress(address * 2);
      Serial.print("OLED found at 0x");
      Serial.println(address, HEX);
      found = true;
      break;
    }
  }
  if (!found) Serial.println("OLED not found");

  screen.begin();
}

void loop() {
  screen.firstPage();
  do {
    screen.setFont(u8g2_font_ncenB18_tr);
    screen.drawStr(30, 30, "Hello");
    screen.setFont(u8g2_font_6x10_tr);
    screen.drawStr(16, 52, "Smart Irrigation");
  } while (screen.nextPage());
  delay(1000);
}
