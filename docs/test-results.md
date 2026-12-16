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

## 17 December 2026: steadier readings and freeze protection

| Check | Result |
|---|---|
| Soil in air, old code, 5 min | Jumped between 770 and 883 |
| Soil in air, new code, 5 min | Steady, 1002 to 1011 |
| DHT22, 5 min each | Old code 148 good, 0 bad. New code 146 good, 0 bad. So the new code is not proven to fix the misses |
| DHT22, later 4 min run, new code | 110 good, 7 missed |
| Board froze by itself | Once, after 6 s. Screen had just been found not answering for a moment |
| Frozen on purpose | Watchdog restarted it in about 2.5 s |
| After the protection, 4 min | No freeze |

Button (D10): 8 presses, pages changed in order. A press during a practice watering stopped it (`button`).

Not tested yet: unplugging the screen while running.

Relay without a pump: clicks with LOW, silent with HIGH (user listening). Timed from the Arduino's messages:
frozen on purpose while "watering", it restarted in about 2.5 s; a normal run stopped after 10.1 s (`limit`).

## 17 December 2026: rice decision tree

3,494 rows of real sensor data (206 impossible ones removed), 561 of them "water it". Tested on ten stretches of
time that were left out of training. Made by `python/train_model.py`.

| On unseen data | Tree (soil + stage) | Tree (also temperature, humidity) | One soil cut-off |
|---|---|---|---|
| Balanced accuracy | 86.8 % | 86.3 % | 77.1 % |
| Right when it says "water" | 97.9 % | 90.6 % | 49.3 % |
| Watering moments it notices | 74.0 % | 74.0 % | 67.6 % |

- Temperature and humidity were left out: that data only covers about 29 to 35 C, and with them the tree wanted
  to water soil that was 78 % moist just because it was 22 C.
- A few tree shapes were compared on the same test stretches, so the score may be slightly flattering.
- The dataset does not explain its pump codes. Reading 1 as "water it" is our interpretation of the numbers.
- The soil percentages of their sensor and ours may not match exactly. Not tested on our own plant yet.
