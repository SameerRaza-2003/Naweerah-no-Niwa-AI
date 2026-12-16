// Naweerah's voice and the farm's sounds. Everything is a real recording (see web/sounds/CREDITS.md).
import { FACES, type Face } from "./moods";

const VOICES = [...FACES, "pat1", "pat2", "refuse"] as const;
const EFFECTS = ["mew", "kitten", "purr", "purr-sleepy", "water", "splash", "birds", "crickets", "tap", "plant"] as const;
type Voice = (typeof VOICES)[number];
type Effect = (typeof EFFECTS)[number];

let ctx: AudioContext | null = null;
let master: GainNode;
let volume = 0.7;
let muted = false;
let speaking: { gain: GainNode; src: AudioBufferSourceNode } | null = null;
let turn = 0;                                    // only the newest line may start
let pourWanted = false;
let night = false;
let files: Promise<Record<string, string>> | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();
const loops = new Map<Effect, { gain: GainNode; stop: () => void }>();

/** Fetch everything while the welcome card is showing, so the first hello is instant. */
export function preloadSounds() {
  files ??= fetch("/sound").then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return files;
}
function buffer(name: string) {
  let b = buffers.get(name);
  if (!b) {
    b = preloadSounds()
      .then((all) => (all[name] ? ctx!.decodeAudioData(Uint8Array.from(atob(all[name]), (c) => c.charCodeAt(0)).buffer) : null))
      .catch(() => null);
    buffers.set(name, b);
  }
  return b;
}

/** Browsers only allow sound after a click, so this runs from the welcome button. */
export function startSound() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : volume;
    const guard = ctx.createDynamicsCompressor();          // stops voice + water from clipping
    guard.threshold.value = -8; guard.ratio.value = 6; guard.attack.value = 0.003; guard.release.value = 0.2;
    master.connect(guard).connect(ctx.destination);
    for (const name of [...VOICES, ...EFFECTS]) void buffer(name);
    ambience();
    if (pourWanted) void loop("water", 0.5, 0.25);
  }
  void ctx.resume();
}

export function setVolume(value: number, mute: boolean) {
  volume = value;
  muted = mute;
  if (ctx) master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.03);
}

async function effect(name: Effect, loud: number, delay = 0, length = 0) {
  if (!ctx) return;
  const at = ctx.currentTime + delay;
  const b = await buffer(name);
  if (!b) return;
  const src = ctx.createBufferSource(), gain = ctx.createGain();
  const from = Math.max(at, ctx.currentTime);
  src.buffer = b;
  src.loop = length > b.duration;
  gain.gain.setValueAtTime(loud, from);
  if (length) {                                            // fade a long sound in and out
    gain.gain.setValueAtTime(0.0001, from);
    gain.gain.linearRampToValueAtTime(loud, from + 0.3);
    gain.gain.setValueAtTime(loud, from + length - 0.8);
    gain.gain.linearRampToValueAtTime(0.0001, from + length);
  }
  src.connect(gain).connect(master);
  src.start(from);
  if (length) src.stop(from + length);
}

/** She never talks over herself: a new line gently cuts the old one. */
async function speak(name: Voice, delay = 0) {
  if (!ctx) return;
  const mine = ++turn;
  if (speaking) {
    speaking.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
    speaking.src.stop(ctx.currentTime + 0.15);
    speaking = null;
  }
  const at = ctx.currentTime + delay;
  const b = await buffer(name);
  if (!b || mine !== turn) return;
  const src = ctx.createBufferSource(), gain = ctx.createGain();
  src.buffer = b;
  src.connect(gain).connect(master);
  src.start(Math.max(at, ctx.currentTime));
  speaking = { gain, src };
  src.onended = () => { if (speaking?.src === src) speaking = null; };
}

// What is heard around the voice. The face's own line always plays.
const AROUND: Partial<Record<Face, () => number | void>> = {
  boot: () => { void effect("kitten", 0.35); return 0.75; },
  happy: () => { void effect("purr", 0.14, 0.9, 3.2); },
  dry: () => { void effect("mew", 0.28, 2.2); },
  wet: () => { void effect("splash", 0.5); return 0.15; },
  dark: () => { void effect("purr-sleepy", 0.14, 1.3, 5); },
  error: () => { void effect("kitten", 0.4); return 0.5; },
};

/** Plays a face's line once. Called only when the face really changes. */
export function playFace(face: Face) {
  if (!ctx) return;
  const delay = AROUND[face]?.() ?? 0;
  void speak(face, delay);
}
let pats = 0;
export function playPat() {
  void effect("purr", 0.22, 0, 2.4);
  void speak(pats++ % 3 === 1 ? "pat2" : "pat1", 0.1);
}
export const playRefusal = () => void speak("refuse");
/** The flower's own voice. It is not cut off when she speaks. */
export const playThanks = () => void effect("plant", 1);
export const playSplash = () => void effect("splash", 0.35);
export const playTap = () => void effect("tap", 0.16);

async function loop(name: Effect, loud: number, fade: number) {
  if (!ctx || loops.has(name)) return;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(master);
  const sources: AudioBufferSourceNode[] = [];
  const entry = { gain, stop: () => sources.forEach((s) => s.stop(ctx!.currentTime + fade * 4)) };
  loops.set(name, entry);
  const b = await buffer(name);
  if (!b || loops.get(name) !== entry) return;
  // The water clip is short, so two copies at different speeds hide the repeat
  for (const rate of name === "water" ? [1, 0.83] : [1]) {
    const src = ctx.createBufferSource();
    src.buffer = b; src.loop = true; src.playbackRate.value = rate;
    src.connect(gain);
    src.start(0, rate === 1 ? 0 : b.duration / 2);
    sources.push(src);
  }
  gain.gain.setTargetAtTime(loud, ctx.currentTime, fade);
}
function endLoop(name: Effect, fade: number) {
  const l = loops.get(name);
  if (!l || !ctx) return;
  loops.delete(name);
  l.gain.gain.setTargetAtTime(0, ctx.currentTime, fade);
  l.stop();
}

/** Running water, for exactly as long as the pump runs. */
export function setPouring(on: boolean) {
  pourWanted = on;
  if (on) void loop("water", 0.5, 0.25); else endLoop("water", 0.15);
}

/** Birds by day, crickets by night, both very quiet. */
export function setNight(dark: boolean) {
  if (dark === night) return;
  night = dark;
  ambience();
}
function ambience() {
  endLoop(night ? "birds" : "crickets", 1);
  void loop(night ? "crickets" : "birds", night ? 0.22 : 0.16, 1.5);
}
