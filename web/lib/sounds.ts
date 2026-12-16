// Naweerah's voice and sound effects, all made in code with Web Audio (no audio files).
// A "nya" is a buzzing source pushed through moving filters, the way a mouth shapes sound.
import type { Face } from "./moods";

let ctx: AudioContext | null = null;
let master: GainNode;
let noise: AudioBuffer;
let volume = 0.6;
let muted = false;
let pouring: { stop: () => void } | null = null;
let pourWanted = false;
let lastPlayed = 0;

export function startSound() {
  if (!ctx) {
    ctx = new AudioContext();
    const squash = ctx.createDynamicsCompressor();
    master = ctx.createGain();
    master.connect(squash).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    applyVolume();
  }
  void ctx.resume();
  if (pourWanted) setPouring(true);
}

function applyVolume() {
  if (ctx) master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.03);
}
export function setVolume(value: number, mute: boolean) {
  volume = value;
  muted = mute;
  applyVolume();
}

type Path = [time: number, value: number][];
function follow(param: AudioParam, path: Path, at: number, scale = 1) {
  param.setValueAtTime(path[0][1] * scale, at);
  for (const [t, v] of path.slice(1)) param.linearRampToValueAtTime(v * scale, at + t);
}

/** pitch, mouth shape (two formants) and loudness over time, in seconds and Hz */
function voice(delay: number, length: number, pitch: Path, f1: Path, f2: Path, loud = 0.5, wobble = 12) {
  if (!ctx) return;
  const at = ctx.currentTime + delay;
  const buzz = ctx.createOscillator();
  buzz.type = "sawtooth";
  follow(buzz.frequency, pitch, at);
  const vibrato = ctx.createOscillator();
  const depth = ctx.createGain();
  vibrato.frequency.value = 6.5;
  depth.gain.value = wobble;
  vibrato.connect(depth).connect(buzz.frequency);
  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, at);
  out.gain.exponentialRampToValueAtTime(loud, at + 0.04);
  out.gain.setValueAtTime(loud, at + length * 0.55);
  out.gain.exponentialRampToValueAtTime(0.0001, at + length);
  for (const [path, q, gain] of [[f1, 7, 1], [f2, 10, 0.75], [[[0, 3500]] as Path, 9, 0.25]] as [Path, number, number][]) {
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = q;
    follow(filter.frequency, path, at);
    const g = ctx.createGain();
    g.gain.value = gain;
    buzz.connect(filter).connect(g).connect(out);
  }
  out.connect(master);
  buzz.start(at); vibrato.start(at);
  buzz.stop(at + length + 0.05); vibrato.stop(at + length + 0.05);
}

/** "nya": closed nose sound, then "ee" sliding to "ah" */
function nya(delay = 0, base = 620, length = 0.42, bend = 1.25, loud = 0.5) {
  voice(delay, length,
    [[0, base * 0.85], [length * 0.3, base * bend], [length, base * (bend > 1 ? 0.95 : bend * 0.8)]],
    [[0, 300], [0.07, 340], [length * 0.45, 950], [length, 820]],
    [[0, 1500], [0.07, 2700], [length * 0.45, 1750], [length, 1600]], loud);
}

