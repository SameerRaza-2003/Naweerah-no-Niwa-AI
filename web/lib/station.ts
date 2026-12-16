// Live link to the Python service, shared by the 3D world and the panels.
import { useSyncExternalStore } from "react";
import { isFace, type Face } from "./moods";
import { PretendStation } from "./pretend";
import { choosePort, UsbStation } from "./usb";
import { playFace, playRefusal, playTap, playThanks, setNight, setPouring } from "./sounds";

const API = "http://127.0.0.1:8000";
/** Opened from the internet there is no plant station. The browser is one itself: a pretend plant, or an Arduino on this computer's USB. */
export const ONLINE_DEMO = typeof window !== "undefined" && !["localhost", "127.0.0.1"].includes(window.location.hostname);
let local: PretendStation | UsbStation | null = null;
let endLocal: () => void | Promise<void> = () => {};

async function ask<T>(path: string, method: "GET" | "POST"): Promise<T> {
  if (local) return local.answer(path) as T;
  const r = await fetch(API + path, { method });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}
export const get = <T>(path: string) => ask<T>(path, "GET");
const post = (path: string) => ask<any>(path, "POST");

export type Reading = { soil: number; temp: number; hum: number; light: number };
/** What the demo sliders can change. */
export type World = Partial<Reading> & { broken?: boolean };
/** garden = fuzzy logic rules, rice = a decision tree that learned from rice data. The scene follows. */
export type Mode = "garden" | "rice";
export type Reason = { text: string; strength?: number; vote?: number; answer?: "yes" | "no"; seen?: string };
export type Opinion = { water: 0 | 1; score: number; why: Reason[]; rows?: number };
export type Status = {
  ts: number; online: boolean; source: "real" | "sim"; reading: Reading | null; reading_ok: boolean;
  soil_label: "DRY" | "OK" | "WET" | null; moisture: number | null; advice: 0 | 1 | null;
  mode: Mode; stage: number;       // who advises, and the growth stage of the rice
  opinions: { garden: Opinion; rice: Opinion } | null;
  may_water: boolean; reason: string; pump_on: boolean; pump_seconds: number; cooldown_left: number;
  auto: boolean; demo: boolean; face: string | null;
  can_switch_demo: boolean;        // false when the station only has a pretend Arduino
  broken: boolean;                 // demo mode: the pretend sensor is broken
  practice: boolean;               // true = the Arduino has no pump wired yet
};
export type LogEvent = { ts: number; kind: string; detail: string; source: string };
export type Point = { ts: number } & Reading;
export type Day = { day: string; season: Season; moisture: number; temp: number; hum: number; light: number; waterings: number; water_ml: number };
export type Season = "winter" | "spring" | "summer" | "monsoon" | "autumn";

export type State = {
  connected: boolean;              // is the Python service reachable?
  status: Status | null;
  receivedAt: number;              // this computer's clock, for smooth counters
  face: Face;                      // what the OLED is showing
  preview: Face | null;            // a mood being tried out, here and on the OLED
  mode: Mode;
  stage: number;
  points: Point[];
  events: LogEvent[];
  season: Season | null;           // season being looked at in the Year tab
  patted: number;
  notice: string | null;
  entered: boolean;                // past the welcome card
  thanking: boolean;               // the plant is saying thank you
};

let state: State = {
  connected: false, status: null, receivedAt: 0, face: "boot", preview: null,
  mode: "garden", stage: 1, points: [], events: [], season: null, patted: 0, notice: null, entered: false, thanking: false,
};
const listeners = new Set<() => void>();

export const getState = () => state;
export function setState(change: Partial<State>) {
  state = { ...state, ...change };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export function useStation<T>(pick: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => pick(state), () => pick(state));
}

export const pumping = (s: State) => !s.preview && s.connected && Boolean(s.status?.online && s.status.pump_on);
export const currentFace = (s: State): Face => s.preview ?? s.face;
/** Demo waterings are short. The real Arduino stops its pump after 10 s. Same as python/control.py. */
export const maxRun = (s: Status | null) => (s?.source === "sim" ? 5 : 10);
export const live = (s: State) => s.connected && Boolean(s.status?.online);

/** Demo mode on or off. True when it worked. */
export async function setPlay(on: boolean): Promise<boolean> {
  setPreview(null);
  if (ONLINE_DEMO) { if (on) follow((tell) => new PretendStation(tell)); return on; }
  try {
    const r = await post(`/play/${on}`);
    if (!r.ok) say(`${r.reason}.`);
    return r.ok;
  } catch { say("I cannot reach the plant station."); return false; }
}
export async function setWorld(world: World) {
  const query = new URLSearchParams(Object.entries(world).map(([k, v]) => [k, String(v)]));
  try { await post(`/world?${query}`); } catch { say("The sliders only work in demo mode."); }
}

