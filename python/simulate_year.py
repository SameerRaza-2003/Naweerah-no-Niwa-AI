"""Makes one believable year of daily statistics for Islamabad.

This is SIMULATED. It exists so the yearly charts have something to show before a
real year has passed. It is always stored with source = 'sim' and must never be
used to train or score the model. Monthly averages are rough typical values.
"""
import datetime as dt
import math
import random

#        Jan  Feb   Mar Apr May Jun Jul   Aug   Sep   Oct Nov Dec
TEMP = [10, 12.5, 17, 23, 28, 31, 29.5, 28.5, 26.5, 22, 16, 11]
HUM = [67, 64, 60, 52, 40, 43, 68, 73, 65, 56, 60, 66]
LIGHT = [430, 480, 560, 640, 700, 710, 560, 560, 620, 590, 500, 430]
RAIN_CHANCE = [.12, .17, .18, .14, .10, .15, .42, .42, .18, .08, .06, .09]

ML_PER_WATERING = 200       # a guess until the real pump is measured


def season_of(month: int) -> str:
    if month in (12, 1, 2):
        return "winter"
    if month in (3, 4):
        return "spring"
    if month in (5, 6):
        return "summer"
    return "monsoon" if month in (7, 8, 9) else "autumn"


def _monthly(table, day: dt.date) -> float:
    """Glide smoothly between the middles of neighbouring months."""
    position = day.month - 1 + (day.day - 15) / 30.4
    low = math.floor(position)
    part = position - low
    return table[low % 12] * (1 - part) + table[(low + 1) % 12] * part


def simulate(end: dt.date, days: int = 365):
    """Daily rows for the `days` days before `end`. The same dates give the same rows."""
    rng = random.Random(f"naweerah-{end.isoformat()}")
    moisture, drift, rows = 62.0, 0.0, []
    for n in range(days, 0, -1):
        day = end - dt.timedelta(days=n)
        drift = drift * 0.7 + rng.gauss(0, 1.3)         # warm and cool spells
        rain = rng.random() < _monthly(RAIN_CHANCE, day)
        temp = _monthly(TEMP, day) + drift - (2.5 if rain else 0)
        hum = min(96, max(18, _monthly(HUM, day) + rng.gauss(0, 5) + (14 if rain else 0)))
        light = _monthly(LIGHT, day) * (0.6 if rain else 1) + rng.gauss(0, 25)
        # Hot, dry, bright days pull more water out of the pot
        moisture -= max(2, 0.75 * temp * (1.25 - hum / 130)) + rng.uniform(0, 3)
        if rain:
            moisture += 6                               # damp air slows drying
        waterings = 0
        while moisture < 42:
            moisture += 24
            waterings += 1
        moisture = min(95, moisture)
        rows.append({
            "day": day.isoformat(), "season": season_of(day.month),
            "moisture": round(moisture, 1), "temp": round(temp, 1), "hum": round(hum, 1),
            "light": round(light), "waterings": waterings, "water_ml": waterings * ML_PER_WATERING,
        })
    return rows
