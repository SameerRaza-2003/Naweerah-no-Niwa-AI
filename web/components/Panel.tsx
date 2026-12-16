"use client";
import { Activity, BookOpen, Bot, Check, CircleAlert, CirclePause, Droplet, Download, Flower2, Gamepad2, Hand, Leaf, Plug, Scale, SlidersHorizontal, Smile, TriangleAlert, Unplug, Wheat, X, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { FACES, MOODS, type Face } from "@/lib/moods";
import { maxRun, get, live, ONLINE_DEMO, setAuto, setPreview, setStage, setState, setWorld, useStation, type Day, type LogEvent, type Opinion, type Point, type World } from "@/lib/station";
import { usbPossible } from "@/lib/usb";
import { LiveLine, SeasonBars, WaterJar, YearFlower } from "./Charts";
import { FuzzyMind, TreeMind } from "./Minds";
import Play from "./Play";

export type Tab = "demo" | "play" | "live" | "why" | "log" | "year" | "moods";
export const TABS: { id: Tab; Icon: LucideIcon; name: string }[] = [
  { id: "demo", Icon: SlidersHorizontal, name: "Demo" },
  { id: "play", Icon: Gamepad2, name: "Play" },
  { id: "live", Icon: Activity, name: "Live" },
  { id: "why", Icon: Scale, name: "Why?" },
  { id: "log", Icon: BookOpen, name: "Diary" },
  { id: "year", Icon: Flower2, name: "Year" },
  { id: "moods", Icon: Smile, name: "Moods" },
];

export default function Panel({ tab, onClose }: { tab: Tab; onClose: () => void }) {
  return <aside className="panel" aria-label={TABS.find((t) => t.id === tab)!.name}>
    <button className="close" onClick={onClose} aria-label="Close panel"><X aria-hidden /></button>
    {tab === "demo" && <Demo />}
    {tab === "play" && <Play />}
    {tab === "live" && <Live />}
    {tab === "why" && <Why />}
    {tab === "log" && <Diary />}
    {tab === "year" && <Year />}
    {tab === "moods" && <Moods />}
  </aside>;
}

// 0 % = dry air (1009), 100 % = water (430), as in python/control.py
const toSoil = (moist: number) => Math.round(1009 - 5.79 * moist);
const SCENES: { name: string; world: World }[] = [
  { name: "Thirsty", world: { soil: toSoil(20), temp: 26, hum: 45, light: 600 } },
  { name: "Just right", world: { soil: toSoil(70), temp: 24, hum: 55, light: 600 } },
  { name: "Soaked", world: { soil: toSoil(95), temp: 22, hum: 85, light: 350 } },
  { name: "Heat wave", world: { soil: toSoil(62), temp: 43, hum: 18, light: 950 } },
  { name: "Cold morning", world: { soil: toSoil(70), temp: 6, hum: 80, light: 300 } },
  { name: "Night", world: { soil: toSoil(70), temp: 18, hum: 65, light: 20 } },
];

/** A pretend plant to play with while the real Arduino is away. */
function Demo() {
  const s = useStation((x) => x.status);
  const r = s?.reading;
  if (!s || !r || s.source !== "sim") return <><h2>Play with a pretend plant</h2><p className="hint">Waking it up.</p></>;
  return <>
    <h2>Play with a pretend plant</h2>
    <p className="stamp">{ONLINE_DEMO ? usbPossible() ? "Nothing here is real. Have the Arduino? Plug it into this computer and press Connect Arduino." : "Nothing here is real. To use the real Arduino, open this page in Chrome or Edge on a computer." : "Nothing here is real, and the real pump never moves. Demo mode ends by itself when you plug the Arduino in."}</p>
    <div className="scenes">{SCENES.map(({ name, world }) => <button key={name} onClick={() => void setWorld({ ...world, broken: false })}>{name}</button>)}</div>
    <Slider label="Soil moisture" unit="%" min={0} max={100} value={(1009 - r.soil) / 5.79} send={(v) => setWorld({ soil: toSoil(v) })} />
    <Slider label="Temperature" unit=" °C" min={0} max={50} value={r.temp} send={(v) => setWorld({ temp: v })} />
    <Slider label="Humidity" unit="%" min={0} max={100} value={r.hum} send={(v) => setWorld({ hum: v })} />
    <Slider label="Light" unit="" min={0} max={1023} value={r.light} send={(v) => setWorld({ light: v })} />
    <label className="switch"><input type="checkbox" checked={s.broken} onChange={(e) => void setWorld({ broken: e.target.checked })} />
      <span><b>Break the sensor</b>See how watering is blocked until it works again.</span></label>
    <p className="hint">Then press Water now and watch the soil get wetter. It dries again slowly. &quot;Why?&quot; shows what each advisor thinks.</p>
  </>;
}

/** Follows the pretend sensor, except while it is being moved. */
function Slider({ label, unit, min, max, value, send }: { label: string; unit: string; min: number; max: number; value: number; send: (v: number) => void }) {
  const [held, setHeld] = useState<number | null>(null);
  const timers = useRef({ send: 0, free: 0 });
  useEffect(() => { const t = timers.current; return () => { window.clearTimeout(t.send); window.clearTimeout(t.free); }; }, []);
  const move = (v: number) => {
    const t = timers.current;
    setHeld(v);
    window.clearTimeout(t.send);
    window.clearTimeout(t.free);
    t.send = window.setTimeout(() => send(v), 80);
    t.free = window.setTimeout(() => setHeld(null), 1200);
  };
  const shown = Math.round(Math.min(max, Math.max(min, held ?? value)));
  return <label className="slide"><span>{label}</span><b>{shown}{unit}</b><input type="range" min={min} max={max} value={shown} onChange={(e) => move(+e.target.value)} /></label>;
}

/** A file for Excel or the report. Demo readings say so in every row. */
function saveTable(points: Point[], demo: boolean) {
  const rows = points.map((p) => [new Date(p.ts * 1000).toISOString(), p.soil, ((1009 - p.soil) / 5.79).toFixed(1), p.temp, p.hum, p.light, demo ? "demo" : "real"].join(","));
  const url = URL.createObjectURL(new Blob([["time,soil_sensor,moisture_percent,temperature_c,humidity_percent,light,source", ...rows].join("\n")], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `naweerah-${demo ? "demo" : "real"}-readings.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function Live() {
  const points = useStation((s) => s.points);
  const status = useStation((s) => s.status);
  const connected = useStation((s) => s.connected);
  const live = connected && status?.online;
  return <>
    <h2>How is the plant?</h2>
    {status?.source === "sim" && <p className="stamp">Demo mode. These are not real readings.</p>}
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
    {points.length > 0 && <button className="soft save" onClick={() => saveTable(points, status?.source === "sim")}><Download aria-hidden />Save these readings as a table</button>}
  </>;
}

function Why() {
  const s = useStation((x) => x.status);
  const connected = useStation((x) => x.connected);
  const live = connected && s?.online;
  const mode = useStation((x) => x.mode), stage = useStation((x) => x.stage), rice = mode === "rice";
  const opinion = live && s.mode === mode ? s.opinions?.[mode] : null;
  const other = live ? s.opinions?.[rice ? "garden" : "rice"] : null;
  const advice = !live || s.advice === null ? "No advice" : s.advice ? "Water it" : "No water needed";
  return <>
    <h2>Who decides?</h2>
    <div className="vote">
      <h3>1. {rice ? "The decision tree says" : "The fuzzy logic says"}</h3><b>{advice}</b>
      <p>{rice ? "It learned from a public rice dataset and looks at soil moisture and growth stage." : "Rules we wrote ourselves. Each can be partly true, and the truer it is, the more it counts."} It only gives an opinion.</p>
      {rice && <div className="stages" role="group" aria-label="Growth stage of the rice"><span>Growth stage</span>{[1, 2, 3, 4, 5, 6].map((n) => <button key={n} aria-pressed={stage === n} onClick={() => void setStage(n)}>{n}</button>)}</div>}
      {opinion && (rice ? <TreeWhy opinion={opinion} /> : <FuzzyWhy opinion={opinion} />)}
      {other && <p className="other">The {rice ? "fuzzy logic" : "decision tree"} would say: <b>{other.water ? "water it" : "no water needed"}</b></p>}
    </div>
    <div className={`vote ${live && s.may_water ? "yes" : "no"}`}>
      <h3>2. The safety rules say</h3><b>{live && s.may_water ? <><Check aria-hidden />Watering is allowed</> : s?.pump_on && live ? <><Droplet aria-hidden />Watering now</> : <><CirclePause aria-hidden />Not now</>}</b>
      <p>{live ? s.reason : "The plant station is not connected"}.</p>
    </div>
    <ul className="rules">
      <li>Pump runs for {maxRun(s)} seconds at most{s?.source === "sim" && " (demo mode, normally 10)"}</li>
      <li>Then it rests for {s?.demo ? "30 seconds (demo mode, normally 10 minutes)" : "10 minutes"}</li>
      <li>No pump on bad readings or a lost link</li>
      <li>STOP always wins</li>
    </ul>
    <label className="switch"><input type="checkbox" checked={Boolean(s?.auto)} disabled={!live} onChange={(e) => void setAuto(e.target.checked)} />
      <span><b>Automatic watering</b>Lets the safety rules act on the advice by themselves. Changing between garden and rice field switches it off.</span></label>
    {rice && <ModelCard />}
  </>;
}

function FuzzyWhy({ opinion }: { opinion: Opinion }) {
  return <div className="why">
    <div className="need"><span>Need for water</span><b>{opinion.score}<small> / 100</small></b><i><u style={{ width: `${opinion.score}%` }} /></i><small>50 or more means water</small></div>
    <FuzzyMind />
    <ol>{opinion.why.map((r) => <li key={r.text}><span>{r.text}</span><em>{Math.round((r.strength ?? 0) * 100)}% true</em></li>)}</ol>
  </div>;
}

function TreeWhy({ opinion }: { opinion: Opinion }) {
  return <div className="why">
    <TreeMind />
    <ol>{opinion.why.map((r, i) => <li key={i}><span>{r.text}</span><em>{r.seen}, {r.answer}</em></li>)}
      <li className="end"><span>{opinion.water ? "Water it" : "No water needed"}</span><em>{opinion.score}% of {opinion.rows} similar examples were watered</em></li></ol>
  </div>;
}

type Score = { balanced_accuracy: number; precision: number; recall: number };
type About = { rows: number; doi: string; tree: Score; one_soil_cutoff: Score };
const percent = (n: number) => `${Math.round(n * 100)}%`;
/** Where the tree came from, and an honest score. */
function ModelCard() {
  const [about, setAbout] = useState<About | null>(null);
  useEffect(() => {
    let here = true;
    get<About>("/model").then((d) => { if (here) setAbout(d); }).catch(() => { /* the panel works without it */ });
    return () => { here = false; };
  }, []);
  if (!about) return null;
  const { tree, one_soil_cutoff: simple } = about;
  return <div className="model">
    <h3>How good is the tree?</h3>
    <table><thead><tr><th>On data it had not seen</th><th>Tree</th><th>One soil cut-off</th></tr></thead><tbody>
      <tr><td>Balanced accuracy (guessing is 50%)</td><td>{percent(tree.balanced_accuracy)}</td><td>{percent(simple.balanced_accuracy)}</td></tr>
      <tr><td>Right when it says &quot;water&quot;</td><td>{percent(tree.precision)}</td><td>{percent(simple.precision)}</td></tr>
      <tr><td>Thirsty moments it notices</td><td>{percent(tree.recall)}</td><td>{percent(simple.recall)}</td></tr>
    </tbody></table>
    <p className="hint">Learned from {about.rows.toLocaleString("en")} rows of the &quot;Dataset for Rice Irrigation System&quot; (Walid and Ashar, Mendeley Data, {about.doi}, CC BY 4.0). These scores are for that rice. It has not been tested on our own plant yet.</p>
  </div>;
}

const STOP_REASONS: Record<string, string> = { done: "finished", stop: "stopped by hand", limit: "reached the time limit", button: "stopped with the button", link: "lost the laptop link", "link (assumed)": "lost the link", error: "sensor error" };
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
    case "mode": return e.detail === "rice" ? [Wheat, "Moved to the rice field. The decision tree advises now."] : [Flower2, "Moved to the garden. The fuzzy logic advises now."];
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
    get<{ simulated: Day[]; real: Day[] }>("/seasons").then((d) => { if (here) { setData(d); setFailed(false); } }).catch(() => { if (here) setFailed(true); });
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

const MOOD_NAMES: Record<Face, string> = { boot: "Waking up", happy: "Happy", dry: "Thirsty", wet: "Dizzy", watering: "Watering", cooldown: "Tea break", hot: "Too hot", cold: "Too cold", dark: "Sleepy", error: "Worried", offline: "Lost", stop: "Stopped", wink: "Winking" };
function Moods() {
  const preview = useStation((s) => s.preview);
  const both = useStation(live);
  useEffect(() => () => setPreview(null), []);
  return <>
    <h2>Her moods</h2>
    <p className="hint">{both ? "Pick one and watch the OLED change with her. It ends by itself after 30 seconds. Watering is the real thing: it asks for the pump." : "The Arduino is not connected, so only the website changes."}</p>
    <div className="moods">{FACES.map((f) => <button key={f} aria-pressed={preview === f} onClick={() => setPreview(preview === f ? null : f)}>
      <b>{MOOD_NAMES[f]}</b><span>{MOODS[f].says}</span></button>)}</div>
    {preview && <button className="soft" onClick={() => setPreview(null)}>Back to the real plant</button>}
  </>;
}
