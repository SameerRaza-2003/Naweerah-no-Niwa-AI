"use client";
import { CloudRain, Droplet, Sun, ThermometerSun, Trophy } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { DAYS, HIGH, HOURS, LOW, newGame, percent, step, sunAt, water, winner, type Game, type Pot, type Sky } from "@/lib/game";
import { playSplash, playTap } from "@/lib/sounds";
import { say, setPreview } from "@/lib/station";

const SECONDS = 40, KEY = "naweerah-best";
const SKIES: Record<Sky, { Icon: typeof Sun; name: string }> = { sun: { Icon: Sun, name: "sunny" }, hot: { Icon: ThermometerSun, name: "very hot" }, rain: { Icon: CloudRain, name: "rain" } };
const feeling = (p: Pot) => (p.moist < LOW ? "Thirsty" : p.moist > HIGH ? "Too wet" : "Happy");
const readBest = () => { try { return Number(localStorage.getItem(KEY)) || 0; } catch { return 0; } };

/** Two weeks in 40 seconds: you water one pot, the fuzzy logic waters the other. */
export default function Play() {
  const [game, setGame] = useState<Game>(() => newGame());
  const [state, setState] = useState<"ready" | "on" | "over">("ready");
  const [best, setBest] = useState(readBest);
  const now = useRef(game);

  const start = useCallback(() => { playTap(); now.current = newGame(); setGame(now.current); setState("on"); }, []);
  const pour = useCallback(() => { if (water(now.current.you)) { playSplash(); setGame({ ...now.current }); } }, []);

  useEffect(() => {
    if (state !== "on") return;
    let frame = 0, last = performance.now(), owed = 0;
    const run = (t: number) => {
      owed += (Math.min(t - last, 250) / 1000) * (HOURS / SECONDS);        // a hidden tab pauses the game
      last = t;
      const g = now.current;
      let moved = false;
      while (owed >= 1 && g.hour < HOURS) { step(g); owed--; moved = true; }
      if (moved) setGame({ ...g });
      if (g.hour >= HOURS) return setState("over");
      frame = requestAnimationFrame(run);
    };
    frame = requestAnimationFrame(run);
    const key = (e: KeyboardEvent) => { if (e.code === "Space" && !e.repeat) { e.preventDefault(); pour(); } };
    window.addEventListener("keydown", key);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("keydown", key); };
  }, [state, pour]);

  useEffect(() => {
    if (state !== "over") return;
    const g = now.current, who = winner(g), mine = percent(g.you);
    if (mine > readBest()) { try { localStorage.setItem(KEY, String(mine)); } catch { /* private window */ } setBest(mine); }
    if (who === "you") setPreview("wink");
    say(who === "you" ? "Sugoi! You beat the AI!" : who === "ai" ? "The AI won this time. One more?" : "A draw! You two think alike.");
    const id = window.setTimeout(() => { if (who === "you") setPreview(null); }, 5000);
    return () => window.clearTimeout(id);
  }, [state]);

  const day = Math.min(DAYS - 1, Math.floor(game.hour / 24)), who = winner(game), today = SKIES[game.sky[day]];
  return <div className={`play ${state}`}>
    <h2>You against the AI</h2>
    <p className="hint how">Two weeks in {SECONDS} seconds. Keep your flower happy: not thirsty, not too wet. The fuzzy logic looks after the other one.</p>
    <div className="forecast" role="img" aria-label={`Day ${day + 1} of ${DAYS}, ${today.name}`}>
      {game.sky.map((s, i) => { const { Icon } = SKIES[s]; return <span key={i} className={`${s}${i === day && state === "on" ? " now" : ""}${i < day ? " past" : ""}`}><Icon aria-hidden /></span>; })}
    </div>
    <p className="hint forecast-note">{state === "on" ? <><b>Day {day + 1}, {today.name}.</b> Rain waters both pots.</> : "The forecast. Only you can see it, the AI cannot."}</p>
    <div className={sunAt(game.hour) > 0 || state !== "on" ? "duel" : "duel night"}>
      <MiniPot name="You" pot={game.you} hours={game.hour} />
      <MiniPot name="The AI" pot={game.ai} hours={game.hour} />
    </div>
    {state === "over" && <div className={`result ${who}`}><Trophy aria-hidden /><div><b>{who === "you" ? "You win!" : who === "ai" ? "The AI wins" : "A draw"}</b>
      Happy {percent(game.you)}% of the time with {game.you.waterings} waterings. The AI: {percent(game.ai)}% with {game.ai.waterings}.</div></div>}
    {state === "on"
      ? <button className="primary pour" onClick={pour} disabled={game.you.pouring > 0 || game.you.rest > 0}><Droplet aria-hidden />{game.you.pouring > 0 ? "Pouring" : game.you.rest > 0 ? "Resting" : "Give water"}</button>
      : <button className="primary pour" onClick={start}>{state === "over" ? "Play again" : "Start"}</button>}
    <p className="hint">{state === "on" ? "You can also press the space bar. " : ""}{best > 0 && <>Your best: <b>{best}%</b>. </>}Only a game with made-up weather. It never touches the real pump, and it does not prove how good the AI is.</p>
  </div>;
}

function MiniPot({ name, pot, hours }: { name: string; pot: Pot; hours: number }) {
  const mood = feeling(pot), droop = mood === "Thirsty" ? Math.min(1, (LOW - pot.moist) / 25) : 0;
  return <div className={`mini ${mood === "Happy" ? "good" : "bad"}`}>
    <h3>{name}</h3>
    <svg viewBox="0 0 120 120" aria-hidden>
      <g style={{ transform: `rotate(${droop * 48}deg)`, transformOrigin: "60px 76px", transition: "transform .3s" }}>
        <path d="M60 78V42" stroke="#4fae55" strokeWidth={5} strokeLinecap="round" />
        <path d="M60 68C44 66 40 54 41 48C54 49 60 58 60 68ZM60 62C76 60 80 48 79 42C66 43 60 52 60 62Z" fill="#5cc25a" />
        {[0, 1, 2, 3, 4, 5].map((i) => <ellipse key={i} cx={60} cy={19} rx={8} ry={11} fill={droop > 0.5 ? "#d9b3a2" : "#ff9ec4"} transform={`rotate(${i * 60} 60 32)`} />)}
        <circle cx={60} cy={32} r={7.5} fill="#ffd257" />
      </g>
      {pot.pouring > 0 && [44, 60, 76].map((x, i) => <circle key={x} cx={x} cy={64 + i * 4} r={3.5} fill="#6cc6ff" />)}
      <path d="M34 78H86L80 114Q79 117 76 117H44Q41 117 40 114Z" fill="#ee8f67" /><rect x={30} y={73} width={60} height={11} rx={4} fill="#e07f57" />
      <circle cx={51} cy={96} r={3} fill="#4b2a24" /><circle cx={69} cy={96} r={3} fill="#4b2a24" />
      <path d={mood === "Happy" ? "M55 102Q60 107 65 102" : "M55 106Q60 101 65 106"} fill="none" stroke="#4b2a24" strokeWidth={2.4} strokeLinecap="round" />
    </svg>
    <b>{mood}</b>
    <div className="gauge" role="img" aria-label={`Moisture ${Math.round(pot.moist)}%`}><i style={{ left: `${LOW}%`, width: `${HIGH - LOW}%` }} /><u style={{ left: `${pot.moist}%` }} /></div>
    <small>{hours ? `happy ${percent(pot, hours)}%` : "ready"}, {pot.waterings} waterings</small>
  </div>;
}
