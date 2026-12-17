"""Naweerah no Niwa: the Streamlit dashboard.

A plain second view of the same plant station. It talks to the Python service (api.py) exactly like the
3D website does, so the same safety rules apply: this page can only ask for water, never force the pump.

    python python/api.py --fake        (or without --fake, with the Arduino plugged in)
    streamlit run python/dashboard.py
"""
import datetime as dt
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import httpx
import psutil
import pandas as pd
import streamlit as st

STATION = "http://127.0.0.1:8000"
HERE = Path(__file__).resolve().parent
STATION_LOG = Path(tempfile.gettempdir()) / "naweerah-station.log"
MODES = {"garden": "Garden: AI Advisor (fuzzy logic)", "rice": "Rice field: decision tree"}
WHO = {"website": "the website", "automatic": "automatic watering", "button": "the button"}
STOPS = {"done": "finished", "limit": "run limit reached", "button": "button pressed", "stop": "STOP pressed",
         "link": "link to the laptop lost", "error": "sensor error"}

st.set_page_config(page_title="Naweerah no Niwa", page_icon="🌸", layout="wide")


def get(path, **params):
    return httpx.get(STATION + path, params=params, timeout=3).json()


def post(path, **params):
    try:
        response = httpx.post(STATION + path, params=params, timeout=5)
    except httpx.HTTPError:
        st.toast("The plant station did not answer.")
        return None
    if response.status_code == 404:
        return {"ok": False, "allowed": False, "old": True, "reason": "This plant station is an older version"}
    return response.json()


# ----- the plant station itself, so one button can do everything -----
def running_stations():
    """Plant stations (api.py) listening on this computer."""
    found = []
    for link in psutil.net_connections(kind="tcp"):
        if link.laddr and link.laddr.port == 8000 and link.status == psutil.CONN_LISTEN and link.pid:
            try:
                program = psutil.Process(link.pid)
                if any(part.endswith("api.py") for part in program.cmdline()):
                    found.append(program)
            except psutil.Error:
                pass
    return found


def start_station():
    """Close any plant station on this computer and start this one. It finds the Arduino by itself."""
    try:
        httpx.post(STATION + "/pump/stop", timeout=2)        # never leave a pump running
    except httpx.HTTPError:
        pass
    for program in running_stations():
        program.terminate()
        try:
            program.wait(5)
        except psutil.TimeoutExpired:
            program.kill()
    log = open(STATION_LOG, "ab")
    alone = {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.DETACHED_PROCESS} if os.name == "nt" \
        else {"start_new_session": True}
    subprocess.Popen([sys.executable, str(HERE / "api.py")], cwd=HERE.parent, stdin=subprocess.DEVNULL,
                     stdout=log, stderr=subprocess.STDOUT, **alone)
    for _ in range(40):
        time.sleep(0.5)
        try:
            get("/status")
            return True
        except httpx.HTTPError:
            pass
    return False


def connect_arduino():
    """Returns None when connected, or why not."""
    answer = post("/connect")
    if answer is None or answer.get("old"):
        if not start_station():
            return f"The plant station did not start. Its messages are in {STATION_LOG}"
        if get("/status")["source"] == "real":
            return None
        answer = post("/connect")
    return None if answer and answer["ok"] else (answer or {}).get("reason", "The plant station did not answer")


def note(text):
    """A message that stays on the page for 20 seconds, instead of a pop-up that is easy to miss."""
    st.session_state.note = (text, dt.datetime.now())


def when(ts):
    moment = dt.datetime.fromtimestamp(ts)
    return moment.strftime("%H:%M:%S" if moment.date() == dt.date.today() else "%d %b %H:%M")


