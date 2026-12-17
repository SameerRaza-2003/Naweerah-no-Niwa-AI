"""Talks to the Arduino (real or pretend), stores readings, applies the control layer."""
import math
import re
import threading
import time

from advisors import MODES, RiceTree, fuzzy
from fake_device import FakeDevice
from control import Controller, moisture_percent, soil_label

REC_EVERY_S = 2
FACES = ("boot", "happy", "dry", "wet", "watering", "cooldown", "hot", "cold", "dark", "error", "offline", "stop", "wink")
NUMBER = re.compile(r"-?\d+(\.\d+)?$")


def parse_line(line: str):
    """Turn one serial line into (kind, value). Anything odd becomes ("junk", None)."""
    parts = line.strip().split(",")
    if parts[0] == "DATA":
        if len(parts) != 5 or not all(NUMBER.match(p) for p in parts[1:]):
            return "junk", None
        try:
            values = {"soil": int(parts[1]), "temp": float(parts[2]),
                      "hum": float(parts[3]), "light": int(parts[4])}
        except ValueError:
            return "junk", None
        return ("data" if is_possible(values) else "bad"), values
    if parts[0] == "ERR" and len(parts) == 2:
        return ("missed" if parts[1] == "dht" else "bad"), None
    # PRACTICE means the Arduino went through the motions, but no pump is wired yet
    if parts[0] in ("PUMP", "PRACTICE") and len(parts) >= 2 and parts[1] in ("0", "1"):
        kind = parts[0].lower()
        return (f"{kind}_on", None) if parts[1] == "1" else (f"{kind}_off", parts[2] if len(parts) > 2 else "done")
    if parts[0] == "FACE" and len(parts) == 2 and re.fullmatch(r"[a-z]{2,12}", parts[1]):
        return "face", parts[1]
    return "junk", None


def is_possible(v) -> bool:
    """Limits for a plant in a room. Bad wiring has given us 125 C / 100 % and 68 C / 10 %."""
    return (0 <= v["soil"] <= 1023 and 0 <= v["light"] <= 1023
            and math.isfinite(v["temp"]) and -10 <= v["temp"] <= 60 and 0 <= v["hum"] <= 100)


ARDUINO_MAKERS = {0x2341, 0x2A03, 0x1A86, 0x0403}      # Arduino, and the USB chips on copies


def try_port(port):
    """Raises if another program (the Arduino IDE, the website's USB link) is holding the port."""
    import serial
    serial.Serial(port, 9600).close()


def find_arduino():
    """The port name of a plugged-in Arduino, or None."""
    from serial.tools import list_ports
    return next((p.device for p in list_ports.comports() if p.vid in ARDUINO_MAKERS), None)


class SerialDevice:
    """The real Arduino on a USB port. Reconnects by itself if unplugged."""

    source = "real"

    def __init__(self, port=None):
        self.port, self.link, self.buffer = port, None, b""

    def read_lines(self):
        import serial
        try:
            if self.link is None:
                port = self.port or find_arduino()      # the number can change after replugging
                if port is None:
                    raise serial.SerialException("no Arduino plugged in")
                self.link = serial.Serial(port, 9600, timeout=0.1, write_timeout=1)
                self.buffer = b""
            self.buffer += self.link.read(self.link.in_waiting or 1)
        except (serial.SerialException, OSError):
            self.close()
            time.sleep(1)
            return []
        *lines, self.buffer = self.buffer.split(b"\n")
        self.buffer = self.buffer[-200:]
        return [l.decode("ascii", "ignore").strip() for l in lines]

    def send(self, line):
        import serial
        if self.link is None:
            return False
        try:
            self.link.write((line + "\n").encode())
            return True
        except (serial.SerialException, OSError):
            self.close()
            return False

    def close(self):
        if self.link is not None:
            try:
                self.link.close()
            except OSError:
                pass
            self.link = None


