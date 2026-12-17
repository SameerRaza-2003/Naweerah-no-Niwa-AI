"""Safety rules, tested against the pretend Arduino with a pretend clock."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from advisors import RiceTree, fuzzy
from db import Database
from fake_device import FakeDevice
from receiver import Station, parse_line


class Rig:
    def __init__(self, soil=800.0):
        self.now = 1000.0
        clock = lambda: self.now
        self.device = FakeDevice(clock=clock, demo=True, soil=soil, nap=0)
        self.db = Database(":memory:")
        self.messages = []
        self.station = Station(self.device, self.db, demo=True, clock=clock, publish=self.messages.append)
        self.run(3)

    def run(self, seconds):
        for _ in range(int(seconds * 10)):
            self.now += 0.1
            self.station.step()

    def kinds(self):
        return [e["kind"] for e in reversed(self.db.events("sim", 100))]

    def pumping(self):
        return self.device.pump_since is not None


@pytest.mark.parametrize("line,kind", [
    ("DATA,950,24.3,45.1,310", "data"),
    ("DATA,950,125.0,100.0,310", "bad"),        # the real wiring fault we saw
    ("DATA,1006,68.2,10.1,403", "bad"),         # and a second one
    ("DATA,2000,24.3,45.1,310", "bad"),
    ("ERR,dht", "missed"),
    ("ERR,range", "bad"),
    ("DATA,950,24.3", "junk"),
    ("DATA,1009,17.8,55.8,8155.6,818", "junk"),  # a garbled line we really received
    ("DATA,950,nan,45.1,310", "junk"),
    (".9,53.5,1022", "junk"),
    ("", "junk"),
    ("PUMP,1", "pump_on"),
    ("PUMP,0,limit", "pump_off"),
    ("FACE,dry", "face"),
    ("PRACTICE,1", "practice_on"),
    ("PRACTICE,0,limit", "practice_off"),
])
def test_parse(line, kind):
    assert parse_line(line)[0] == kind


def test_dry_soil_auto_waters_and_stops_at_limit():
    rig = Rig()
    rig.station.set_auto(True)
    rig.run(3)
    assert rig.pumping()
    rig.run(11)
    assert not rig.pumping()
    assert rig.kinds().count("pump_on") == 1


def test_auto_is_off_by_default():
    rig = Rig()
    rig.run(20)
    assert rig.station.advice == 1 and not rig.pumping()


def test_moist_soil_no_auto_watering():
    rig = Rig(soil=600)
    rig.station.set_auto(True)
    rig.run(20)
    assert "pump_on" not in rig.kinds()


def test_wet_soil_refuses_even_manual_request():
    rig = Rig(soil=440)
    assert not rig.station.request_water("website").allowed


def test_cooldown_blocks_second_watering():
    rig = Rig()
    assert rig.station.request_water("website").allowed
    rig.run(12)
    rig.device.soil = 900
    rig.run(3)
    assert "Resting" in rig.station.request_water("website").reason
    rig.run(30)
    assert rig.station.request_water("website").allowed


def test_cooldown_survives_restart():
    rig = Rig()
    rig.station.stop("website")
    again = Station(rig.device, rig.db, demo=True, clock=lambda: rig.now)
    assert again.control.cooldown_left(rig.now) > 0


def test_manual_stop_is_immediate_and_starts_cooldown():
    rig = Rig()
    rig.station.request_water("website")
    rig.run(1)
    assert rig.pumping()
    rig.station.stop("website")
    assert not rig.pumping()
    rig.run(1)
    assert not rig.station.request_water("website").allowed


def test_lost_stop_command_is_repeated():
    rig = Rig()
    rig.station.request_water("website")
    rig.run(1)
    real_send, lost = rig.device.send, []
    rig.device.send = lambda line: lost.append(line) or True    # this one gets lost
    rig.station.stop("website")
    rig.device.send = real_send
    assert lost == ["CMD,STOP"] and rig.pumping()
    rig.run(0.5)
    assert not rig.pumping()


def test_sensor_fault_stops_pump_and_blocks_watering():
    rig = Rig()
    rig.station.request_water("website")
    rig.run(1)
    rig.device.broken = True
    rig.run(5)                                  # two missed readings
    assert not rig.pumping()
    assert rig.station.status()["reading_ok"] is False
    assert rig.station.request_water("website").reason == "No valid sensor reading"


def test_one_missed_reading_is_forgiven_but_two_stop_the_pump():
    rig = Rig()
    rig.station.request_water("website")
    rig.run(1)
    rig.station.handle("ERR,dht")
    rig.station.tick()
    assert rig.pumping() and rig.station.status()["reading_ok"]
    rig.station.handle("ERR,dht")
    rig.station.tick()
    assert not rig.pumping()


def test_impossible_value_stops_the_pump_at_once():
    rig = Rig()
    rig.station.request_water("website")
    rig.run(1)
    rig.station.handle("ERR,range")
    rig.station.tick()
    assert not rig.pumping()


def test_device_stops_itself_when_python_goes_silent():
    rig = Rig()
    rig.device.last_heard = rig.now
    rig.device.pump_since = rig.now + 10        # so the time limit is not what stops it
    for _ in range(110):
        rig.now += 0.1
        lines = rig.device.read_lines()
        if any(l == "PUMP,0,link" for l in lines):
            break
    else:
        pytest.fail("pump kept running")


def test_unplugged_arduino_goes_offline():
    rig = Rig()
    rig.device.unplugged = True
    rig.run(12)
    assert rig.station.status()["online"] is False
    assert not rig.station.request_water("website").allowed
    assert rig.kinds()[-2:] == ["offline", "refused"]


def test_unplugged_while_watering_does_not_stay_on():
    rig = Rig()
    rig.station.request_water("website")
    rig.run(1)
    rig.device.unplugged = True
    rig.run(12)
    assert rig.station.status()["pump_on"] is False
    assert rig.station.control.cooldown_left(rig.now) > 0


def test_unconfirmed_request_is_cancelled():
    rig = Rig()
    rig.device.last_stop = rig.now              # the Arduino itself refuses
    rig.station.request_water("website")
    rig.run(4)
    assert "no_reply" in rig.kinds() and not rig.pumping()


def test_face_is_published_once_per_change():
    rig = Rig()
    rig.run(25)                                 # includes the 10 s repeats
    assert [m["face"] for m in rig.messages if m["type"] == "face"].count("dry") == 1


def test_simulated_year_is_repeatable_and_seasonal():
    import datetime as dt
    from simulate_year import simulate
    a, b = simulate(dt.date(2026, 12, 16)), simulate(dt.date(2026, 12, 16))
    assert a == b and len(a) == 365 and a[-1]["day"] == "2026-12-15"
    avg = lambda season, key: sum(r[key] for r in a if r["season"] == season) / sum(r["season"] == season for r in a)
    assert avg("summer", "temp") > avg("winter", "temp") + 12
    assert avg("summer", "waterings") > avg("winter", "waterings")
    assert avg("monsoon", "hum") > avg("summer", "hum")


def test_api_status_stop_and_foreign_website(tmp_path):
    from fastapi.testclient import TestClient
    from api import create_app

    with TestClient(create_app(FakeDevice(), tmp_path / "t.db", demo=True)) as client:
        assert client.get("/status").json()["source"] == "sim"
        assert client.post("/pump/stop").json() == {"sent": True}
        assert client.get("/events").json()
        assert client.post("/pump/request", headers={"origin": "https://evil.example"}).status_code == 403
        with client.websocket_connect("/live") as ws:
            assert ws.receive_json()["type"] == "status"


def test_practice_run_is_never_stored_as_real_watering():
    rig = Rig()
    for line in ("PRACTICE,1", "DATA,800,24.0,50.0,400"):
        rig.station.handle(line)
    assert rig.station.status()["pump_on"] and rig.station.status()["practice"]
    rig.station.handle("PRACTICE,0,limit")
    assert "pump_on" not in rig.kinds() and rig.kinds()[-2:] == ["practice_on", "practice_off"]
    assert not any(r["pump_state"] for r in rig.db.history(0, "sim", 100))


def test_trying_a_face_changes_the_screen_but_never_the_pump():
    rig = Rig()
    assert rig.station.show("watering")
    rig.run(1)
    assert rig.station.status()["face"] == "watering" and not rig.pumping()
    rig.station.show(None)
    rig.run(1)
    assert rig.station.status()["face"] == "dry"
    rig.station.request_water("website")
    rig.run(1)
    assert not rig.station.show("dark")             # real watering always wins


def test_stop_without_watering_is_not_logged_as_watering():
    rig = Rig()
    rig.station.stop("website")
    rig.run(1)
    assert "pump_off" not in rig.kinds()


def test_oled_website_and_station_agree():
    """Same faces, same order and same words everywhere, and a voice line for each face."""
    import re
    from fake_device import FACES as fake
    from receiver import FACES
    root = Path(__file__).resolve().parents[2]
    oled = [[c for c in row] for row in re.findall(r'\{"(\w+)",\s*"([^"]*)",\s*"([^"]*)",\s*"([^"]*)",\s*"[^"]*"\}',
                                                   (root / "firmware/naweerah/face.h").read_text("utf-8"))]
    site = re.findall(r'^\s+(\w+):\s+\{ says: "([^"]+)"', (root / "web/lib/moods.ts").read_text("utf-8"), re.M)
    letters = lambda text: re.sub(r"[^a-z]", "", text.lower())
    assert [r[0] for r in oled] == [n for n, _ in site] == list(FACES) == list(fake)
    assert [letters("".join(r[1:])) for r in oled] == [letters(says) for _, says in site]
    sys.path.insert(0, str(root / "tools"))
    from get_voices import LINES
    assert set(FACES) <= set(LINES)


def test_a_lasting_sensor_fault_is_logged_once():
    rig = Rig()
    rig.device.broken = True
    rig.run(20)
    assert rig.kinds().count("sensor_error") == 1


def test_old_impossible_readings_are_not_trusted(tmp_path):
    db = Database(tmp_path / "old.db")
    db.add_reading(1, {"soil": 1000, "temp": 68.2, "hum": 10.0, "light": 400}, True, 1, False, "real")
    db.close()
    assert Database(tmp_path / "old.db").history(0, "real", 10)[0]["valid"] == 0


# ----- the two advisors -----
def reading(soil, temp=22.0, hum=50.0, light=400):
    return {"soil": soil, "temp": temp, "hum": hum, "light": light}


def test_fuzzy_rules():
    assert fuzzy(reading(850))["water"] and not fuzzy(reading(600))["water"] and not fuzzy(reading(450))["water"]
    nearly_dry = 670
    assert not fuzzy(reading(nearly_dry))["water"]
    assert fuzzy(reading(nearly_dry, temp=38, hum=20))["water"]             # hot, dry air: water early
    assert not fuzzy(reading(nearly_dry, temp=38, hum=80))["water"]         # hot but humid: wait


def test_wetter_soil_never_makes_either_advisor_want_more_water():
    tree = RiceTree()
    advisors = [fuzzy] + [lambda v, s=s: tree(v, s) for s in range(1, 7)]
    for advise in advisors:
        for temp in (5, 22, 40):
            answers = [advise(reading(soil, temp))["water"] for soil in range(1023, -1, -5)]    # dry to wet
            assert answers == sorted(answers, reverse=True)


def test_rice_tree_gives_its_reasons_and_uses_the_stage():
    tree = RiceTree()
    young, later = tree(reading(600), 1), tree(reading(600), 3)
    assert young["water"] and not later["water"]
    assert all(step["text"] and step["answer"] in ("yes", "no") for step in young["why"])


def test_mode_changes_the_advice_but_not_the_safety_rules():
    rig = Rig(soil=600)
    assert rig.station.status()["mode"] == "garden" and rig.station.advice == 0
    rig.station.set_auto(True)
    rig.station.set_mode("rice")
    assert rig.station.advice == 1
    assert rig.station.auto is False            # the new advisor must be trusted on purpose
    rig.device.soil = 440
    rig.run(3)
    assert not rig.station.request_water("website").allowed


def test_mode_survives_restart():
    rig = Rig()
    rig.station.set_mode("rice")
    rig.station.set_stage(4)
    again = Station(rig.device, rig.db, demo=True, clock=lambda: rig.now)
    assert (again.mode, again.stage) == ("rice", 4)


# ----- demo mode -----
class AbsentArduino:
    """A real port with nothing on it. Remembers what was sent to it."""
    source = "real"

    def __init__(self):
        self.sent, self.lines = [], []

    def read_lines(self):
        lines, self.lines = self.lines, []
        return lines

    def send(self, line):
        self.sent.append(line)
        return True

    def close(self):
        pass


def real_rig():
    rig = Rig()
    rig.device = AbsentArduino()
    rig.db = Database(":memory:")
    rig.station = Station(rig.device, rig.db, clock=lambda: rig.now, publish=rig.messages.append)
    rig.station.find_arduino = lambda: None
    return rig


def test_demo_mode_waters_without_telling_the_real_arduino():
    rig = real_rig()
    assert rig.station.set_play(True) is None
    rig.station.device.nap = 0
    rig.run(3)
    rig.device.sent.clear()
    assert rig.station.set_world(soil=900)
    rig.run(1)
    assert rig.station.advice == 1
    assert rig.station.request_water("website").allowed
    rig.run(3)
    status = rig.station.status()
    assert status["source"] == "sim" and status["pump_on"] and status["reading"]["soil"] < 900
    rig.run(10)
    assert rig.device.sent == []
    assert rig.db.history(0, "real", 100) == [] and rig.db.real_days() == []


def test_demo_mode_ends_when_the_arduino_is_plugged_in():
    rig = real_rig()
    rig.station.set_play(True)
    rig.station.device.nap = 0
    rig.run(3)
    rig.station.set_auto(True)
    rig.station.find_arduino = lambda: "COM3"
    rig.run(3)
    assert not rig.station.playing
    status = rig.station.status()
    assert status["source"] == "real" and status["reading"] is None and status["auto"] is False


def test_demo_mode_and_its_sliders_are_refused_with_a_real_arduino():
    rig = real_rig()
    rig.device.lines = ["DATA,800,22.0,50.0,400"]
    rig.run(1)
    assert "plugged in" in rig.station.set_play(True)
    assert not rig.station.playing
    assert rig.station.set_world(soil=100) is False


def test_demo_weather_changes_her_face():
    rig = Rig(soil=620)
    for change, face in (({"temp": 42}, "hot"), ({"temp": 5}, "cold"), ({"temp": 22, "light": 20}, "dark"), ({"broken": True}, "error")):
        rig.station.set_world(**change)
        rig.run(5)
        assert rig.station.face == face


@pytest.mark.parametrize("demo, seconds", [(True, 5), (False, 10)])
def test_only_demo_waterings_are_short(demo, seconds):
    now = [1000.0]
    device = FakeDevice(clock=lambda: now[0], demo=demo, nap=0)
    device.send("CMD,PUMP")
    start = now[0]
    while device.pump_since is not None or now[0] == start:
        now[0] += 0.1
        device.last_heard = now[0]
        device.read_lines()
        assert now[0] - start < 12
    assert now[0] - start == pytest.approx(seconds, abs=0.15)


def test_connect_finds_no_arduino():
    rig = Rig()
    rig.station.find_arduino = lambda: None
    assert "No Arduino" in rig.station.connect_arduino()
    assert rig.station.status()["source"] == "sim"


def test_connect_refuses_a_busy_port():
    rig = Rig()
    rig.station.find_arduino = lambda: "COM3"
    def busy(port):
        raise OSError("access denied")
    rig.station.try_port = busy
    assert "Another program" in rig.station.connect_arduino()
    assert rig.station.status()["source"] == "sim"


def test_connect_moves_a_fake_start_to_the_real_arduino():
    rig = Rig()
    rig.station.set_auto(True)
    rig.station.find_arduino = lambda: "COM3"
    rig.station.try_port = lambda port: None
    assert rig.station.connect_arduino() is None
    status = rig.station.status()
    assert status["source"] == "real" and status["port"] == "COM3"
    assert status["auto"] is False and status["reading"] is None and status["demo"] is False
    assert rig.station.connect_arduino() is None          # pressing it twice changes nothing

