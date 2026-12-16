# Naweerah Smart Irrigation: locked plan

Approved 16 December 2026. This is the agreed plan; change it only when the team decides to, and note the change here. For current status and wiring, see [HANDOFF.md](../HANDOFF.md).

**Naweerah** (نویرہ, "flower petal") is an original kawaii anime catgirl who helps look after the plant. She appears on the device's OLED screen and in a 3D farm website.

## 1. Decisions made
- Claude writes all code and explains it simply. The user does the wiring, one part at a time.
- LEDs and buzzer are skipped. The screen shows those states. The relay stays.
- Next.js replaces Streamlit. Python remains the brain.
- The past year of statistics is **simulated and labelled "simulated" wherever it appears**.
- The user cannot design a 3D model, so we use a free one and add the cat parts in code.

## 2. How it fits together
```
Sensors + relay + OLED + button  (Arduino)
        | USB serial, 9600
Python: receiver -> SQLite -> AI advice -> control layer
        | FastAPI on this laptop only (REST + WebSocket)
Next.js website: 3D farm, Naweerah, plant, statistics
```
- The AI only advises. The control layer decides, and the **Arduino enforces the limits again itself**, in case the laptop freezes.
- Naweerah is the voice, never the decision maker. Her watering animation plays only after the Arduino confirms `PUMP,1`.

## 3. Pins
| Pin | Use | State |
|---|---|---|
| D2 | DHT22 OUT | Working |
| D3 | Soil board VCC | Working |
| A0 | Soil AO | Working |
| A1 | LDR + 10k junction | Working |
| A4 / A5 | OLED SDA / SCL | Working |
| D10 | Push button to GND, `INPUT_PULLUP` | Next |
| D7 | Relay IN | Later |
| D0, D1 | Keep empty (used by USB) | - |

## 4. Serial messages
| Direction | Line | Meaning |
|---|---|---|
| Arduino to Python | `DATA,soil,temp,hum,light` | Reading, every 2 s |
| Arduino to Python | `ERR,dht` / `ERR,range` | Missing / impossible reading |
| Arduino to Python | `PUMP,1` / `PUMP,0,reason` | Started / stopped (`stop`, `limit`, `button`, `link`, `error`). `CMD,STOP` is always answered |
| Arduino to Python | `PRACTICE,1` / `PRACTICE,0,reason` | The same, while no pump is wired. Never counted as real watering |
| Arduino to Python | `FACE,name` | The OLED face just changed, e.g. `FACE,dry`. Sent once per change, and repeated every 10 s so a newly opened website catches up |
| Python to Arduino | `REC,0` / `REC,1` | Advice. Changes the screen only. Sent every 2 s, so it also proves the link is alive |
| Python to Arduino | `CMD,PUMP` / `CMD,STOP` | The only lines that act on the pump |
| Python to Arduino | `DEMO,0` / `DEMO,1` | Rest for 10 minutes, or 30 s for showing the project |
| Python to Arduino | `SHOW,a` to `SHOW,m`, `SHOW,-` | Try a face for up to 30 s. Real watering and STOP always take over |

Safety, starting values: 10 s maximum run, 10 min cooldown (shorter demo mode, clearly labelled), pump off at boot, on an impossible value or two missed readings in a row, and after 10 s of silence. A manual stop also starts the cooldown.

## 5. Naweerah on the OLED
The screen is one colour, so blush is drawn as small slanted cheek lines. Faces are drawn with U8g2 shapes and small flash-stored images, in page-buffer mode. Text is romaji, because Japanese fonts take too much space.

| State | Face | Example line |
|---|---|---|
| Boot | Sleepy, then eyes open | "Ohayou gozaimasu!" |
| Happy soil | Closed smile, blush, ear wiggle | "Ureshii na~" |
| Dry soil | Teary eyes, droopy ears | "Mou ugokenai ya..." |
| Too wet | Dizzy swirl eyes | "Fura fura~..." |
| Watering | Sparkle eyes, falling drops, seconds counter | "Ima tasukeru kara ne!" |
| Cooldown | Sipping tea, countdown | "Mattete ne!" |
| Hot / cold | Sweat drop / shivering | "Chotto yabai kamo..." / "Chotto kitsui ya..." |
| Dark | Sleeping, "zzz" | "Ato onegai ne..." |
| Sensor error | X eyes | "Mazui yo~!" |
| Laptop silent | Looking around, "?" | "Maigo nano nya?" |
| Manual stop | Puffed cheeks | "Ryoukai desu!" |
| Idle | Random blink, ear twitch, wink | - |

- When several apply, the order is: error, stop, watering, offline, dry / wet, cooldown, hot / cold, dark, happy. Errors and "AI: OFFLINE" always appear in plain words, on every page.
- **Pages:** face, readings, pump and AI, stats. A short press changes page. **While watering, any press stops the pump at once.**
- A face must hold for about 2 s before changing again, so a reading near a cut-off doesn't flicker. Error, stop and watering faces change immediately.
- No `delay()` in the main loop. The button is checked between screen strips. Keep at least 400 bytes of RAM free (Hello used 893 of 2048).

## 6. Website
**World:** a small farm just north of Androon Lahore: clear blue sky, kites, lawn, marigolds, a brick haveli, and a Mughal skyline and city gate beyond the fence. Winter brings fog, never snow. The setting is a story; the sensors and the simulated climate are from Islamabad, and the Year panel says so. The sky follows the real light reading, and the scenery follows the season.

