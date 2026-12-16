# Soil sensor calibration

Recorded 16 December 2026. Resistive probe + LM393 board, AO on A0, powered from D3.
Lower number = wetter.

| Condition | Raw reading (0-1023) |
|---|---|
| Dry, probe in air | 1009 (steady, 1008-1009) |
| Probe in a glass of water | about 430 (401-467 over 16 s) |

Real soil has not been measured yet. The water/no-water threshold is still to be decided.

## Light sensor (LDR with 10k divider on A1)

Higher number = brighter.

| Condition | Raw reading (0-1023) |
|---|---|
| Partly covered | as low as 127 |
| Normal room light, evening | about 400 |
| Phone flashlight | 986-1012 |