def diary_line(e):
    kind, detail = e["kind"], e["detail"] or ""
    if kind == "pump_request":
        return f"Asked for water ({WHO.get(detail, detail)})"
    if kind == "pump_on":
        return "Pump started"
    if kind == "pump_off":
        return f"Pump stopped: {STOPS.get(detail.split(' ')[0], detail)}"
    if kind == "manual_stop":
        return f"STOP from {WHO.get(detail, detail)}"
    if kind == "refused":
        return f"Watering refused: {detail}"
    if kind == "auto":
        return f"Automatic watering turned {detail}"
    if kind == "mode":
        return f"Moved to the {'rice field' if detail == 'rice' else 'garden'}"
    if kind == "no_reply":
        return "The Arduino did not confirm the pump"
    return detail or kind.replace("_", " ")


st.title("🌸 Naweerah no Niwa")
st.caption("AI smart irrigation · Streamlit dashboard · the 3D website shows the same station")

try:
    get("/status")
except httpx.HTTPError:
    st.error("The plant station is not running.")
    if st.button("▶ Start the plant station", type="primary"):
        with st.spinner("Starting it. With the Arduino plugged in, it connects by itself..."):
            started = start_station()
        if started:
            st.rerun()
        st.error(f"It did not start. Its messages are in {STATION_LOG}")
    st.stop()