let choseAt = -1e9;                 // a message already on its way must not undo a fresh choice
let previewTimer = 0, previewAt = 0;

let thanksTimer = 0, wasPouring = false;
/** Once per watering, after Naweerah's own line. Nothing is said if the water stops before that. */
function thankHer(pouring: boolean) {
  if (pouring === wasPouring) return;
  wasPouring = pouring;
  if (state.thanking) return;                      // let it finish the sentence
  window.clearTimeout(thanksTimer);
  if (!pouring) return;
  thanksTimer = window.setTimeout(() => {
    setState({ thanking: true });
    playThanks();
    thanksTimer = window.setTimeout(() => setState({ thanking: false }), 2600);
  }, 1500);
}

function syncLoops() {
  setPouring(pumping(state));
  thankHer(pumping(state));
  setNight(currentFace(state) === "dark");
}

/** Follows the OLED. The OLED is always right, so a preview ends when the screen moves on. */
function changeFace(face: Face, withSound: boolean) {
  const old = state.face;
  const tookOver = state.preview !== null && face !== state.preview && performance.now() - previewAt > 1500;
  if (tookOver) { window.clearTimeout(previewTimer); setState({ preview: null }); }
  if (face === old && !tookOver) return;
  setState({ face });
  // After a little wink she is simply happy again, which needs no new line
  if (withSound && !state.preview && !(old === "wink" && face === "happy")) playFace(face);
  syncLoops();
}

async function loadPast() {
  try {
    const [points, events] = await Promise.all([
      get<(Point & { valid: number })[]>("/history?hours=1&limit=900"),
      get<LogEvent[]>("/events?limit=60"),
    ]);
    setState({ points: points.filter((p) => p.valid), events });
  } catch { /* the socket will report a lost service */ }
}

function takeStatus(status: Status, first: boolean) {
  const was = state.status;
  if (was && was.source !== status.source) {       // real and pretend readings are never drawn in one line
    setState({ points: [], events: [] });
    void loadPast();
  }
  const points = [...state.points];
  const last = points.at(-1);
  if (status.reading && status.reading_ok && (!last || status.ts - last.ts > 1.5)) {
    points.push({ ts: status.ts, ...status.reading });
    if (points.length > 900) points.shift();
  }
  setState({ status, points, receivedAt: performance.now() });
  if (performance.now() > choseAt + 1500) setState({ mode: status.mode, stage: status.stage });
  if (!status.online) changeFace("offline", !first && Boolean(was?.online));
  else if (isFace(status.face)) changeFace(status.face, !first);
  if (status.online && status.pump_on && state.preview) { window.clearTimeout(previewTimer); setState({ preview: null }); }
  syncLoops();
}

type Message = { type: string; status: Status; face: string; event: LogEvent };
function take(message: Partial<Message>, first: boolean) {
  if (message.status) takeStatus(message.status, first);
  else if (message.type === "face" && isFace(message.face)) changeFace(message.face, true);
  else if (message.event) setState({ events: [message.event, ...state.events].slice(0, 60) });
}

type Tell = ConstructorParameters<typeof PretendStation>[0];
function follow(make: (tell: Tell) => PretendStation | UsbStation) {
  void endLocal();
  let first = true;
  const mine = make((m) => {
    if (local !== mine) return;                    // the last words of a station that was just closed
    take(m, first);
    if (m.type === "status") first = false;
  });
  local = mine;
  setState({ connected: true, status: null, points: [], events: [], preview: null });
  endLocal = mine.start();
  void loadPast();
}

/** Asks which Arduino, then follows it instead of the pretend plant. Must come from a click. */
export async function connectArduino() {
  const busy = "Another program is using the Arduino. Close it, then try again";
  try {
    const port = await choosePort();
    if (!port) return;
    say("Waking up the Arduino. This takes a few seconds.");
    let tell: Tell = () => {};
    const usb = new UsbStation((m) => tell(m));
    await usb.open(port);
    follow((t) => { tell = t; return usb; });
    window.setTimeout(() => { if (local === usb && !state.status?.online) say("The Arduino is plugged in but says nothing. Is Naweerah's program on it?"); }, 12_000);
  } catch { say(`${busy}.`); }
}