class Station:
    """Everything the website needs to know, kept up to date from the device."""

    def __init__(self, device, db, demo=False, clock=time.time, publish=None):
        self.home, self.home_demo = device, demo    # the device this station was started for
        self.find_arduino, self.looked_at = find_arduino, 0.0
        self.try_port = try_port
        self.db, self.clock = db, clock
        self.publish = publish or (lambda message: None)
        self.rice = RiceTree()
        self.mode = db.setting("mode", "garden")            # who advises: see advisors.py
        if self.mode not in MODES:
            self.mode = "garden"
        self.stage = int(db.setting("stage", "1"))          # growth stage of the rice
        self.lock = threading.RLock()
        self.running = False
        self.use(device, demo)

    def use(self, device, demo):
        """Start fresh with this device. Nothing known about the last one is carried over."""
        self.device = device
        self.control = Controller(demo, self.db.last_stop(device.source))
        self.opinions = None            # what both advisors think of the last good reading
        self.auto = False               # automatic watering starts switched off
        self.reading = self.advice = None
        self.reading_ok = False
        self.fault = False
        self.face = None
        self.practice = False           # True once the Arduino says it has no pump yet
        self.was_online = False
        self.last_rec = 0.0
        self.misses = 0                 # missed readings in a row
        self.stopping = False           # repeat STOP until the Arduino confirms

    # ----- main loop -----
    def run(self):
        self.running = True
        while self.running:
            self.step()
        self.device.send("CMD,STOP")
        self.device.close()

    def step(self):
        device = self.device
        lines = device.read_lines()
        if self.playing and self.clock() - self.looked_at >= 2:
            self.looked_at = self.clock()
            if self.find_arduino():             # the real one is back, so the game is over
                self.set_play(False)
        with self.lock:
            if device is not self.device:       # switched while we were reading: these lines are old
                return
            for line in lines:
                self.handle(line)
            self.tick()

    def handle(self, line):
        now = self.clock()
        kind, value = parse_line(line)
        if kind == "junk":
            return
        self.control.heard(now)
        if kind == "missed":                    # the DHT22 skips one now and then; two in a row is a fault
            self.misses += 1
            if self.misses < 2:
                return
            kind = "bad"
        if kind == "data":
            self.misses = 0
            self.reading, self.reading_ok, self.fault = value, True, False
            self.think()
            self.control.reading(value["soil"], now)
            self.store(now, value, True)
        elif kind == "bad":
            if not self.fault:                  # one diary line per fault, not one every 2 s
                self.fault = True
                self.event(now, "sensor_error", "The sensor sent a missing or impossible value")
            self.reading_ok, self.advice, self.opinions = False, None, None
            self.control.bad_reading()
            self.store(now, value, False)
        elif kind in ("pump_on", "practice_on"):
            self.practice = kind == "practice_on"
            self.control.pump_started(now)
            self.event(now, kind, "Watering started")
        elif kind in ("pump_off", "practice_off"):
            self.practice = kind == "practice_off"
            if self.control.pump_on_since is not None:      # STOP is answered even when nothing ran
                self.control.pump_stopped(now)
                self.event(now, kind, value)
        elif kind == "face" and value != self.face:     # repeats are ignored
            self.face = value
            self.publish({"type": "face", "face": value})
            return
        self.publish({"type": "status", "status": self.status()})

    def tick(self):
        now = self.clock()
        online = self.control.online(now)
        if online != self.was_online:
            self.was_online = online
            name = "The Arduino" if self.device.source == "real" else "The pretend Arduino"
            self.event(now, "online" if online else "offline", f"{name} {'is connected' if online else 'went quiet'}")
            if not online:
                self.face = None
                if self.control.pump_on_since is not None:
                    # The Arduino stops the pump itself when the link is lost
                    self.control.pump_stopped(now)
                    self.event(now, "practice_off" if self.practice else "pump_off", "link (assumed)")
            self.publish({"type": "status", "status": self.status()})
        why = self.control.must_stop(now)
        if self.control.pump_on_since is None:
            self.stopping = False
        if why or self.stopping:
            self.device.send("CMD,STOP")
        if self.control.request_expired(now):
            self.device.send("CMD,STOP")
            self.event(now, "no_reply", "The Arduino did not confirm the pump")
        if now - self.last_rec >= REC_EVERY_S:
            self.last_rec = now
            self.device.send(f"REC,{self.advice or 0}")
            self.device.send(f"DEMO,{int(self.control.demo)}")
            if self.auto and self.advice:
                self.request_water("automatic")

    # ----- demo mode: a pretend Arduino while the real one is away -----
    @property
    def playing(self):
        return self.device is not self.home

    def set_play(self, on):
        """Returns None, or the reason why not. The real Arduino never hears anything while playing."""
        with self.lock:
            if on == self.playing or self.home.source == "sim":
                return None
            if on and (self.control.online(self.clock()) or self.find_arduino()):
                return "The real Arduino is plugged in. Unplug it to use the pretend plant"
            self.device.close()
            if on:
                self.use(FakeDevice(clock=self.clock, demo=True), demo=True)
            else:
                self.use(self.home, self.home_demo)
            self.publish({"type": "status", "status": self.status()})
            return None

    def connect_arduino(self):
        """Move to the real Arduino on USB, even when started with --fake. Returns None, or why not."""
        with self.lock:
            if self.device.source == "real":
                return None
            port = self.find_arduino()
            if port is None:
                return "No Arduino found. Plug it in with the USB cable and try again"
            try:
                self.try_port(port)
            except Exception:
                return "Another program is using the Arduino. Close the Arduino IDE or the website, then try again"
            self.device.close()
            if self.home.source == "sim":
                self.home, self.home_demo = SerialDevice(port), False
            self.use(self.home, self.home_demo)
            self.publish({"type": "status", "status": self.status()})
            return None

    def set_world(self, **change):
        with self.lock:
            if self.device.source != "sim":
                return False
            self.device.set_world(**change)
            return True

    # ----- actions -----
    def request_water(self, who):
        with self.lock:
            now = self.clock()
            decision = self.control.may_water(now)
            if decision.allowed:
                if self.device.send("CMD,PUMP"):
                    self.control.request_sent(now)
                    self.event(now, "pump_request", who)
                else:
                    decision.allowed, decision.reason = False, "The Arduino is not connected"
            elif who != "automatic":
                self.event(now, "refused", decision.reason)
            return decision

    def stop(self, who):
        with self.lock:
            sent = self.device.send("CMD,STOP")
            now = self.clock()
            self.stopping = self.control.pump_on_since is not None
            self.control.manual_stop(now)
            self.event(now, "manual_stop", who)
            return sent

    def show(self, face):
        """Try a face on the OLED for a moment (None = back to normal). Never moves the pump."""
        with self.lock:
            if not self.control.online(self.clock()) or self.control.pump_on_since is not None:
                return False
            return self.device.send(f"SHOW,{'abcdefghijklm'[FACES.index(face)] if face else '-'}")

    def set_mode(self, mode):
        """garden = fuzzy logic, rice = decision tree. Only the advice changes, never the safety rules."""
        with self.lock:
            if mode == self.mode:
                return
            self.mode = mode
            self.db.save_setting("mode", mode)
            self.event(self.clock(), "mode", mode)
            if self.auto:                       # the new advisor may want far more water, so ask again
                self.set_auto(False)
            self.think()
            self.publish({"type": "status", "status": self.status()})

    def set_stage(self, stage):
        with self.lock:
            self.stage = stage
            self.db.save_setting("stage", str(stage))
            self.think()
            self.publish({"type": "status", "status": self.status()})

    def think(self):
        """Both advisors look at the reading. Only the chosen one is listened to."""
        if not self.reading_ok:
            return
        self.opinions = {"garden": fuzzy(self.reading), "rice": self.rice(self.reading, self.stage)}
        self.advice = self.opinions[self.mode]["water"]

    def set_auto(self, on):
        with self.lock:
            self.auto = on
            self.event(self.clock(), "auto", "on" if on else "off")

    # ----- helpers -----
    def store(self, now, values, valid):
        self.db.add_reading(now, values, valid, self.advice,
                            self.control.pump_on_since is not None and not self.practice, self.device.source)

    def event(self, now, kind, detail):
        self.publish({"type": "event", "event": self.db.add_event(now, kind, detail, self.device.source)})

    def status(self):
        with self.lock:
            now = self.clock()
            decision = self.control.may_water(now)
            started = self.control.pump_on_since
            return {
                "ts": now, "online": self.control.online(now), "source": self.device.source,
                "reading": self.reading, "reading_ok": self.reading_ok,
                "soil_label": soil_label(self.reading["soil"]) if self.reading and self.reading_ok else None,
                "moisture": round(moisture_percent(self.reading["soil"]), 1) if self.reading and self.reading_ok else None,
                "advice": self.advice, "mode": self.mode, "stage": self.stage,
                "opinions": self.opinions,
                "may_water": decision.allowed, "reason": decision.reason,
                "pump_on": started is not None,
                "pump_seconds": round(now - started, 1) if started is not None else 0,
                "cooldown_left": math.ceil(self.control.cooldown_left(now)),
                "auto": self.auto, "demo": self.control.demo, "face": self.face,
                "practice": self.practice, "can_switch_demo": self.home.source == "real",
                "port": getattr(getattr(self.device, "link", None), "port", None) or getattr(self.device, "port", None),
                "broken": bool(getattr(self.device, "broken", False)),
            }