@st.fragment(run_every="2s")
def live():
    s = get("/status")
    r = s["reading"] or {}
    real = s["source"] == "real"

    left, button, right = st.columns([5, 2, 2], vertical_alignment="center")
    with left:
        if not real:
            st.info("Pretend plant: these readings are not from the sensors.")
        elif s["online"]:
            st.success(f"Connected to the Arduino{' on ' + s['port'] if s.get('port') else ''}.")
        else:
            st.error("The Arduino is not answering. Watering is blocked until it does.")
    with button:
        if not real and st.button("🔌 Connect Arduino", type="primary", width="stretch"):
            with st.spinner("Connecting to the Arduino..."):
                problem = connect_arduino()
            if problem:
                note(problem)
            else:
                note("Connected. The Arduino restarts when it is opened, so the first readings take a few seconds.")
                st.rerun()
        if real and st.button("Use the pretend plant", width="stretch"):
            answer = post("/play/true")
            if answer and answer["ok"]:
                st.session_state.pop("note", None)
                st.rerun()
            elif answer:
                note(answer["reason"])
    message = st.session_state.get("note")
    if message and (dt.datetime.now() - message[1]).seconds < 20:
        (st.success if message[0].startswith("Connected") else st.warning)(message[0])
    with right:
        st.metric("Pump", f"ON · {s['pump_seconds']:.0f} s" if s["pump_on"] else "off")

    a, b, c, d = st.columns(4)
    a.metric("Soil moisture", f"{s['moisture']:.0f} %" if s["moisture"] is not None else "—",
             s["soil_label"] or "no valid reading", delta_color="off", delta_arrow="off")
    b.metric("Temperature", f"{r['temp']:.1f} °C" if r.get("temp") is not None else "—")
    c.metric("Humidity", f"{r['hum']:.0f} %" if r.get("hum") is not None else "—")
    d.metric("Light", f"{r['light']}" if r.get("light") is not None else "—", "0 dark · 1023 bright", delta_color="off", delta_arrow="off")

    st.divider()
    advice_col, control_col = st.columns([3, 2], gap="large")

    with advice_col:
        st.subheader("What the AI thinks")
        opinion = (s["opinions"] or {}).get(s["mode"])
        if not opinion:
            st.info("Waiting for a valid reading.")
        else:
            words = "**Water it**" if opinion["water"] else "**No water needed**"
            if s["mode"] == "garden":
                st.markdown(f"{MODES['garden']} says {words}  ·  need for water **{opinion['score']} / 100** (50 or more means water)")
                st.progress(min(100, opinion["score"]) / 100)
                st.dataframe(pd.DataFrame([{"Rule": w["text"], "How true": f"{w['strength'] * 100:.0f} %",
                                            "Votes": w["vote"]} for w in opinion["why"]]),
                             hide_index=True, width="stretch")
            else:
                st.markdown(f"{MODES['rice']} says {words}  ·  stage {s['stage']}, {opinion['score']} % of similar rows were watered")
                st.dataframe(pd.DataFrame([{"Question": w["text"], "Seen": w["seen"], "Answer": w["answer"]}
                                           for w in opinion["why"]]), hide_index=True, width="stretch")
        st.caption("The AI only advises. The safety rules in Python and on the Arduino make the final decision.")

    with control_col:
        st.subheader("Controls")
        st.markdown(f"Safety check: **{'OK to water' if s['may_water'] else s['reason']}**")
        one, two = st.columns(2)
        if one.button("💧 Water now", type="primary", width="stretch", disabled=not s["online"]):
            answer = post("/pump/request")
            if answer and not answer["allowed"]:
                st.toast(f"Not now: {answer['reason']}")
        if two.button("⏹ STOP", width="stretch"):
            post("/pump/stop")
        auto = st.toggle("Automatic watering", value=s["auto"],
                         help="Lets the safety rules act on the AI's advice by themselves.")
        if auto != s["auto"]:
            post(f"/auto/{str(auto).lower()}")
        mode = st.radio("Who advises", list(MODES), index=list(MODES).index(s["mode"]),
                        format_func=MODES.get, horizontal=True)
        if mode != s["mode"]:
            post(f"/mode/{mode}")
        if s["mode"] == "rice":
            stage = st.select_slider("Rice growth stage", options=[1, 2, 3, 4, 5, 6], value=s["stage"])
            if stage != s["stage"]:
                post(f"/stage/{stage}")

    st.divider()
    chart_col, diary_col = st.columns([3, 2], gap="large")
    with chart_col:
        st.subheader("The last hour")
        rows = get("/history", hours=1)
        if rows:
            table = pd.DataFrame(rows)
            table = table[table["valid"] == 1]
            table["time"] = pd.to_datetime(table["ts"], unit="s", utc=True).dt.tz_convert(dt.datetime.now().astimezone().tzinfo)
            table["moisture"] = ((1009 - table["soil"]) / (1009 - 430) * 100).clip(0, 100)
            table = table.set_index("time")
            tabs = st.tabs(["Soil moisture %", "Temperature °C", "Humidity %", "Light"])
            for tab, column in zip(tabs, ["moisture", "temp", "hum", "light"]):
                tab.line_chart(table[column], height=220)
            st.download_button("Save these readings as a table", table.reset_index().to_csv(index=False),
                               "naweerah-readings.csv", "text/csv")
        else:
            st.info("No readings yet.")
    with diary_col:
        st.subheader("Diary")
        events = get("/events", limit=30)
        st.dataframe(pd.DataFrame([{"Time": when(e["ts"]), "What happened": diary_line(e)} for e in events]),
                     hide_index=True, width="stretch", height=330)


live()


def weather_sliders():
    s = get("/status")
    if s["source"] == "real":
        return
    with st.sidebar:
        st.header("Pretend weather")
        st.caption("Change the pretend plant's world and watch what the AI and the safety rules do.")
        r = s["reading"] or {"soil": 640, "temp": 25, "hum": 55, "light": 450}
        soil = st.slider("Soil sensor (1009 dry air · 430 water)", 430, 1009, int(r["soil"]))
        temp = st.slider("Temperature °C", 0.0, 45.0, float(r["temp"]), 0.5)
        hum = st.slider("Humidity %", 0, 100, int(r["hum"]))
        light = st.slider("Light", 0, 1023, int(r["light"]))
        broken = st.checkbox("Break the sensor", value=s["broken"])
        if st.button("Apply", type="primary", width="stretch"):
            post("/world", soil=soil, temp=temp, hum=hum, light=light, broken=str(broken).lower())
            st.toast("The weather changed.")


weather_sliders()
