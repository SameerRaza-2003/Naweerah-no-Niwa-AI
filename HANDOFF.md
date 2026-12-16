# Naweerah Smart Irrigation: session handoff

Written 16 December 2026 for the next Claude Code session. Read this first, then [docs/PLAN.md](docs/PLAN.md), which holds the full locked plan. This file covers where things stand and how to work.

## 1. The project in short

A course project (AI-316, Air University Islamabad) by Sarib, Sameer and Omer. An Arduino reads soil moisture, temperature, humidity and light. Python stores the readings, a small AI model advises whether to water, and a safety layer decides whether the pump may run.

It is presented through **Naweerah**, an original kawaii catgirl helper. Her face is on the OLED, and she will also live in a 3D farm website whose sounds match the OLED face.

## 2. Where we are

| Item | Status |
|---|---|
| OLED faces (`firmware/naweerah`) | Done. All 13 checked by screenshots from the real screen |
| Live sensors with faces | Work. DHT22 still misses a reading now and then (`ERR,dht`, 7 of 117 in the last run), cause not proven |
| Python station (`python/`) | Works with the pretend and the real Arduino. Tests pass |
| Simulated year, season statistics | Done |
| Website (`web/`) | Done. Real Japanese voice lines, same words as the OLED. Trying a mood changes the OLED too. Uses the real Arduino by itself when plugged in |
| Pump rules in the firmware | Done and timed on the real board as a practice run (10 s limit, rest, STOP, lost link) |
| LEDs and buzzer | Skipped on purpose |
| Button (D10) | Done. Changes pages, and stopped a practice watering |
| Relay (D7) | Wired. Turns on with **LOW** (user heard clicks only for LOW). `PUMP_FITTED` is now `true` |
| Pump | Wired and ran for 1 s on the real board (user confirmed). Full 10 s run and button stop with the real pump **not tested yet** |
| AI: two advisors | Done. A switch on the website picks fuzzy logic (garden) or the rice decision tree (rice field), and the 3D scene follows. **Not tested on our own plant yet** |
| Demo mode | Done. Switch on the website, offered only while the Arduino is away. Pretend data is stored as `sim`. Leaving it by plugging in the board is tested in code, **not with the real board yet** |
| GitHub | `SameerRaza-2003/Naweerah-no-Niwa-AI`, **public**, branch `main`. The local branch `master` is the old history with a private email address: **never push it** |
| Online version | Pretend plant only, runs in the browser (`web/lib/pretend.ts`). Deploy with the Vercel CLI from `web`, not from Git, or the voice clips are missing |
| Website starts the real pump | Built and tested with the pretend Arduino. **Not yet seen with the real pump** |

**Next actions, in order:** full pump run, button stop with the real pump, then the website with the real pump.

Run everything with `.\start.ps1` (add `-Pretend`, `-Demo` or `-Build`), then open http://localhost:3000. The user has IDM: never let a browser request audio or zip files, or it floods them with pop-ups.

## 3. Wiring as built

| Part | Pin | Goes to |
|---|---|---|
| Power | Arduino 5V / GND | + rail / − rail |
| DHT22 | + / − / OUT | + rail / − rail / **D2** |
| Soil board | VCC / GND / AO / DO | **D3** / − rail / **A0** / empty |
| LDR | leg 1, hole a10 | + rail, by a wire in row 10 |
| LDR | leg 2, hole a12 | **A1**, by a wire in row 12 |
| 10k resistor | e12 | − rail |
| OLED | VCC / GND / SCL / SDA | + rail / − rail / **A5** / **A4** |

This is the layout the user was given and reported wiring. No photo was ever seen, but every part has been tested working.

**Reserved:** D10 for the button, D7 for the relay. Keep D0 and D1 empty.

## 4. Calibration so far

| Condition | Reading |
|---|---|
| Soil probe in air | 1009 |
| Soil probe in water | about 430 (401 to 467) |
| Light: partly covered / room / flashlight | 127 / about 400 / about 1000 |

Lower soil number means wetter. Real soil has not been measured, so DRY / OK / WET cut-offs are provisional. Details: [docs/calibration.md](docs/calibration.md).

## 5. Lessons learned

- **125.0 C and 100.0 % together** meant bad DHT22 power wiring. The Stage 1 sketch accepts it as valid, so later code must reject impossible values.
- Keep all rail wires **close together near the end that works**. Moving them there fixed the DHT22. A rail split in the middle is likely but was never proven.
- An **empty analog pin copies the one read before it**. Soil and light moving together means a loose signal wire.
- The soil board's light **blinks every 2 seconds** when its power wiring is right.
- **Light stuck at 1022** meant the 10k resistor had no path to ground.
- **Uploads fail with a wire in D0.**
- If COM3 disappears, ask whether the USB is plugged in and the power light is on. If it is plugged in with no light, unplug at once.
- The board **froze once** after the screen stopped answering for a moment. Likely a loose wire. The sketch now skips a missing screen (`SCREEN,0`), and a 2 s watchdog restarts a frozen program.
- Flash is **96% full**: new features on the board need something removed first.
- Right after the port opens, old lines can arrive repeated or cut off. Throw away the first few seconds, as the command below does.

## 6. Commands (PowerShell, from the repo folder)

Board: genuine-ID Arduino Uno on **COM3**. Installed: Arduino CLI 1.6.0, Uno core 1.8.8, DHT sensor library, Adafruit Unified Sensor, U8g2, Node 26, Python 3.14 (default) and 3.11.

