// The online version of the website has no Arduino and no Python behind it, so this stands in for both.
// Same rules and numbers as python/advisors.py, control.py and fake_device.py. Change them together.
import rice from "./data/rice_tree.json";
import year from "./data/year.json";
import { FACES, type Face } from "./moods";
import type { LogEvent, Mode, Opinion, Point, Reading, Status } from "./station";

export const REST = 30, DRY_ABOVE = 700, WET_BELOW = 500;
const MAX_RUN = 5, AIR = 1009, WATER = 430;
const limit = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));
export const moisture = (soil: number) => limit(((AIR - soil) / (AIR - WATER)) * 100, 0, 100);
export const round = (x: number, digits = 0) => Number(x.toFixed(digits));

// ----- the two advisors -----
const rising = (x: number, low: number, high: number) => limit((x - low) / (high - low), 0, 1);

/** How true each word is for this soil, 0 to 1. */
export const soilFeel = (moist: number) => ({
  dry: 1 - rising(moist, 45, 60), nearly: Math.min(rising(moist, 45, 60), 1 - rising(moist, 60, 72)),
  damp: Math.min(rising(moist, 60, 72), 1 - rising(moist, 75, 88)), wet: rising(moist, 75, 88),
});
export function fuzzy(v: Reading): Opinion {
  const moist = moisture(v.soil);
  const { dry, nearly, damp, wet } = soilFeel(moist);
  const thirstyAir = Math.min(rising(v.temp, 27, 35), 1 - rising(v.hum, 35, 60)), dark = 1 - rising(v.light, 150, 250);
  const rules: [string, number, number][] = [
    ["IF the soil is dry THEN water", dry, 95],
    ["IF the soil is nearly dry AND the air is hot and dry THEN water early", Math.min(nearly, thirstyAir), 75],
    ["IF the soil is nearly dry AND the air is mild THEN wait", Math.min(nearly, 1 - thirstyAir), 25],
    ["IF the soil is nearly dry AND it is dark THEN wait for the morning", Math.min(nearly, dark), 10],
    ["IF the soil is damp THEN wait", damp, 10],
    ["IF the soil is wet THEN do not water", wet, 0],
  ];
  const score = rules.reduce((s, [, t, vote]) => s + t * vote, 0) / rules.reduce((s, [, t]) => s + t, 0);
  const why = rules.filter(([, t]) => t > 0.005).map(([text, t, vote]) => ({ text, strength: round(t, 2), vote }));
  return { water: score >= 50 ? 1 : 0, score: Math.round(score), why: why.sort((a, b) => b.strength - a.strength) };
}

type Leaf = { water: number; share: number; rows: number };
type Question = { feature: string; cut: number; yes: Branch; no: Branch };
type Branch = Leaf | Question;
export function riceTree(v: Reading, stage: number): Opinion {
  const soil = moisture(v.soil), why: Opinion["why"] = [];
  let node = rice.tree as Branch;
  while ("feature" in node) {
    const byStage = node.feature === "stage", yes: boolean = (byStage ? stage : soil) <= node.cut;
    why.push({
      text: byStage ? `Is the rice at growth stage ${Math.floor(node.cut)} or earlier?` : `Is the soil moisture ${node.cut.toFixed(1)}% or less?`,
      answer: yes ? "yes" : "no", seen: byStage ? `stage ${stage}` : `${soil.toFixed(1)}%`,
    });
    node = yes ? node.yes : node.no;
  }
  return { water: node.water ? 1 : 0, score: Math.round(node.share * 100), rows: node.rows, why };
}

// ----- the pretend plant and its safety rules -----
export type Message = { type: "status"; status: Status } | { type: "face"; face: string } | { type: "event"; event: LogEvent };

export class PretendStation {
  private soil = 640;
  private held: Partial<Reading> = {};
  private broken = false;
  private reading: Reading | null = null;
  private pumpSince: number | null = null;
  private lastStop = -Infinity;
  private poutUntil = 0;
  private shown: Face | null = null;
  private shownAt = 0;
  private face: string | null = null;
  private mode: Mode = "garden";
  private stage = 1;
  private auto = false;
  private lastStep: number;
  private lastData = 0;
  private points: (Point & { valid: number })[] = [];
  private events: LogEvent[] = [];

  constructor(private tell: (m: Message) => void, private clock = () => Date.now() / 1000) { this.lastStep = this.clock(); }

  start(): () => void {
    this.event("online", "The pretend Arduino is connected");
    this.step();
    const id = window.setInterval(() => this.step(), 100);
    return () => window.clearInterval(id);
  }