**Naweerah in 3D**
- Base: a CC0 sample from the [VRoid Studio CC0 models](https://opengameart.org/content/vroid-studio-cc0-models). **Read the licence inside the chosen file first**, since that collection's notes are reported to be inconsistent. Record the source in `web/public/models/CREDITS.md`.
- Cat ears, tail, petal hairpin, extra blush and the watering can are built in code and attached to her head, hips and hand, so no modelling is needed.
- She is an original character with wholesome, cute styling. Nothing is copied from an existing anime.
- Fallback if no model suits: a chibi version built entirely in code.
- She follows the cursor, reacts to a head pat, walks to the plant, pours while the pump really runs, and explains charts in speech bubbles. Her personality lines are catgirl slang, but **numbers and warnings are always in plain English too**.

**Sound effects, matched to the OLED**

When the OLED face changes, the Arduino sends `FACE,name`, Python passes it over `WS /live`, and the website plays the matching sound while 3D Naweerah makes the same expression. The target is under half a second after the OLED changes.

Changed on 16 December 2026: the code-made sounds were replaced by real recordings. Her voice is a recorded actress saying **the same words as the OLED bubble**, with real cat, water, bird and cricket recordings around it. Sources and terms: [web/sounds/CREDITS.md](../web/sounds/CREDITS.md).

- **Sounds play once per face change**, never on the 10 s repeat. A new line cuts off the old one, so she never talks over herself.
- If the website itself loses the Python service, it shows OFFLINE and says "Maigo nano nya?" on its own, since no `FACE` message can arrive.
- Browsers block sound until the first click, so the site opens with a "Say hello" button that turns sound on. There is a mute button and a volume slider, and the choice is remembered.
- The voice clips may not be shared on their own, so they are not in Git. `tools/get_voices.py` fetches them, and `start.ps1` runs it when they are missing. All sounds go to the page in one JSON answer (`/sound`), because download managers grab anything that looks like an audio file.
- Every sound also has a visible reaction or text, so nothing depends on hearing it.

**Subject plant:** a 3D potted plant with a face. It droops when dry, perks up when watered, sweats when hot, shivers when cold and sleeps in the dark. Clicking it opens its live readings.

**Panels**
| Panel | Shows |
|---|---|
| Live | Soil, temperature, humidity, light, link status |
| Work log | Each watering, who or what triggered it, why it stopped |
| Why? | The chosen advisor's reasons beside the control layer's decision. The rice mode also shows the tree's scores |
| Year | Soil, climate and watering by season, in Islamabad terms: winter, spring, summer, monsoon, autumn |
| Compare | This season against the others; simulated and real data visibly different |
| Controls | Water now (still checked by the control layer), and a large STOP |

Creative views: a year ring of 365 petals coloured by soil moisture, a seasonal flower-bed chart, and a water-used jar. Ordinary line and bar charts sit beside them for exact values.

**Tech:** Next.js, TypeScript, React Three Fiber, drei, `@pixiv/three-vrm`. The 3D scene loads in the browser only. Include a reduced-motion mode and a 2D view for slow computers.

## 7. Python service
- `python/`: `receiver.py`, `control.py`, `db.py`, `api.py`, `simulate_year.py`, `train_model.py`.
- Table: `readings(id, ts, soil, temp, hum, light, valid, ai_recommendation, pump_state, source)`, with `source` either `real` or `sim`, plus an `events` table for pump activity.
- The service alone owns the USB port, so it must be closed before uploading sketches.
- API: `GET /status`, `/history`, `/seasons`, `/events`; `POST /pump/request`, `/pump/stop`, `/auto/{on}`, `/show/{face}`; `WS /live`. It listens on localhost only.
- Reject impossible values, such as the 125 C / 100 % seen during wiring.
- **Two advisors, one switch (17 December 2026, chosen by the user).** Garden = fuzzy logic written by us. Rice field = a decision tree trained on the public "Dataset for Rice Irrigation System" (doi 10.17632/6tgywdm28j.2, CC BY 4.0). Changing mode turns automatic watering off and never changes the safety rules.
- **Simulated data never trains or scores the model.** Recommended labels: the user marks "needs water" by checking the soil by hand, so the tree isn't just copying the threshold rule.
- Python 3.14 is the default and 3.11 is also installed. Try 3.14 first, then 3.11 if a package fails.

## 8. Build order
| # | Step | Finished when |
|---|---|---|
| 1 | Naweerah's faces on the OLED, cycling as a demo | User confirms every face by photo |
| 2 | Sensors + screen in one sketch | Faces react to dry, wet, covered and flashlight tests |
| 3 | Button on D10 | One press moves one page |
| 4 | Relay alone, no pump | Clicks on command, stays off at boot, on/off level known |
| 5 | Pump with 3 AA cells, under water | Short runs work, all limits and button stop work |
| 6 | Python receiver, database, control layer, API | Link loss stops the pump; events are stored |
| 7 | Real-soil calibration and labelled readings | Dry / OK / wet cut-offs recorded |
| 8 | Simulated year, then the model | Tree compared fairly with the threshold rule |
| 9 | Website: world, then plant, then Naweerah, then sounds, then panels | Live readings move the scene, and each OLED face change plays its matching sound once |
| 10 | Final test table | Every scenario passes |

Steps 6 and 9 can start before batteries arrive, using a simulated device.

**Needed before step 5:** 3 AA alkaline cells, a confirmed tube fit, a water container. **Before step 7:** pot, soil and plant.

## 9. Final tests (all must pass)
Dry soil, moist soil, hot and dry, invalid sensor, maximum runtime, cooldown, manual stop from button and website, and link loss. Each also checks that the OLED face, the website's expression and sound, and the stored event agree.