```powershell
$cli = 'C:\Program Files\Arduino CLI\arduino-cli.exe'
& $cli board list
& $cli compile --fqbn arduino:avr:uno firmware\stage4_oled_hello
& $cli upload -p COM3 --fqbn arduino:avr:uno firmware\stage4_oled_hello
```

Python service and its tests:

```powershell
.\.venv\Scripts\python.exe -m pytest -q python\tests
.\.venv\Scripts\python.exe python\api.py --fake
```

Screenshot every OLED face (board plugged in, `firmware/naweerah` uploaded):

```powershell
powershell -ExecutionPolicy Bypass -File tools\oled_shots.ps1 -Out shots.txt
python tools\shots_to_png.py shots.txt sheet.png
```

Read 10 fresh lines:

```powershell
$p = New-Object System.IO.Ports.SerialPort 'COM3',9600
$p.ReadTimeout = 5000; $p.DtrEnable = $true; $p.Open()
Start-Sleep -Seconds 3; $p.DiscardInBuffer(); $null = $p.ReadLine()
$n = 0
try { while ($n -lt 10) { try { $p.ReadLine().Trim() } catch [TimeoutException] { "(nothing for 5 s)" }; $n++ } } finally { $p.Close() }
```

Only one program can use COM3 at a time. Opening the port restarts the sketch.

## 7. How to work with the user

1. **Claude writes all the code.** The user does the wiring.
2. **Very simple words and small analogies.** Short messages. Say where a hole is, not just its name.
3. **One change at a time.** For wiring:
   - confirm the part is in hand
   - "unplug the USB"
   - a small "pin → where it goes" table
   - "plug in and say done"
   - Claude uploads, reads the result and says what it means
4. Wire by the **labels printed on the part**, never by pin position.
5. **Never report a pass without evidence.** For the screen, ask the user what they see or for a photo.
6. If a reading looks wrong, give one likely cause and one thing to try.
7. Commit after each working step. Ask before pushing anything online.

## 8. Pump circuit (for step 5, not wired yet)

The pump has its own battery power, never the Arduino's.

```
Battery +  --> relay COM          Arduino D7  --> relay IN
relay NO   --> pump RED           Arduino 5V  --> relay VCC
pump BLACK --> Battery -          Arduino GND --> relay GND

1N4007 diode across the pump wires, striped end on RED
```

- Use **NO, not NC**, so the pump is off by default.
- The diode backwards shorts the batteries. Check it before connecting power.
- The user runs it on **4 AA cells (6 V)**: it did not run with 3, probably because the empty slot was not bridged. Check that the pump is rated for 6 V.
- **Never run the pump dry.** It sits fully under water: water enters the hole and leaves by the nozzle.
- Keep the tube's far end **above the water level**, or water can keep flowing with the pump off.
- Keep water away from the laptop, Arduino and breadboard.
- Set the relay's OFF level **before** making D7 an output. Find out in step 4, with no pump, whether the relay switches on with LOW or HIGH.

## 9. Safety rules that must not be weakened

- The AI only advises. Only `CMD,PUMP`, sent by the control layer, can start the pump.
- The Arduino enforces every limit itself: 10 s maximum run, 10 min cooldown, pump off at boot, on an impossible value or two missed DHT22 readings in a row, and after 10 s without a message from Python.
- Any button press while watering stops the pump at once and starts the cooldown.
- Simulated data is labelled wherever it is shown, and never trains or scores the model.

## 10. Final tests (all must pass)

| Scenario | Expected result |
|---|---|
| Dry soil | Model recommends water, control layer allows it within limits |
| Moist soil | No watering |
| Hot and dry | Watering recommended, still within runtime and cooldown |
| Invalid sensor | Pump stays off, error on screen and website |
| Maximum runtime | Pump stops at the limit even if soil still reads dry |
| Cooldown | Second watering blocked until it ends |
| Manual stop | Pump stops at once, from button and website |
| Link loss | After about 10 s without Python, "AI: OFFLINE" and pump off |

In each one, the OLED face, the website's expression and sound, and the stored event must agree.

## 11. Still open

- **To buy or confirm:** 3 AA alkaline cells, tube fit on the nozzle (needs about 6 to 7 mm inside), water container and tray, pot, soil and plant.
- **Unknown:** real-soil cut-offs.
- **To agree with the user:** final pump run and cooldown times, and how readings are labelled.
- **To check:** the licence inside the chosen 3D model before using it, and the licence of every sound.
- **For the report:** credit the rice dataset (Walid and Ashar, CC BY 4.0), say that its pump code 1 is *our reading* of "water it", explain the labelling method and that the past year is simulated. Check that the course accepts Next.js instead of Streamlit, and no LEDs or buzzer.
- The resistive soil probe corrodes over time. A capacitive V1.2 sensor can replace it, but it needs recalibrating.

## 12. Prompt to paste into the new session

```
Read HANDOFF.md and docs/PLAN.md fully before doing anything. We are building
Naweerah, the kawaii catgirl smart irrigation helper. You write all the code, I do
the wiring. Guide me in very simple words, one change at a time, with small wiring
tables, and wait for me to say "done". Never say something works without evidence.

The sensors and the OLED already work. Start with step 1 of the build order:
Naweerah's faces on the OLED, cycling as a demo.
```
