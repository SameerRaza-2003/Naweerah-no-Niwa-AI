"""The control layer: the supervisor with the final say on the pump.

Plain rules, no AI. The Arduino enforces its own copy of these limits too.
Every method takes `now` (seconds), so the rules can be tested without waiting.
"""
from dataclasses import dataclass

# Starting values from docs/PLAN.md, to be agreed by the team
MAX_RUN_S = 10
DEMO_RUN_S = 5                # only the pretend Arduino, so a demo is quick
COOLDOWN_S = 600
DEMO_COOLDOWN_S = 30
LINK_TIMEOUT_S = 10
CONFIRM_TIMEOUT_S = 3

# Provisional: real soil has not been measured yet (air 1009, water about 430)
DRY_ABOVE = 700
WET_BELOW = 500


AIR, WATER = 1009, 430


def moisture_percent(soil: float) -> float:
    """0 % = probe in dry air, 100 % = probe in water. Not a true soil percentage yet."""
    return max(0.0, min(100.0, (AIR - soil) / (AIR - WATER) * 100))


def soil_label(soil: int) -> str:
    if soil > DRY_ABOVE:
        return "DRY"
    return "WET" if soil < WET_BELOW else "OK"


@dataclass
class Decision:
    allowed: bool
    reason: str


class Controller:
    def __init__(self, demo: bool = False, last_stop: float | None = None):
        self.demo = demo
        self.last_stop = last_stop      # when the last watering or manual stop ended
        self.last_line = None           # when the Arduino last said anything
        self.last_soil = None           # None means the latest reading is not usable
        self.last_reading = None
        self.pump_on_since = None
        self.requested_at = None        # CMD,PUMP sent, waiting for PUMP,1

    @property
    def cooldown_s(self) -> int:
        return DEMO_COOLDOWN_S if self.demo else COOLDOWN_S

    # ----- what the Arduino tells us -----
    def heard(self, now: float) -> None:
        self.last_line = now

    def reading(self, soil: int, now: float) -> None:
        self.last_soil, self.last_reading = soil, now

    def bad_reading(self) -> None:
        self.last_soil = None

    def pump_started(self, now: float) -> None:
        if self.pump_on_since is None:
            self.pump_on_since = now
        self.requested_at = None

    def pump_stopped(self, now: float) -> None:
        self.pump_on_since = self.requested_at = None
        self.last_stop = now

    # ----- decisions -----
    def online(self, now: float) -> bool:
        return self.last_line is not None and now - self.last_line <= LINK_TIMEOUT_S

    def cooldown_left(self, now: float) -> float:
        if self.last_stop is None:
            return 0
        return min(self.cooldown_s, max(0, self.last_stop + self.cooldown_s - now))

    def may_water(self, now: float) -> Decision:
        if not self.online(now):
            return Decision(False, "The Arduino is not connected")
        if self.last_soil is None or now - self.last_reading > LINK_TIMEOUT_S:
            return Decision(False, "No valid sensor reading")
        if self.pump_on_since is not None or self.requested_at is not None:
            return Decision(False, "Already watering")
        left = self.cooldown_left(now)
        if left > 0:
            return Decision(False, f"Resting for another {int(left) + 1} s")
        if soil_label(self.last_soil) == "WET":
            return Decision(False, "The soil is already wet")
        return Decision(True, "All safety rules passed")

    def request_sent(self, now: float) -> None:
        self.requested_at = now

    def manual_stop(self, now: float) -> None:
        self.requested_at = None
        self.last_stop = now

    def must_stop(self, now: float) -> str | None:
        """Backup check while the pump runs. Returns why it must stop, or None."""
        if self.pump_on_since is None:
            return None
        if now - self.pump_on_since >= MAX_RUN_S + 1:     # the Arduino should have stopped by now
            return "Maximum run time reached"
        if self.last_soil is None:
            return "Bad sensor reading"
        return None

    def request_expired(self, now: float) -> bool:
        """True once if the Arduino never confirmed that the pump started."""
        if self.requested_at is not None and now - self.requested_at > CONFIRM_TIMEOUT_S:
            self.requested_at = None
            return True
        return False