  step() {
    const now = this.clock(), passed = now - this.lastStep;
    this.lastStep = now;
    if (this.pumpSince !== null) {
      this.soil = Math.max(WATER, this.soil - 25 * Math.min(passed, MAX_RUN));     // a sleeping browser tab may skip time
      if (now - this.pumpSince >= MAX_RUN) this.stop("limit");
      else if (this.broken) this.stop("error");
    } else this.soil = Math.min(AIR, this.soil + 0.5 * Math.min(passed, 60));
    if (now - this.lastData >= 2) {
      this.lastData = now;
      if (this.broken) {
        if (this.reading) this.event("sensor_error", "The sensor sent a missing or impossible value");
        this.reading = null;
      } else {
        this.reading = {
          soil: Math.floor(this.soil), temp: round(24 + 1.5 * Math.sin(now / 90), 1), hum: round(52 + 4 * Math.sin(now / 130), 1),
          light: Math.floor(430 + 60 * Math.sin(now / 70)), ...this.held,
        };
        this.points.push({ ts: now, valid: 1, ...this.reading });
        if (this.points.length > 900) this.points.shift();
        if (this.auto && this.opinions()![this.mode].water) this.request("automatic");
      }
      this.publish();
    }
    const face = this.mood(now);
    if (face !== this.face) { this.face = face; this.tell({ type: "face", face }); }
  }

  /** The same addresses as python/api.py. Throws when the service would answer with an error. */
  answer(path: string): unknown {
    const { pathname, searchParams } = new URL(path, "http://pretend");
    const [, what, value] = pathname.split("/");
    const now = this.clock();
    switch (what) {
      case "history": return this.points;
      case "events": return this.events;
      case "seasons": return { simulated: year, real: [] };
      case "model": return rice.about;
      case "pump": {
        if (value === "request") return this.request("website");
        this.poutUntil = now + 4;
        this.shown = null;
        this.event("manual_stop", "website");
        if (this.pumpSince !== null) this.stop("stop"); else this.lastStop = now;
        break;
      }
      case "show":
        if (this.pumpSince !== null) return { shown: false };
        this.shown = FACES.find((f) => f === value) ?? null;
        this.shownAt = now;
        return { shown: true };
      case "mode":
        if (value !== this.mode) {
          this.mode = value as Mode;
          this.event("mode", value);
          if (this.auto) { this.auto = false; this.event("auto", "off"); }
        }
        break;
      case "stage": this.stage = Number(value); break;
      case "auto": this.auto = value === "true"; this.event("auto", this.auto ? "on" : "off"); break;
      case "world":
        for (const key of ["temp", "hum", "light"] as const) if (searchParams.has(key)) this.held[key] = Number(searchParams.get(key));
        if (searchParams.has("soil")) this.soil = Number(searchParams.get("soil"));
        if (searchParams.has("broken")) this.broken = searchParams.get("broken") === "true";
        this.lastData = 0;
        this.step();
        break;
      default: throw new Error("404");
    }
    this.publish();
    return { ok: true, sent: true };
  }

  private request(who: string) {
    const no = this.refusal();
    if (no) {
      if (who !== "automatic") this.event("refused", no);
      return { allowed: false, reason: no };
    }
    this.event("pump_request", who);
    this.pumpSince = this.clock();
    this.shown = null;
    this.event("pump_on", "Watering started");
    this.step();
    this.publish();
    return { allowed: true, reason: "All safety rules passed" };
  }

  private stop(reason: string) {
    this.pumpSince = null;
    this.lastStop = this.clock();
    this.event("pump_off", reason);
    this.publish();
  }

  private restLeft() { return Math.max(0, this.lastStop + REST - this.clock()); }
  private refusal(): string | null {
    if (!this.reading || this.broken) return "No valid sensor reading";
    if (this.pumpSince !== null) return "Already watering";
    if (this.restLeft() > 0) return `Resting for another ${Math.floor(this.restLeft()) + 1} s`;
    return this.reading.soil < WET_BELOW ? "The soil is already wet" : null;
  }

  private opinions() { return this.reading && { garden: fuzzy(this.reading), rice: riceTree(this.reading, this.stage) }; }

  private mood(now: number): string {
    const r = this.reading;
    if (this.shown && now - this.shownAt < 30) return this.shown;
    if (this.broken) return "error";
    if (now < this.poutUntil) return "stop";
    if (this.pumpSince !== null) return "watering";
    if (this.soil > DRY_ABOVE) return "dry";
    if (this.soil < WET_BELOW) return "wet";
    if (this.restLeft() > 0) return "cooldown";
    if (r && r.temp > 38) return "hot";
    if (r && r.temp < 12) return "cold";
    return r && r.light < 150 ? "dark" : "happy";
  }

  private event(kind: string, detail: string) {
    const event = { ts: this.clock(), kind, detail, source: "sim" };
    this.events = [event, ...this.events].slice(0, 60);
    this.tell({ type: "event", event });
  }

  private publish() {
    const now = this.clock(), r = this.reading, opinions = this.opinions(), no = this.refusal();
    this.tell({ type: "status", status: {
      ts: now, online: true, source: "sim", reading: r ?? this.points.at(-1) ?? null, reading_ok: r !== null,
      soil_label: r && (r.soil > DRY_ABOVE ? "DRY" : r.soil < WET_BELOW ? "WET" : "OK"), moisture: r && round(moisture(r.soil), 1),
      advice: opinions && opinions[this.mode].water, mode: this.mode, stage: this.stage, opinions,
      may_water: !no, reason: no ?? "All safety rules passed",
      pump_on: this.pumpSince !== null, pump_seconds: this.pumpSince === null ? 0 : now - this.pumpSince, cooldown_left: Math.ceil(this.restLeft()),
      auto: this.auto, demo: true, face: this.face, can_switch_demo: false, broken: this.broken, practice: false,
    } });
  }
}
