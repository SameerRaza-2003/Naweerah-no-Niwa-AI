"use client";
import { Activity, BookOpen, Bot, Check, CircleAlert, CirclePause, Droplet, Flower2, Hand, Leaf, Plug, Scale, Smile, TriangleAlert, Unplug, X, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { FACES, MOODS } from "@/lib/moods";
import { API, live, setAuto, setPreview, setState, useStation, type Day, type LogEvent } from "@/lib/station";
import { LiveLine, SeasonBars, WaterJar, YearFlower } from "./Charts";

export type Tab = "live" | "why" | "log" | "year" | "moods";
export const TABS: { id: Tab; Icon: LucideIcon; name: string }[] = [
  { id: "live", Icon: Activity, name: "Live" },
  { id: "why", Icon: Scale, name: "Why?" },
  { id: "log", Icon: BookOpen, name: "Diary" },
  { id: "year", Icon: Flower2, name: "Year" },
  { id: "moods", Icon: Smile, name: "Moods" },
];

export default function Panel({ tab, onClose }: { tab: Tab; onClose: () => void }) {
  return <aside className="panel" aria-label={TABS.find((t) => t.id === tab)!.name}>
    <button className="close" onClick={onClose} aria-label="Close panel"><X aria-hidden /></button>
    {tab === "live" && <Live />}
    {tab === "why" && <Why />}
    {tab === "log" && <Diary />}
    {tab === "year" && <Year />}
    {tab === "moods" && <Moods />}
  </aside>;
}

function Live() {
  const points = useStation((s) => s.points);
  const status = useStation((s) => s.status);
  const connected = useStation((s) => s.connected);
  const live = connected && status?.online;
  return <>
    <h2>How is the plant?</h2>
    {status?.source === "sim" && <p className="stamp">Pretend Arduino. These are not real readings.</p>}
    {!live && <p className="warn"><TriangleAlert aria-hidden />Offline. {points.length ? "These are the last readings I have." : "No readings yet."}</p>}
    {live && status && !status.reading_ok && <p className="warn"><TriangleAlert aria-hidden />Sensor error. Watering is blocked, and the lines below are the last good readings.</p>}
    {live && status?.soil_label && <div className={`soil ${status.soil_label}`}>
      <span>Soil is</span><b>{{ DRY: "Dry", OK: "Just right", WET: "Too wet" }[status.soil_label]}</b>
      <meter min={0} max={100} value={status.moisture ?? 0} aria-label="Moisture" /><small>{status.moisture?.toFixed(0)}% between dry air and water</small>
    </div>}
    <LiveLine points={points} field="soil" label="Soil sensor" note="lower is wetter" unit="" />
    <LiveLine points={points} field="temp" label="Temperature" unit=" °C" digits={1} />
    <LiveLine points={points} field="hum" label="Humidity" unit="%" digits={1} />
    <LiveLine points={points} field="light" label="Light" unit="" note="higher is brighter" />
    <p className="hint">Up to the last hour. Move over a line to see earlier values.</p>
  </>;
}

function Why() {
  const s = useStation((x) => x.status);
  const connected = useStation((x) => x.connected);
  const live = connected && s?.online;
  const advice = !live || s.advice === null ? "No advice" : s.advice ? "Water it" : "No water needed";
  return <>
    <h2>Who decides?</h2>
    <div className="vote">
      <h3>1. The advisor says</h3><b>{advice}</b>
      <p>It only gives an opinion. Right now it is a simple dry or not-dry rule, until the AI model is trained on real soil.</p>
    </div>
    <div className={`vote ${live && s.may_water ? "yes" : "no"}`}>
      <h3>2. The safety rules say</h3><b>{live && s.may_water ? <><Check aria-hidden />Watering is allowed</> : s?.pump_on && live ? <><Droplet aria-hidden />Watering now</> : <><CirclePause aria-hidden />Not now</>}</b>
      <p>{live ? s.reason : "The plant station is not connected"}.</p>
    </div>
    <ul className="rules">
      <li>Pump runs for 10 seconds at most</li>
      <li>Then it rests for {s?.demo ? "30 seconds (demo mode, normally 10 minutes)" : "10 minutes"}</li>
      <li>No pump on bad readings or a lost link</li>
      <li>STOP always wins</li>
    </ul>
    <label className="switch"><input type="checkbox" checked={Boolean(s?.auto)} disabled={!live} onChange={(e) => void setAuto(e.target.checked)} />
      <span><b>Automatic watering</b>Lets the safety rules act on the advice by themselves.</span></label>
  </>;
}

const STOP_REASONS: Record<string, string> = { done: "finished", stop: "stopped by hand", limit: "reached the 10 second limit", button: "stopped with the button", link: "lost the laptop link", "link (assumed)": "lost the link", error: "sensor error" };
const WHO: Record<string, string> = { website: "you, on this website", automatic: "automatic watering" };
function entry(e: LogEvent): [LucideIcon, string] {
  switch (e.kind) {
    case "pump_request": return [Hand, `Water requested by ${WHO[e.detail] ?? e.detail}`];
    case "pump_on": return [Droplet, "Watering started"];
    case "practice_on": return [Droplet, "Practice run started. No pump is connected yet."];
    case "practice_off": return [Leaf, `Practice run ended: ${STOP_REASONS[e.detail] ?? e.detail}`];
    case "pump_off": return [Leaf, `Watering ended: ${STOP_REASONS[e.detail] ?? e.detail}`];
    case "manual_stop": return [Hand, `STOP pressed by ${WHO[e.detail] ?? e.detail}`];
    case "refused": return [CirclePause, `Watering refused: ${e.detail}`];
    case "sensor_error": return [TriangleAlert, e.detail];
    case "auto": return [Bot, `Automatic watering turned ${e.detail}`];
    case "online": return [Plug, e.detail];
    case "offline": return [Unplug, e.detail];
    default: return [CircleAlert, e.detail];
  }
}
function Diary() {
  const events = useStation((s) => s.events);
  return <>
    <h2>Naweerah&apos;s diary</h2>
    {events.length === 0 && <p className="hint">Nothing yet.</p>}
    <ol className="diary">{events.map((e, i) => { const [Icon, text] = entry(e); return <li key={`${e.ts}-${e.kind}-${i}`}><Icon aria-hidden /><div>{text}<time>{new Date(e.ts * 1000).toLocaleString([], { dateStyle: "medium", timeStyle: "medium" })}</time></div></li>; })}</ol>
  </>;
}

function Year() {
  const [data, setData] = useState<{ simulated: Day[]; real: Day[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const connected = useStation((s) => s.connected);
  useEffect(() => {
    let here = true;
    fetch(`${API}/seasons`).then((r) => r.json()).then((d) => { if (here) { setData(d); setFailed(false); } }).catch(() => { if (here) setFailed(true); });
    return () => { here = false; };
  }, [connected]);
  useEffect(() => () => setState({ season: null }), []);
  return <>
    <h2>A year on the farm</h2>
    <p className="stamp">Simulated year, based on Islamabad weather, where the real sensors are. They only started in December 2026.</p>
    {failed && !data && <p className="warn"><TriangleAlert aria-hidden />The plant station is not running, so I have no statistics to show.</p>}
    {data && <><YearFlower days={data.simulated} real={data.real} /><h3>Season by season</h3><SeasonBars days={data.simulated} real={data.real} /><h3>Water jar</h3><WaterJar days={data.simulated} /></>}
  </>;
}

function Moods() {
  const preview = useStation((s) => s.preview);
  const both = useStation(live);
  useEffect(() => () => setPreview(null), []);
  return <>
    <h2>Her moods</h2>
    <p className="hint">{both ? "Pick one and watch the OLED change with her. It ends by itself after 30 seconds. Watering is the real thing: it asks for the pump." : "The Arduino is not connected, so only the website changes."}</p>
    <div className="moods">{FACES.map((f) => <button key={f} aria-pressed={preview === f} onClick={() => setPreview(preview === f ? null : f)}>
      <b>{f[0].toUpperCase() + f.slice(1)}</b><span>{MOODS[f].says}</span></button>)}</div>
    {preview && <button className="soft" onClick={() => setPreview(null)}>Back to the real plant</button>}
  </>;
}