function tone(delay: number, hz: number, length: number, loud = 0.16, type: OscillatorType = "sine", to = hz) {
  if (!ctx) return;
  const at = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(hz, at);
  o.frequency.exponentialRampToValueAtTime(to, at + length);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(loud, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  o.connect(g).connect(master);
  o.start(at); o.stop(at + length + 0.02);
}
const chime = (delay: number, notes: number[], gap = 0.09) =>
  notes.forEach((n, i) => { tone(delay + i * gap, n, 0.6, 0.12); tone(delay + i * gap, n * 2, 0.3, 0.04); });

function breath(delay: number, length: number, hz: number, loud = 0.2, to = hz) {
  if (!ctx) return;
  const at = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = "bandpass"; f.Q.value = 1.4;
  f.frequency.setValueAtTime(hz, at);
  f.frequency.exponentialRampToValueAtTime(to, at + length);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(loud, at + length * 0.35);
  g.gain.linearRampToValueAtTime(0.0001, at + length);
  src.connect(f).connect(g).connect(master);
  src.start(at, Math.random()); src.stop(at + length);
}

function purr(delay: number, length: number) {
  for (let i = 0; i < length * 24; i++) breath(delay + i / 24, 0.035, i % 24 < 13 ? 190 : 150, 0.55);
}

const SOUNDS: Record<Face, () => void> = {
  boot: () => { voice(0, 0.8, [[0, 420], [0.35, 620], [0.8, 330]], [[0, 500], [0.4, 950], [0.8, 450]], [[0, 1500], [0.8, 1100]], 0.35); nya(0.95, 680); chime(1.2, [1047, 1319, 1568]); },
  happy: () => { purr(0, 1.1); nya(0.15, 640, 0.5, 1.2, 0.35); chime(0.5, [1319, 1568, 2093]); },
  dry: () => { nya(0, 560, 0.95, 0.8, 0.42); tone(0.95, 900, 0.18, 0.1, "sine", 420); },
  wet: () => { voice(0, 0.9, [[0, 520], [0.2, 700], [0.45, 480], [0.7, 640], [0.9, 420]], [[0, 400], [0.9, 600]], [[0, 1200], [0.9, 1500]], 0.35, 40); [0.1, 0.3, 0.42, 0.65, 0.8].forEach((t, i) => tone(t, 380 + i * 60, 0.1, 0.15, "sine", 900 + i * 90)); },
  watering: () => { nya(0, 700, 0.3, 1.3); nya(0.32, 780, 0.5, 1.3); },
  cooldown: () => { breath(0, 0.45, 1800, 0.14, 4200); voice(0.6, 0.6, [[0, 520], [0.6, 360]], [[0, 700], [0.6, 450]], [[0, 1200], [0.6, 1000]], 0.25); tone(0.55, 1900, 0.25, 0.06); },
  hot: () => { [0, 0.32, 0.64].forEach((t) => breath(t, 0.24, 1300, 0.2, 800)); voice(0.95, 0.6, [[0, 600], [0.6, 400]], [[0, 420], [0.6, 380]], [[0, 1100], [0.6, 900]], 0.3); },
  cold: () => voice(0, 0.9, [[0, 560], [0.9, 500]], [[0, 350], [0.9, 420]], [[0, 1900], [0.9, 1700]], 0.35, 75),
  dark: () => { purr(0, 1.8); nya(0.2, 470, 0.8, 0.85, 0.2); [1.2, 1.28, 1.36, 2, 2.08, 2.16].forEach((t) => tone(t, 4300, 0.05, 0.03, "triangle")); },
  error: () => { nya(0, 820, 0.3, 1.5, 0.55); [0.4, 0.62].forEach((t) => { tone(t, 880, 0.16, 0.16, "triangle"); tone(t + 0.1, 660, 0.14, 0.14, "triangle"); }); },
  offline: () => nya(0, 560, 0.55, 1.6, 0.42),
  stop: () => { breath(0, 0.12, 900, 0.25); voice(0.05, 0.28, [[0, 520], [0.28, 340]], [[0, 420], [0.28, 300]], [[0, 1000], [0.28, 900]], 0.5, 0); },
  wink: () => { nya(0, 820, 0.2, 1.25, 0.35); chime(0.12, [2093, 2637], 0.06); },
};

/** Plays a face's sound once. Returns false if it was skipped. */
export function playFace(face: Face, force = false): boolean {
  if (!ctx) return false;
  const now = performance.now();
  if (!force && now - lastPlayed < 700) return false;       // no sound spam
  lastPlayed = now;
  SOUNDS[face]();
  return true;
}
export const playPat = () => { if (ctx) { nya(0, 760, 0.28, 1.3, 0.35); purr(0.2, 0.9); } };
export const playPop = () => tone(0, 620, 0.09, 0.1, "sine", 980);

export function setPouring(on: boolean) {
  pourWanted = on;
  if (!ctx || on === Boolean(pouring)) return;
  if (!on) { pouring?.stop(); pouring = null; return; }
  const src = ctx.createBufferSource();
  src.buffer = noise; src.loop = true;
  const low = ctx.createBiquadFilter(); low.type = "bandpass"; low.frequency.value = 1150; low.Q.value = 0.7;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, ctx.currentTime);
  g.gain.linearRampToValueAtTime(0.14, ctx.currentTime + 0.4);
  src.connect(low).connect(g).connect(master);
  src.start();
  const drips = window.setInterval(() => tone(0, 500 + Math.random() * 500, 0.08, 0.07, "sine", 1100 + Math.random() * 700), 110);
  pouring = { stop: () => { window.clearInterval(drips); g.gain.setTargetAtTime(0, ctx!.currentTime, 0.12); src.stop(ctx!.currentTime + 0.7); } };
}
