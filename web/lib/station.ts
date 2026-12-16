// Live link to the Python service, shared by the 3D world and the panels.
import { useSyncExternalStore } from "react";
import { isFace, type Face } from "./moods";
import { playFace, setPouring } from "./sounds";

export const API = "http://127.0.0.1:8000";

export type Reading = { soil: number; temp: number; hum: number; light: number };
export type Status = {
  ts: number; online: boolean; source: "real" | "sim"; reading: Reading | null; reading_ok: boolean;
  soil_label: "DRY" | "OK" | "WET" | null; moisture: number | null; advice: 0 | 1 | null; advisor: string;
  may_water: boolean; reason: string; pump_on: boolean; pump_seconds: number; cooldown_left: number;
  auto: boolean; demo: boolean; face: string | null;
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
  preview: Face | null;            // a mood being tried out in the Moods tab
  points: Point[];
  events: LogEvent[];
  season: Season | null;           // season being looked at in the Year tab
  patted: number;
  notice: string | null;
};

let state: State = {
  connected: false, status: null, receivedAt: 0, face: "boot", preview: null,
  points: [], events: [], season: null, patted: 0, notice: null,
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

export const pumping = (s: State) => (s.preview ? s.preview === "watering" : s.connected && Boolean(s.status?.online && s.status.pump_on));
export const currentFace = (s: State): Face => s.preview ?? s.face;

function changeFace(face: Face, withSound: boolean) {
  if (face === state.face) return;
  setState({ face });
  if (withSound && !state.preview) playFace(face);
}

function takeStatus(status: Status, first: boolean) {
  const was = state.status;
  const points = [...state.points];
  const last = points.at(-1);
  if (status.reading && status.reading_ok && (!last || status.ts - last.ts > 1.5)) {
    points.push({ ts: status.ts, ...status.reading });
    if (points.length > 900) points.shift();
  }
  setState({ status, points, receivedAt: performance.now() });
  if (!status.online) changeFace("offline", !first && Boolean(was?.online));
  else if (isFace(status.face)) changeFace(status.face, !first);
  if (!state.preview) setPouring(status.online && status.pump_on);
}

export function connect(): () => void {
  let socket: WebSocket | null = null;
  let retry = 0;
  let closed = false;

  const open = () => {
    let first = true;
    const ws = new WebSocket(API.replace("http", "ws") + "/live");
    socket = ws;
    ws.onopen = async () => {
      setState({ connected: true });
      try {
        const [points, events] = await Promise.all([
          fetch(`${API}/history?hours=1&limit=900`).then((r) => r.json()),
          fetch(`${API}/events?limit=60`).then((r) => r.json()),
        ]);
        if (socket === ws) setState({ points: points.filter((p: { valid: number }) => p.valid), events });
      } catch { /* the socket will report a lost service */ }
    };
    ws.onmessage = (m) => {
      const message = JSON.parse(m.data);
      if (message.type === "status") { takeStatus(message.status, first); first = false; }
      else if (message.type === "face" && isFace(message.face)) changeFace(message.face, true);
      else if (message.type === "event") setState({ events: [message.event, ...state.events].slice(0, 60) });
    };
    ws.onclose = () => {
      if (closed) return;
      if (state.connected) changeFace("offline", true);
      else changeFace("offline", false);
      setState({ connected: false });
      if (!state.preview) setPouring(false);
      retry = window.setTimeout(open, 2000);
    };
  };
  open();
  return () => { closed = true; window.clearTimeout(retry); socket?.close(); setPouring(false); };
}

let noticeTimer = 0;
export function say(notice: string) {
  setState({ notice });
  window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => setState({ notice: null }), 5000);
}

async function post(path: string) {
  const r = await fetch(API + path, { method: "POST" });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}
export async function requestWater() {
  setPreview(null);
  setState({ notice: null });
  try {
    const r = await post("/pump/request");
    if (!r.allowed) say(`Gomen nya... ${r.reason}.`);
  } catch { say("I cannot reach the plant station, nya..."); }
}
export async function stopPump() {
  setPreview(null);
  setState({ notice: null });
  try {
    const r = await post("/pump/stop");
    if (!r.sent) say("STOP could not reach the Arduino! Unplug the pump battery to be safe.");
  } catch { say("STOP could not be sent! Unplug the pump battery to be safe."); }
}
export async function setAuto(on: boolean) {
  try { await post(`/auto/${on}`); } catch { say("I cannot reach the plant station, nya..."); }
}

/** Try a mood on the website only. Nothing is sent to the device. */
export function setPreview(face: Face | null) {
  setState({ preview: face });
  if (face) playFace(face, true);
  setPouring(pumping(state));
}
