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

## 16 December 2026: pump rules on the real board (practice run, no relay)

Temporary copy of the sketch with only the DHT22 value faked, because the DHT22 is faulty.

| Check | Result |
|---|---|
| Start request | Started and WATERING shown within about 0.1 s |
| Maximum run | Stopped by itself after 10.06 s (`limit`) |
| Request while resting | Ignored |
| STOP while running | Stopped in about 0.05 s, STOPPED shown, rest started |
| Laptop goes silent | Stopped within 10 s (`link`), then AI: OFFLINE |

Website with the pretend Arduino: one voice line per face change, water sound only while the pump ran,
nothing repeated in 12 quiet seconds. Sound quality still has to be judged by ear.
