"""Local service between the Arduino and the website.

    python api.py                 the real Arduino. Demo mode until it is plugged in
    python api.py --real          the same, but starts with demo mode off
    python api.py --fake          always the pretend one
"""
import argparse
import asyncio
import datetime as dt
import threading
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware

from advisors import MODES, STAGES
from db import DEFAULT_PATH, Database
from fake_device import FakeDevice
from receiver import FACES, SerialDevice, Station, find_arduino
from simulate_year import simulate

# Only our own website may control the pump, not any page open in the browser
WEBSITE = ["http://localhost:3000", "http://127.0.0.1:3000"]


def create_app(device, db_path=DEFAULT_PATH, demo=False, play=False):
    listeners: set[asyncio.Queue] = set()

    @asynccontextmanager
    async def lifespan(app):
        loop = asyncio.get_running_loop()

        def deliver(message):
            for queue in listeners:
                if queue.full():
                    queue.get_nowait()          # a slow page loses old news, not new
                queue.put_nowait(message)

        db = Database(db_path)
        station = app.state.station = Station(
            device, db, demo=demo, publish=lambda m: loop.call_soon_threadsafe(deliver, m))
        if play:
            station.set_play(True)
        worker = threading.Thread(target=station.run, daemon=True)
        worker.start()
        yield
        station.running = False
        await asyncio.to_thread(worker.join, 5)
        db.close()

    app = FastAPI(title="Naweerah station", lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=WEBSITE, allow_methods=["GET", "POST"])
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"])

    @app.middleware("http")
    async def own_website_only(request: Request, call_next):
        origin = request.headers.get("origin")
        if request.method == "POST" and origin is not None and origin not in WEBSITE:
            return JSONResponse({"detail": "Unknown website"}, status_code=403)
        return await call_next(request)

    def station() -> Station:
        return app.state.station

    @app.get("/status")
    def status():
        return station().status()

    @app.get("/history")
    def history(hours: float = Query(24, gt=0, le=24 * 400), limit: int = Query(2000, ge=1, le=20000)):
        s = station()
        with s.lock:
            return s.db.history(time.time() - hours * 3600, s.device.source, limit)

    @app.get("/events")
    def events(limit: int = Query(50, ge=1, le=1000)):
        s = station()
        with s.lock:
            return s.db.events(s.device.source, limit)

    @app.get("/seasons")
    def seasons():
        """A simulated year, with any real days kept separate so they are never mixed."""
        s = station()
        with s.lock:
            real = s.db.real_days()
        return {"simulated": simulate(dt.date.today()), "real": real}

    @app.post("/pump/request")
    def pump_request():
        decision = station().request_water("website")
        return {"allowed": decision.allowed, "reason": decision.reason}

    @app.post("/pump/stop")
    def pump_stop():
        return {"sent": station().stop("website")}

    @app.post("/show/{face}")
    def show(face: str):
        """Try a face on the OLED ("none" = back to normal)."""
        if face != "none" and face not in FACES:
            return JSONResponse({"detail": "Unknown face"}, status_code=404)
        return {"shown": station().show(None if face == "none" else face)}

    @app.get("/model")
    def model():
        """Where the rice tree came from and how well it did on data it had not seen."""
        return station().rice.about

    @app.post("/mode/{mode}")
    def mode(mode: str):
        if mode not in MODES:
            return JSONResponse({"detail": "Unknown mode"}, status_code=404)
        station().set_mode(mode)
        return {"mode": mode}

    @app.post("/stage/{stage}")
    def stage(stage: int):
        if stage not in STAGES:
            return JSONResponse({"detail": "Unknown growth stage"}, status_code=404)
        station().set_stage(stage)
        return {"stage": stage}

    @app.post("/play/{state}")
    def play_mode(state: bool):
        """Demo mode: a pretend Arduino, only while the real one is not there."""
        problem = station().set_play(state)
        return {"ok": problem is None, "reason": problem}

    @app.post("/connect")
    def connect():
        """Move to the real Arduino on USB."""
        problem = station().connect_arduino()
        return {"ok": problem is None, "reason": problem}

    @app.post("/world")
    def world(soil: int | None = Query(None, ge=0, le=1023), temp: float | None = Query(None, ge=-10, le=60),
              hum: float | None = Query(None, ge=0, le=100), light: int | None = Query(None, ge=0, le=1023),
              broken: bool | None = None):
        """The demo sliders. Refused when the readings are real."""
        if not station().set_world(soil=soil, temp=temp, hum=hum, light=light, broken=broken):
            return JSONResponse({"detail": "Only in demo mode"}, status_code=409)
        return {"ok": True}

    @app.post("/auto/{state}")
    def auto(state: bool):
        station().set_auto(state)
        return {"auto": state}

    @app.websocket("/live")
    async def live(socket: WebSocket):
        origin = socket.headers.get("origin")
        if origin is not None and origin not in WEBSITE:
            await socket.close(code=1008)
            return
        await socket.accept()
        queue: asyncio.Queue = asyncio.Queue(maxsize=100)
        listeners.add(queue)

        async def forward():
            await socket.send_json({"type": "status", "status": station().status()})
            while True:
                await socket.send_json(await queue.get())

        sender = asyncio.create_task(forward())
        try:
            while True:
                await socket.receive_text()     # only used to notice when the page closes
        except WebSocketDisconnect:
            pass
        finally:
            sender.cancel()
            listeners.discard(queue)

    return app


if __name__ == "__main__":
    import uvicorn

    args = argparse.ArgumentParser(description="Naweerah station")
    args.add_argument("--fake", action="store_true", help="only a pretend Arduino, never the real one")
    args.add_argument("--real", action="store_true", help="start with demo mode off")
    args.add_argument("--port", help="for example COM3 (normally found by itself)")
    args.add_argument("--demo", action="store_true", help="short cooldown, for showing the project")
    opts = args.parse_args()
    found = opts.port or find_arduino()
    play = not (opts.fake or opts.real or found)
    chosen = FakeDevice(demo=True) if opts.fake else SerialDevice(opts.port)
    print("Demo mode. Readings are NOT real." if opts.fake or play else f"Using the real Arduino ({found or 'waiting for it'}).", flush=True)
    uvicorn.run(create_app(chosen, demo=opts.demo or opts.fake, play=play), host="127.0.0.1", port=8000)