export function connect(): () => void {
  if (ONLINE_DEMO) {
    follow((tell) => new PretendStation(tell));
    return () => { void endLocal(); endLocal = () => {}; local = null; setPouring(false); };
  }
  let socket: WebSocket | null = null;
  let retry = 0;
  let closed = false;

  const open = () => {
    let first = true;
    const ws = new WebSocket(API.replace("http", "ws") + "/live");
    socket = ws;
    ws.onopen = () => { setState({ connected: true }); void loadPast(); };
    ws.onmessage = (m) => {
      const message = JSON.parse(m.data);
      take(message, first);
      if (message.type === "status") first = false;
    };
    ws.onclose = () => {
      if (closed) return;
      if (state.connected) changeFace("offline", true);
      else changeFace("offline", false);
      setState({ connected: false });
      syncLoops();
      retry = window.setTimeout(open, 2000);
    };
  };
  open();
  return () => { closed = true; window.clearTimeout(retry); socket?.close(); setPouring(false); };
}

let noticeTimer = 0;
export function say(notice: string, seconds = 5) {
  setState({ notice });
  window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => setState({ notice: null }), seconds * 1000);
}

/** Small true stories hidden around the farm. */
const SECRETS = {
  kite: "Bo kata! That is what Lahore shouts when a kite is cut.",
  tree: "Trees help my flower. In their shade the soil stays wet for longer.",
  pigeons: "Lahore's pigeon keepers fly their flocks from the rooftops.",
  matka: "A matka. Water seeps through the clay and dries off, and that keeps the rest cool.",
  charpai: "A charpai. The woven top lets the air through on hot nights.",
  haveli: "An old haveli. Its thick brick walls keep the rooms cooler in summer.",
  gate: "The old city of Lahore once had thirteen gates. This one is from my imagination.",
  egret: "Egrets follow the water. They eat insects in the rice field.",
};
export type Secret = keyof typeof SECRETS;
const FOUND = "naweerah-secrets";
export function discover(id: Secret) {
  const all = Object.keys(SECRETS);
  let found: string[] = [];
  try { found = (JSON.parse(localStorage.getItem(FOUND) ?? "[]") as string[]).filter((x) => all.includes(x)); } catch { /* private window */ }
  const fresh = !found.includes(id);
  if (fresh) { found.push(id); try { localStorage.setItem(FOUND, JSON.stringify(found)); } catch { /* private window */ } }
  playTap();
  say(SECRETS[id] + (!fresh ? "" : found.length === all.length ? " That was the last secret. Sugoi!" : ` Secret ${found.length} of ${all.length}.`), 7);
}

/** A new pretend plant, for the tour. The local version keeps its own. */
export function freshDemo() {
  if (ONLINE_DEMO && local instanceof PretendStation) follow((tell) => new PretendStation(tell));
}

export async function requestWater() {
  setPreview(null);
  setState({ notice: null });
  try {
    const r = await post("/pump/request");
    if (!r.allowed) { playRefusal(); say(`Gomen! ${r.reason}.`); }
  } catch { say("I cannot reach the plant station."); }
}
export async function stopPump() {
  setPreview(null);
  setState({ notice: null });
  try {
    const r = await post("/pump/stop");
    if (!r.sent) say("STOP could not reach the Arduino! Unplug the pump battery to be safe.");
  } catch { say("STOP could not be sent! Unplug the pump battery to be safe."); }
}
async function choose(change: Partial<State>, path: string) {
  const before = { mode: state.mode, stage: state.stage };
  choseAt = performance.now();
  setState(change);
  if (!state.connected) return;      // the scene may still change, there is just nobody to advise
  try { await post(path); } catch { choseAt = -1e9; setState(before); say("I cannot reach the plant station."); }
}
export const setMode = (mode: Mode) => choose({ mode }, `/mode/${mode}`);
export const setStage = (stage: number) => choose({ stage }, `/stage/${stage}`);
export async function setAuto(on: boolean) {
  try { await post(`/auto/${on}`); } catch { say("I cannot reach the plant station."); }
}

/**
 * Try a mood. The OLED changes too, and the Arduino lets go of it by itself after 30 s.
 * null = back to the real plant.
 */
export function setPreview(face: Face | null) {
  if (face === "watering") { void requestWater(); return; }    // never pretend: she waters only when the pump runs
  if (!face && !state.preview) return;
  window.clearTimeout(previewTimer);
  previewAt = performance.now();
  setState({ preview: face });
  if (face) {
    playFace(face);
    previewTimer = window.setTimeout(() => setPreview(null), 28_000);
  } else if (!live(state)) playFace(state.face);
  syncLoops();
  if (live(state)) {
    post(`/show/${face ?? "none"}`).then((r) => {
      if (face && !r.shown && state.preview === face) { setState({ preview: null }); syncLoops(); say("I am watering right now. Try again in a moment."); }
    }).catch(() => { /* the live link will report it */ });
  }
}

/** A good morning on the website and the OLED at the same time, then back to how the plant feels. */
export function greet() {
  setPreview("boot");
  window.setTimeout(() => { if (state.preview === "boot") setPreview(null); }, 3400);
}
