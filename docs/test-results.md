# Test results

## Stage 1: sensors (16 December 2026) - PASS

| Test | Result |
|---|---|
| Soil dry | about 1009 in air |
| Soil wet | about 430 in water |
| Light | responds to covering and to a flashlight |
| DHT22 | 20 consecutive readings, no ERR, plausible values |

Problems found while wiring:
- DHT22 reported 125.0 C / 100.0 % when its power wiring was wrong. The sketch only rejects NaN,
  so the Python side must also reject out-of-range values.
- Unconnected analog pins echoed the previous reading instead of reading 0.
- Light stuck at 1022 until the 10k resistor to ground was fixed.

## OLED screen test (16 December 2026) - PASS

| Test | Result |
|---|---|
| Screen answers on I2C | Found at 0x3C |
| "Hello" and "Smart Irrigation" shown | Confirmed by the user looking at the screen |
