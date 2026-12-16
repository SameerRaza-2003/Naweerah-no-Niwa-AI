"""Safety rules, tested against the pretend Arduino with a pretend clock."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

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
    ("ERR,dht", "bad"),
    ("DATA,950,24.3", "junk"),
    ("DATA,1009,17.8,55.8,8155.6,818", "junk"),  # a garbled line we really received
    ("DATA,950,nan,45.1,310", "junk"),
    (".9,53.5,1022", "junk"),
    ("", "junk"),
    ("PUMP,1", "pump_on"),
    ("PUMP,0,limit", "pump_off"),
    ("FACE,dry", "face"),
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
    rig.run(3)
    assert not rig.pumping()
    assert rig.station.status()["reading_ok"] is False
    assert rig.station.request_water("website").reason == "No valid sensor reading"


def test_device_stops_itself_when_python_goes_silent():
    rig = Rig()
    rig.device.last_heard = rig.now
    rig.device.pump_since = rig.now + 5         # so the time limit is not what stops it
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
