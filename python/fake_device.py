"""A pretend Arduino, for building and testing without the board.

It follows the same serial messages and enforces the same limits as the real one.
Everything it produces is stored with source = 'sim'.
"""
import math
import time

from control import COOLDOWN_S, DEMO_COOLDOWN_S, DEMO_RUN_S, DRY_ABOVE, LINK_TIMEOUT_S, MAX_RUN_S, WET_BELOW


SHOW_LIMIT_S = 30
FACES = ("boot", "happy", "dry", "wet", "watering", "cooldown", "hot", "cold", "dark", "error", "offline", "stop", "wink")


class FakeDevice:
    source = "sim"

    def __init__(self, clock=time.time, demo=True, soil=640.0, nap=0.05):
        self.clock, self.nap = clock, nap
        self.cooldown = DEMO_COOLDOWN_S if demo else COOLDOWN_S
        self.longest = DEMO_RUN_S if demo else MAX_RUN_S
        self.soil, self.temp, self.hum, self.light = soil, 24.0, 52.0, 420
        self.held = {}                  # weather chosen on the website, instead of the slow changes below
        self.broken = False             # True = DHT22 fault
        self.unplugged = False          # True = silent and deaf
        self.pump_since = None
        self.last_stop = None
        self.pouting_until = 0          # shows the STOP face for a moment
        self.last_heard = clock()
        self.last_data = self.last_step = clock()
        self.face, self.face_sent = None, 0
        self.shown, self.shown_at = None, 0     # a face being tried out
        self.out = []

    def send(self, line):
        if self.unplugged:
            return False
        now = self.last_heard = self.clock()
        if line == "CMD,STOP":
            self.pouting_until, self.shown = now + 4, None
            if self.pump_since is None:
                self.out.append("PUMP,0,stop")
            self._stop("stop", now)
        elif line.startswith("DEMO,"):
            self.cooldown = DEMO_COOLDOWN_S if line[5:] == "1" else COOLDOWN_S
        elif line.startswith("SHOW,") and self.pump_since is None:
            at = "abcdefghijklm".find(line[5:])
            self.shown, self.shown_at = (FACES[at] if at >= 0 else None), now
        elif line == "CMD,PUMP":
            resting = self.last_stop is not None and now - self.last_stop < self.cooldown
            if self.pump_since is None and not resting and not self.broken:
                self.pump_since, self.shown = now, None
                self.out.append("PUMP,1")
        return True

    def set_world(self, soil=None, temp=None, hum=None, light=None, broken=None):
        """Demo sliders. Soil starts from the chosen value and then dries or gets watered as usual."""
        if soil is not None:
            self.soil = float(soil)
        self.held.update({k: v for k, v in (("temp", temp), ("hum", hum), ("light", light)) if v is not None})
        if broken is not None:
            self.broken = broken
        self.last_data = 0                                      # show it at once

    def read_lines(self):
        if self.nap:
            time.sleep(self.nap)
        now = self.clock()
        passed, self.last_step = now - self.last_step, now
        if self.pump_since is not None:
            self.soil = max(430, self.soil - 25 * passed)
            if now - self.pump_since >= self.longest:
                self._stop("limit", now)
            elif self.broken:
                self._stop("error", now)
            elif now - self.last_heard >= LINK_TIMEOUT_S:
                self._stop("link", now)
        else:
            self.soil = min(1009, self.soil + 0.5 * passed)     # dries quickly, for demos
        if now - self.last_data >= 2:
            self.last_data = now
            self.temp, self.hum = 24 + 1.5 * math.sin(now / 90), 52 + 4 * math.sin(now / 130)
            self.light = int(430 + 60 * math.sin(now / 70))
            for name, value in list(self.held.items()):
                setattr(self, name, value)
            self.out.append("ERR,dht" if self.broken else
                            f"DATA,{int(self.soil)},{self.temp:.1f},{self.hum:.1f},{self.light}")
        face = self._face(now)
        if face != self.face or now - self.face_sent >= 10:
            self.face, self.face_sent = face, now
            self.out.append(f"FACE,{face}")
        lines, self.out = self.out, []
        return [] if self.unplugged else lines

    def close(self):
        pass

    def _stop(self, reason, now):
        if self.pump_since is not None:
            self.pump_since = None
            self.out.append(f"PUMP,0,{reason}")
        self.last_stop = now

    def _face(self, now):
        if self.shown and now - self.shown_at < SHOW_LIMIT_S:
            return self.shown
        if self.broken:
            return "error"
        if now < self.pouting_until:
            return "stop"
        if self.pump_since is not None:
            return "watering"
        if now - self.last_heard >= LINK_TIMEOUT_S:
            return "offline"
        if self.soil > DRY_ABOVE:
            return "dry"
        if self.soil < WET_BELOW:
            return "wet"
        if self.last_stop is not None and now - self.last_stop < self.cooldown:
            return "cooldown"
        if self.temp > 38:
            return "hot"
        if self.temp < 12:
            return "cold"
        return "dark" if self.light < 150 else "happy"
