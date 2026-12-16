// "You against the AI": two pretend plants, the same two weeks of weather. Only a game: it never touches the pump.
import { DRY_ABOVE, fuzzy, WET_BELOW } from "./pretend";

export const DAYS = 14, HOURS = DAYS * 24;
export type Sky = "sun" | "hot" | "rain";
const toSoil = (moist: number) => 1009 - 5.79 * moist;
/** Happy means the same here as on the real farm: neither DRY nor WET. */
export const LOW = (1009 - DRY_ABOVE) / 5.79, HIGH = (1009 - WET_BELOW) / 5.79;
const DOSE = 18, POUR_H = 2, REST_H = 6;

export type Pot = { moist: number; happy: number; waterings: number; pouring: number; rest: number };
export type Game = { hour: number; sky: Sky[]; you: Pot; ai: Pot };

const pot = (): Pot => ({ moist: 70, happy: 0, waterings: 0, pouring: 0, rest: 0 });
export function newGame(random = Math.random): Game {
  const sky: Sky[] = Array.from({ length: DAYS }, () => "sun");
  const put = (kind: Sky, count: number) => { while (count) { const d = 1 + Math.floor(random() * (DAYS - 1)); if (sky[d] === "sun") { sky[d] = kind; count--; } } };
  put("rain", 2);
  put("hot", 4);
  return { hour: 0, sky, you: pot(), ai: pot() };
}

/** Like the real pump: a short pour, then a rest. */
export function water(p: Pot): boolean {
  if (p.pouring > 0 || p.rest > 0) return false;
  p.pouring = POUR_H;
  p.waterings++;
  return true;
}

export const sunAt = (hour: number) => Math.max(0, Math.sin(((hour % 24) - 6) / 12 * Math.PI));
export function step(g: Game) {
  const sky = g.sky[Math.floor(g.hour / 24)], h = g.hour % 24, sun = sunAt(g.hour);
  const temp = (sky === "hot" ? 31 : sky === "rain" ? 20 : 23) + 10 * sun;
  const hum = sky === "hot" ? 25 : sky === "rain" ? 90 : 50;
  for (const p of [g.you, g.ai]) {
    if (p === g.ai && fuzzy({ soil: toSoil(p.moist), temp, hum, light: 30 + sun * 900 }).water) water(p);
    p.moist -= sky === "rain" ? 0.2 : 0.35 + sun * (temp / 30) ** 2;
    if (sky === "rain" && h >= 9 && h < 14) p.moist += 6;
    if (p.pouring > 0) { p.moist += DOSE / POUR_H; if (--p.pouring === 0) p.rest = REST_H; }
    else if (p.rest > 0) p.rest--;
    p.moist = Math.min(100, Math.max(0, p.moist));
    if (p.moist >= LOW && p.moist <= HIGH) p.happy++;
  }
  g.hour++;
}

export const percent = (p: Pot, hours = HOURS) => Math.round((p.happy / Math.max(1, hours)) * 100);
export function winner(g: Game): "you" | "ai" | "draw" {
  const a = percent(g.you), b = percent(g.ai);
  if (a !== b) return a > b ? "you" : "ai";
  return g.you.waterings === g.ai.waterings ? "draw" : g.you.waterings < g.ai.waterings ? "you" : "ai";
}
