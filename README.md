# Naweerah no Niwa AI

*Naweerah's garden.* In Japanese, *ai* (愛) also means love.

A smart irrigation system with a catgirl helper. An Arduino reads the soil, air and light, Python stores the
readings and guards the pump, and a 3D website shows how the plant feels.

```powershell
python -m venv .venv                                   # first time only
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\start.ps1                                            # real Arduino, or demo mode until it is plugged in
.\start.ps1 -Pretend                                   # always the pretend one
.\start.ps1 -Demo                                      # 30 s rest between waterings, for showing
```

Then open http://localhost:3000. If Windows blocks the script, use `powershell -ExecutionPolicy Bypass -File start.ps1`.
After changing the website's code, add `-Build`. The first start also downloads her voice lines (needs `ffmpeg`).

The switch at the top picks who gives the advice, and the scene follows:

| Mode | Advisor | Looks at |
|---|---|---|
| Garden | AI Advisor, built with fuzzy logic: IF-THEN rules we wrote (`python/advisors.py`) | Soil, temperature, humidity, light |
| Rice field | Decision tree learned from public data (`python/train_model.py`) | Soil, growth stage |

Neither can move the pump by itself: the safety rules in Python and on the Arduino are the same in both modes.
To retrain the tree: `pip install scikit-learn pandas`, then `python python/train_model.py`.

**Demo mode** (switch under her name) gives a pretend plant with sliders while the Arduino is away. It never talks
to the real pump, and ends by itself when the Arduino is plugged in.

**Online version:** opened from anywhere but `localhost`, the website plays a pretend plant in the browser
(`web/lib/pretend.ts`) until you press Connect Arduino (`web/lib/usb.ts`). To publish: `cd web`, then `vercel --prod`.
After retraining the tree or changing the rules, run `tools/export_web_data.py` and keep `pretend.ts` and `usb.ts` the same as Python.

| Folder | What is inside |
|---|---|
| `firmware/naweerah` | Arduino sketch: sensors, pump rules and Naweerah's faces on the OLED |
| `python` | Station service, pump safety rules, simulated year, tests |
| `web` | Next.js website with the 3D farm |
| `data/rice` | The public rice dataset and its credit |
| `docs` | Plan, calibration and test results |

Close the station before uploading a sketch, because only one program can use the USB port.
The yearly statistics are simulated and say so on screen.

## Things to try

- **Show me around:** Naweerah explains the whole project in about a minute.
- **Why?:** see both advisors think, and drag the dot to change the soil.
- **Live:** save the readings as a table for Excel.
- **The farm:** tap the kites, trees, birds and buildings. There are eight secrets.

## Use the Arduino from the website

1. Upload `firmware/naweerah` to the Arduino and plug it in.
2. Close `start.ps1` and the Arduino IDE's Serial Monitor. Only one program can use the Arduino at a time.
3. Open https://naweerah-no-niwa.vercel.app in Chrome or Edge on the same computer.
4. Press **Connect Arduino** and choose the Arduino.

Keep the page open while watering. If it closes, the Arduino stops the pump by itself within 10 seconds.

## Streamlit dashboard

A plain second view of the same plant station, next to the 3D website. It uses the same Python service, so the same safety rules apply.

```
pip install -r requirements.txt
python python/api.py --fake          # pretend Arduino (leave out --fake for the real one)
streamlit run python/dashboard.py    # opens http://localhost:8501
```

**Connect Arduino** at the top moves it to the real Arduino on USB, even when it was started with `--fake`. Close the Arduino IDE and the website's own Connect Arduino first, because only one program can use the port.

It shows the live readings, what the AI Advisor or the decision tree thinks and why, Water now, STOP, automatic watering, the last hour as charts, the diary, and weather sliders for the pretend plant.

