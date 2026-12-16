"""SQLite storage: sensor readings and pump events."""
import sqlite3
from pathlib import Path

DEFAULT_PATH = Path(__file__).resolve().parent.parent / "data" / "readings.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS readings (
    id INTEGER PRIMARY KEY,
    ts REAL NOT NULL,                 -- seconds since 1970, UTC
    soil INTEGER, temp REAL, hum REAL, light INTEGER,
    valid INTEGER NOT NULL,           -- 0 = kept for history, never acted on
    ai_recommendation INTEGER,
    pump_state INTEGER NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('real', 'sim'))
);
CREATE INDEX IF NOT EXISTS readings_ts ON readings (source, ts);
CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY,
    ts REAL NOT NULL,
    kind TEXT NOT NULL,
    detail TEXT NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('real', 'sim'))
);
CREATE INDEX IF NOT EXISTS events_ts ON events (source, ts);
"""


class Database:
    """One connection. The caller makes sure only one thread uses it at a time."""

    def __init__(self, path=DEFAULT_PATH):
        if str(path) != ":memory:":
            Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.con = sqlite3.connect(path, check_same_thread=False)
        self.con.row_factory = sqlite3.Row
        self.con.executescript(SCHEMA)

    def add_reading(self, ts, reading, valid, advice, pump_on, source):
        values = reading or {}
        with self.con:
            self.con.execute(
                "INSERT INTO readings (ts, soil, temp, hum, light, valid,"
                " ai_recommendation, pump_state, source) VALUES (?,?,?,?,?,?,?,?,?)",
                (ts, values.get("soil"), values.get("temp"), values.get("hum"),
                 values.get("light"), int(valid), advice, int(pump_on), source))

    def add_event(self, ts, kind, detail, source):
        with self.con:
            self.con.execute("INSERT INTO events (ts, kind, detail, source) VALUES (?,?,?,?)",
                             (ts, kind, detail, source))
        return {"ts": ts, "kind": kind, "detail": detail, "source": source}

    def history(self, since, source, limit):
        rows = self.con.execute(
            "SELECT * FROM (SELECT * FROM readings WHERE source = ? AND ts >= ?"
            " ORDER BY ts DESC LIMIT ?) ORDER BY ts", (source, since, limit))
        return [dict(r) for r in rows]

    def events(self, source, limit):
        rows = self.con.execute(
            "SELECT ts, kind, detail, source FROM events WHERE source = ?"
            " ORDER BY ts DESC, id DESC LIMIT ?", (source, limit))
        return [dict(r) for r in rows]

    def last_stop(self, source):
        """So restarting the program cannot be used to skip the cooldown."""
        return self.con.execute(
            "SELECT MAX(ts) FROM events WHERE source = ? AND kind IN ('pump_off', 'manual_stop')",
            (source,)).fetchone()[0]

    def close(self):
        self.con.close()
