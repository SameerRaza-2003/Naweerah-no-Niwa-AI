// The real Arduino, plugged into this computer and used straight from the browser (Web Serial, in Chrome and Edge).
// Same rules and messages as python/receiver.py and control.py. Change them together. The Arduino checks
// its own copy of the limits again, so it also stops the pump when this page closes or freezes.
import rice from "./data/rice_tree.json";
import year from "./data/year.json";
import { FACES, type Face } from "./moods";
import { DRY_ABOVE, fuzzy, moisture, REST, riceTree, round, WET_BELOW, type Message } from "./pretend";
import type { LogEvent, Mode, Point, Reading, Status } from "./station";

export type Port = EventTarget & {
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  setSignals(signals: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void>;
};
type Serial = EventTarget & { requestPort(options: { filters: { usbVendorId: number }[] }): Promise<Port> };
const serial = () => (navigator as Navigator & { serial?: Serial }).serial;
export const usbPossible = () => typeof navigator !== "undefined" && Boolean(serial());

const MAKERS = [0x2341, 0x2a03, 0x1a86, 0x0403];       // Arduino, and the USB chips on copies
const MAX_RUN = 10, LINK_TIMEOUT = 10, CONFIRM_TIMEOUT = 3, REC_EVERY = 2;
const KEY = "naweerah-usb";
const NUMBER = /^-?\d+(\.\d+)?$/;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Shows the browser's own list of ports. null = closed without choosing. */
export async function choosePort(): Promise<Port | null> {
  try { return await serial()!.requestPort({ filters: MAKERS.map((usbVendorId) => ({ usbVendorId })) }); }
  catch (e) { if ((e as Error).name === "NotFoundError") return null; throw e; }
}

const possible = (v: Reading) => v.soil >= 0 && v.soil <= 1023 && v.light >= 0 && v.light <= 1023
  && v.temp >= -10 && v.temp <= 60 && v.hum >= 0 && v.hum <= 100;

export class UsbStation {
  private port: Port | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private reading: Reading | null = null;
  private readingOk = false;
  private readingAt = 0;
  private misses = 0;
  private fault = false;
  private faultAt = 0;
  private heardAt = -Infinity;
  private wasOnline = false;
  private pumpSince: number | null = null;
  private askedAt: number | null = null;       // CMD,PUMP sent, waiting for PUMP,1
  private stopping = false;                    // repeat STOP until the Arduino confirms
  private lastStop = -Infinity;
  private lastRec = 0;
  private practice = false;
  private face: string | null = null;
  private mode: Mode = "garden";
  private stage = 1;
  private auto = false;
  private closed = false;
  private points: (Point & { valid: number })[] = [];
  private events: LogEvent[] = [];

  constructor(private tell: (m: Message) => void, private clock = () => Date.now() / 1000) {
    try {                                      // the diary and the rest time survive a reload
      const old = JSON.parse(localStorage.getItem(KEY) ?? "{}");
      if (Array.isArray(old.events)) this.events = old.events;
      if (Number.isFinite(old.lastStop)) this.lastStop = old.lastStop;
      if (old.mode === "rice") this.mode = "rice";
      if (old.stage >= 1 && old.stage <= 6) this.stage = old.stage;
    } catch { /* private window */ }
  }
  private save() {
    const { events, lastStop, mode, stage } = this;
    try { localStorage.setItem(KEY, JSON.stringify({ events, lastStop, mode, stage })); } catch { /* private window */ }
  }

  // ----- the cable -----
  /** Throws when another program is using the port. */
  async open(port: Port) {
    await port.open({ baudRate: 9600 });
    this.port = port;
    this.writer = port.writable!.getWriter();
    // Restart the board, so it begins from a known state with the pump off
    await port.setSignals({ dataTerminalReady: false }).catch(() => {});
    await wait(250);
    await port.setSignals({ dataTerminalReady: true }).catch(() => {});
  }

  start(): () => Promise<void> {
    this.publish();
    void this.listen();
    const id = window.setInterval(() => this.tick(), 250);
    const back = (e: Event) => { if (!this.port && !this.closed) void this.open(e.target as Port).then(() => this.listen()).catch(() => { /* chosen again by hand */ }); };
    const leave = () => { if (this.pumpSince !== null || this.askedAt !== null) void this.send("CMD,STOP"); };
    serial()?.addEventListener("connect", back);
    window.addEventListener("pagehide", leave);
    return async () => {
      this.closed = true;
      window.clearInterval(id);
      serial()?.removeEventListener("connect", back);
      window.removeEventListener("pagehide", leave);
      if (this.pumpSince !== null || this.askedAt !== null) { await this.send("CMD,STOP"); this.lastStop = this.clock(); }
      this.save();
      await this.reader?.cancel().catch(() => {});
    };
  }

  private async listen() {
    const port = this.port, text = new TextDecoder();
    let rest = "", over = false;
    while (port?.readable && !this.closed && !over) {
      const reader = this.reader = port.readable.getReader();
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) { over = true; break; }
          const lines = (rest + text.decode(value, { stream: true })).split("\n");
          rest = lines.pop()!.slice(-200);
          for (const line of lines) this.handle(line.trim());
          this.tick();                         // a hidden tab slows its timers down, but not these messages
        }
      } catch { await wait(50); /* noise on the line can be read past, an unplugged cable cannot */ }
      finally { reader.releaseLock(); }
    }
    this.reader = null;
    try { this.writer?.releaseLock(); } catch { /* already gone */ }
    this.writer = null;
    this.port = null;
    await port?.close().catch(() => {});
    if (!this.closed) { this.heardAt = -Infinity; this.tick(); }
  }

  private async send(line: string): Promise<boolean> {
    if (!this.writer) return false;
    try {
      return await Promise.race([this.writer.write(new TextEncoder().encode(line + "\n")).then(() => true), wait(1000).then(() => false)]);
    } catch { return false; }
  }

  // ----- what the Arduino says -----
  private handle(line: string) {
    const now = this.clock(), [kind, ...rest] = line.split(",");
    if (kind === "DATA" && rest.length === 4 && rest.every((x) => NUMBER.test(x))) {
      const [soil, temp, hum, light] = rest.map(Number), reading = { soil, temp, hum, light };
      this.heardAt = now;
      if (!possible(reading)) this.bad();
      else {
        this.misses = 0;
        this.reading = reading;
        this.readingOk = true;
        this.fault = false;
        this.readingAt = now;
        this.points.push({ ts: now, valid: 1, ...reading });
        if (this.points.length > 900) this.points.shift();
      }
    } else if (kind === "ERR" && rest.length === 1) {
      this.heardAt = now;
      if (rest[0] === "dht" && ++this.misses < 2) return;          // the DHT22 skips one now and then
      this.bad();
    } else if ((kind === "PUMP" || kind === "PRACTICE") && (rest[0] === "0" || rest[0] === "1")) {
      this.heardAt = now;
      this.practice = kind === "PRACTICE";
      if (rest[0] === "1") {
        this.pumpSince ??= now;
        this.askedAt = null;
        this.event(`${kind.toLowerCase()}_on`, "Watering started");
      } else if (this.pumpSince !== null) this.pumpStopped(rest[1] ?? "done");      // STOP is answered even when nothing ran
    } else if (kind === "FACE" && rest.length === 1 && /^[a-z]{2,12}$/.test(rest[0])) {
      this.heardAt = now;
      if (rest[0] !== this.face) { this.face = rest[0]; this.tell({ type: "face", face: rest[0] }); }
      return;
    } else return;
    this.publish();
  }
  private bad() {
    if (!this.fault) this.event("sensor_error", "The sensor sent a missing or impossible value");
    if (!this.fault) this.faultAt = this.clock();
    this.fault = true;
    this.readingOk = false;
  }
  private pumpStopped(reason: string) {
    this.pumpSince = this.askedAt = null;
    this.stopping = false;
    this.lastStop = this.clock();
    this.event(this.practice ? "practice_off" : "pump_off", reason);
  }

  private online() { return this.clock() - this.heardAt <= LINK_TIMEOUT; }

  private tick() {
    const now = this.clock(), online = this.online();
    if (online !== this.wasOnline) {
      this.wasOnline = online;
      this.event(online ? "online" : "offline", `The Arduino ${online ? "is connected" : "went quiet"}`);
      if (!online) {
        this.face = null;
        this.readingOk = this.auto = false;
        this.askedAt = null;
        if (this.pumpSince !== null) this.pumpStopped("link (assumed)");         // it stops the pump itself
      }
      this.publish();
    }
    if (!online) return;                       // nothing is sent before the program on the board has started
    // The board stops by itself, and says why. This is the backup, a moment later.
    const late = this.pumpSince !== null && (now - this.pumpSince >= MAX_RUN + 1 || (this.fault && now - this.faultAt >= 1));
    if (late || this.stopping) void this.send("CMD,STOP");
    if (this.askedAt !== null && now - this.askedAt > CONFIRM_TIMEOUT) {
      this.askedAt = null;
      void this.send("CMD,STOP");
      this.event("no_reply", "The Arduino did not confirm the pump");
      this.publish();
    }
    if (now - this.lastRec >= REC_EVERY) {
      this.lastRec = now;
      const advice = this.opinions()?.[this.mode].water ?? 0;
      void this.send(`REC,${advice}`);
      void this.send("DEMO,1");                // a 30 second rest, for showing the project
      if (this.auto && advice) void this.request("automatic");
    }
  }

  // ----- what the website asks -----
  /** The same addresses as python/api.py. Throws when the service would answer with an error. */
  async answer(path: string): Promise<unknown> {
    const [, what, value] = new URL(path, "http://usb").pathname.split("/");
    switch (what) {
      case "history": return this.points;
      case "events": return this.events;
      case "seasons": return { simulated: year, real: [] };
      case "model": return rice.about;
      case "pump": {
        if (value === "request") return this.request("website");
        const sent = this.send("CMD,STOP");    // before anything else
        this.stopping = this.pumpSince !== null;
        this.askedAt = null;
        this.lastStop = this.clock();
        this.event("manual_stop", "website");
        this.publish();
        return { sent: await sent };
      }
      case "show": {
        if (!this.online() || this.pumpSince !== null) return { shown: false };
        const at = FACES.indexOf(value as Face);
        return { shown: await this.send(`SHOW,${at < 0 ? "-" : "abcdefghijklm"[at]}`) };
      }
      case "mode":
        if (value !== this.mode) {
          this.mode = value as Mode;
          this.event("mode", value);
          if (this.auto) { this.auto = false; this.event("auto", "off"); }
        }
        break;
      case "stage": this.stage = Number(value); this.save(); break;
      case "auto": this.auto = value === "true"; this.event("auto", this.auto ? "on" : "off"); break;
      default: throw new Error("404");
    }
    this.publish();
    return { ok: true };
  }

  private async request(who: string) {
    const no = this.refusal();
    if (no) {
      if (who !== "automatic") this.event("refused", no);
      return { allowed: false, reason: no };
    }
    this.askedAt = this.clock();
    this.event("pump_request", who);
    if (await this.send("CMD,PUMP")) return { allowed: true, reason: "All safety rules passed" };
    this.askedAt = null;
    return { allowed: false, reason: "The Arduino is not connected" };
  }

  private restLeft() { return Math.min(REST, Math.max(0, this.lastStop + REST - this.clock())); }
  private refusal(): string | null {
    if (!this.online()) return "The Arduino is not connected";
    if (!this.reading || !this.readingOk || this.clock() - this.readingAt > LINK_TIMEOUT) return "No valid sensor reading";
    if (this.pumpSince !== null || this.askedAt !== null) return "Already watering";
    if (this.restLeft() > 0) return `Resting for another ${Math.floor(this.restLeft()) + 1} s`;
    return this.reading.soil < WET_BELOW ? "The soil is already wet" : null;
  }
  private opinions() { return this.reading && this.readingOk ? { garden: fuzzy(this.reading), rice: riceTree(this.reading, this.stage) } : null; }

  private event(kind: string, detail: string) {
    const event = { ts: this.clock(), kind, detail, source: "real" };
    this.events = [event, ...this.events].slice(0, 60);
    this.save();
    this.tell({ type: "event", event });
  }

  private publish() {
    const now = this.clock(), r = this.reading, ok = r !== null && this.readingOk, opinions = this.opinions(), no = this.refusal();
    const status: Status = {
      ts: now, online: this.online(), source: "real", reading: r, reading_ok: ok,
      soil_label: ok ? (r.soil > DRY_ABOVE ? "DRY" : r.soil < WET_BELOW ? "WET" : "OK") : null, moisture: ok ? round(moisture(r.soil), 1) : null,
      advice: opinions && opinions[this.mode].water, mode: this.mode, stage: this.stage, opinions,
      may_water: !no, reason: no ?? "All safety rules passed",
      pump_on: this.pumpSince !== null, pump_seconds: this.pumpSince === null ? 0 : now - this.pumpSince, cooldown_left: Math.ceil(this.restLeft()),
      auto: this.auto, demo: true, face: this.face, can_switch_demo: false, broken: false, practice: this.practice,
    };
    this.tell({ type: "status", status });
  }
}
