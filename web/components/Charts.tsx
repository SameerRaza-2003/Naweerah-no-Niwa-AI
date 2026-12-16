"use client";
// Every chart here shows one measure in one colour, so colour never has to be told apart.
import { useMemo, useRef, useState } from "react";
import { nowSeason, SEASONS } from "@/lib/seasons";
import { setState, useStation, type Day, type Point, type Reading, type Season } from "@/lib/station";

const LINE = "#1f9467";
// Dry to wet: one blue, light to dark
const BLUES = ["#b9d8f5", "#8fc0ee", "#63a5e4", "#3a87d4", "#1f68b3", "#134a86"];
const wetness = (m: number) => BLUES[Math.max(0, Math.min(BLUES.length - 1, Math.floor((m - 35) / 7)))];

// ---------- live lines ----------
const W = 300, H = 46;

export function LiveLine({ points, field, label, unit, digits = 0, note }: { points: Point[]; field: keyof Reading; label: string; unit: string; digits?: number; note?: string }) {
  const [at, setAt] = useState<number | null>(null);
  const shown = useMemo(() => {
    const step = Math.max(1, Math.ceil(points.length / 300));
    return points.filter((_, i) => i % step === 0 || i === points.length - 1);
  }, [points]);
  const last = shown.at(-1);
  if (!last) return null;
  const values = shown.map((p) => p[field]);
  const pad = field === "temp" ? 1 : field === "hum" ? 3 : 25;
  const low = Math.min(...values) - pad, high = Math.max(...values) + pad;
  const t0 = shown[0].ts, span = Math.max(1, last.ts - t0);
  const xy = shown.map((p) => [((p.ts - t0) / span) * (W - 8) + 2, H - 3 - ((p[field] - low) / (high - low)) * (H - 8)]);
  const path = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  const pick = at === null ? null : Math.min(at, shown.length - 1);
  const focus = pick ?? shown.length - 1;
  return <figure className="live">
    <figcaption><span>{label}{note && <em>{note}</em>}</span><b>{shown[focus][field].toFixed(digits)}<small>{unit}</small></b></figcaption>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}: now ${last[field].toFixed(digits)}${unit}, between ${Math.min(...values).toFixed(digits)} and ${Math.max(...values).toFixed(digits)} recently`}
      onPointerMove={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - box.left) / box.width) * W;
        setAt(xy.reduce((best, [px], i) => (Math.abs(px - x) < Math.abs(xy[best][0] - x) ? i : best), 0));
      }} onPointerLeave={() => setAt(null)}>
      <path d={`${path}L${xy.at(-1)![0]},${H}L${xy[0][0]},${H}Z`} fill={LINE} opacity={0.12} />
      <path d={path} fill="none" stroke={LINE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {pick !== null && <line x1={xy[pick][0]} x2={xy[pick][0]} y1={0} y2={H} stroke="#8a7a70" strokeWidth={1} />}
      <circle cx={xy[focus][0]} cy={xy[focus][1]} r={4} fill={LINE} stroke="#fffdf7" strokeWidth={2} />
    </svg>
    {pick !== null && <time>{new Date(shown[pick].ts * 1000).toLocaleTimeString()}</time>}
  </figure>;
}

// ---------- the year as a flower ----------
const dayOfYear = (iso: string) => { const d = new Date(iso + "T00:00:00Z"); return (d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5; };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const polar = (r: number, a: number) => [150 + r * Math.sin(a), 150 - r * Math.cos(a)];
const nice = (iso: string) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function YearFlower({ days, real }: { days: Day[]; real: Day[] }) {
  const [day, setDay] = useState<Day | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const season = useStation((s) => s.season);
  const byAngle = useMemo(() => [...days].sort((a, b) => dayOfYear(a.day) - dayOfYear(b.day)), [days]);
  const petals = useMemo(() => byAngle.map((d) => {
    const a = (dayOfYear(d.day) / 366) * Math.PI * 2, r = 62 + ((d.moisture - 35) / 40) * 58;
    const [x1, y1] = polar(56, a), [x2, y2] = polar(Math.max(64, r), a);
    return { d, x1, y1, x2, y2 };
  }), [byAngle]);
  const average = days.reduce((s, d) => s + d.moisture, 0) / days.length;
  return <figure className="flower">
    <svg ref={svg} viewBox="0 0 300 300" role="img" aria-label={`Simulated soil moisture for each day of the past year, average ${average.toFixed(0)} percent`}
      onPointerMove={(e) => {
        const box = svg.current!.getBoundingClientRect();
        const x = ((e.clientX - box.left) / box.width) * 300 - 150, y = ((e.clientY - box.top) / box.height) * 300 - 150;
        if (Math.hypot(x, y) < 50) return setDay(null);
        const n = (((Math.atan2(x, -y) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2)) * 366;
        setDay(byAngle.reduce((b, d) => (Math.abs(dayOfYear(d.day) - n) < Math.abs(dayOfYear(b.day) - n) ? d : b)));
      }} onPointerLeave={() => setDay(null)}>
      {petals.map(({ d, x1, y1, x2, y2 }) => (
        <line key={d.day} x1={x1} y1={y1} x2={x2} y2={y2} stroke={wetness(d.moisture)} strokeLinecap="round"
          strokeWidth={day?.day === d.day ? 4 : 1.6} opacity={season && d.season !== season ? 0.25 : 1} />))}
      {real.map((d) => { const [x, y] = polar(130, (dayOfYear(d.day) / 366) * Math.PI * 2); return <circle key={d.day} cx={x} cy={y} r={4} fill="#e0457b" stroke="#fffdf7" strokeWidth={2}><title>{`Real: ${nice(d.day)}, ${d.moisture}%`}</title></circle>; })}
      {MONTHS.map((m, i) => { const [x, y] = polar(141, ((i + 0.5) / 12) * Math.PI * 2); return <text key={m} x={x} y={y + 3.5} textAnchor="middle" className="tick">{m}</text>; })}
      <circle cx={150} cy={150} r={50} fill="#fff6dc" />
      <text x={150} y={139} textAnchor="middle" className="tick">{day ? nice(day.day) : "Year average"}</text>
      <text x={150} y={163} textAnchor="middle" className="big">{(day?.moisture ?? average).toFixed(0)}%</text>
      <text x={150} y={179} textAnchor="middle" className="tick">{day ? (day.waterings ? `watered ${day.waterings}×` : `${day.temp.toFixed(0)} °C`) : "moisture"}</text>
    </svg>
    <figcaption>
      <span className="ramp"><i>drier</i>{BLUES.map((c) => <b key={c} style={{ background: c }} />)}<i>wetter</i></span>
      {real.length > 0 && <span><b className="dot" /> real days measured</span>}
    </figcaption>
  </figure>;
}

// ---------- seasons side by side ----------
const MEASURES = [
  { id: "water", name: "Water used", unit: " ml/day", pick: (d: Day) => d.water_ml, digits: 0 },
  { id: "moisture", name: "Soil moisture", unit: "%", pick: (d: Day) => d.moisture, digits: 0 },
  { id: "temp", name: "Temperature", unit: " °C", pick: (d: Day) => d.temp, digits: 1 },
  { id: "hum", name: "Humidity", unit: "%", pick: (d: Day) => d.hum, digits: 0 },
];
const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / (list.length || 1);

export function SeasonBars({ days, real }: { days: Day[]; real: Day[] }) {
  const [which, setWhich] = useState("water");
  const chosen = useStation((s) => s.season);
  const now = nowSeason();
  const m = MEASURES.find((x) => x.id === which)!;
  const rows = SEASONS.map((s) => {
    const mine = real.filter((d) => d.season === s.id);
    return { ...s, value: mean(days.filter((d) => d.season === s.id).map(m.pick)), real: mine.length ? mean(mine.map(m.pick)) : null };
  });
  const top = Math.max(...rows.map((r) => Math.max(r.value, r.real ?? 0))) * 1.05;
  const current = rows.find((r) => r.id === now)!;
  const others = mean(rows.filter((r) => r.id !== now).map((r) => r.value));
  const change = Math.round(((current.value - others) / others) * 100);
  const pickSeason = (id: Season) => setState({ season: chosen === id ? null : id });
  return <section>
    <div className="chips" role="group" aria-label="What to compare">
      {MEASURES.map((x) => <button key={x.id} aria-pressed={x.id === which} onClick={() => setWhich(x.id)}>{x.name}</button>)}
    </div>
    <p className="hint">Tap a season to see the farm change.</p>
    <div className="bars">
      {rows.map((r) => <button key={r.id} className={(chosen ?? now) === r.id ? "bar on" : "bar"} aria-pressed={chosen === r.id} onClick={() => pickSeason(r.id)}
        title={`${r.name}, ${r.months}: ${r.value.toFixed(m.digits)}${m.unit} (simulated average)`}>
        <span><r.Icon aria-hidden /> {r.name}{r.id === now && <em>now</em>}</span>
        <i><b style={{ width: `${(r.value / top) * 100}%` }} />{r.real !== null && <u style={{ left: `${(r.real / top) * 100}%` }} title={`Real average: ${r.real.toFixed(m.digits)}${m.unit}`} />}</i>
        <strong>{r.value.toFixed(m.digits)}{m.unit}</strong>
      </button>)}
    </div>
    <p className="finding">{m.name} in {current.name.toLowerCase()} is <b>{Math.abs(change)}% {change < 0 ? "lower" : "higher"}</b> than the average of the other seasons.</p>
    {real.length > 0 && <p className="hint"><b className="dot" /> pink mark = your real measurements</p>}
    <details><summary>Show as a table</summary>
      <table><thead><tr><th>Season</th>{MEASURES.map((x) => <th key={x.id}>{x.name}</th>)}</tr></thead>
        <tbody>{SEASONS.map((s) => { const d = days.filter((x) => x.season === s.id); return <tr key={s.id}><th>{s.name}</th>{MEASURES.map((x) => <td key={x.id}>{mean(d.map(x.pick)).toFixed(x.digits)}{x.unit}</td>)}</tr>; })}</tbody></table>
    </details>
  </section>;
}

export function WaterJar({ days }: { days: Day[] }) {
  const litres = days.reduce((s, d) => s + d.water_ml, 0) / 1000;
  const times = days.reduce((s, d) => s + d.waterings, 0);
  const size = Math.ceil(litres / 10) * 10;
  const level = 84 - (litres / size) * 66;
  return <figure className="jar">
    <svg viewBox="0 0 80 96" aria-hidden>
      <clipPath id="jar"><path d="M16 16h48v6c6 4 8 9 8 16v42c0 7-4 10-10 10H18c-6 0-10-3-10-10V38c0-7 2-12 8-16z" /></clipPath>
      <g clipPath="url(#jar)"><rect width="80" height="96" fill="#eaf6ff" /><path className="wave" d={`M-40 ${level}q10-5 20 0t20 0 20 0 20 0 20 0 20 0 20 0 20 0V96H-40z`} fill="#63a5e4" /></g>
      <path d="M16 16h48v6c6 4 8 9 8 16v42c0 7-4 10-10 10H18c-6 0-10-3-10-10V38c0-7 2-12 8-16z" fill="none" stroke="#5b4038" strokeWidth="2.5" />
      <rect x="13" y="8" width="54" height="9" rx="4" fill="#ffb3c9" stroke="#5b4038" strokeWidth="2.5" />
    </svg>
    <figcaption><b>{litres.toFixed(0)} litres</b><span>in {times} waterings over the year, in a {size} litre jar. Assumes 200 ml each time.</span></figcaption>
  </figure>;
}
