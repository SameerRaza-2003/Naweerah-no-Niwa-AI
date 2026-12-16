"use client";
// Pictures of what each advisor is thinking right now. In demo mode you can drag the soil and watch it change its mind.
import { useMemo, useRef } from "react";
import { moisture, riceTree, soilFeel } from "@/lib/pretend";
import { setStage, setWorld, useStation } from "@/lib/station";

const WATER = "#3a87d4", WAIT = "#e3ddd3", INK = "#33302e";
const toSoil = (moist: number) => Math.round(1009 - 5.79 * moist);

function useSoil() {
  const soil = useStation((s) => s.status?.reading?.soil ?? null);
  const demo = useStation((s) => s.status?.source === "sim");
  return { moist: soil === null ? null : moisture(soil), demo };
}
/** Follows a finger or mouse across a drawing. Gives x and y between 0 and 1. */
function useDrag(on: boolean, move: (x: number, y: number) => void) {
  const last = useRef(0);
  const go = (e: React.PointerEvent<SVGSVGElement>, always: boolean) => {
    if (!on || !e.buttons || (!always && performance.now() - last.current < 70)) return;
    last.current = performance.now();
    const b = e.currentTarget.getBoundingClientRect(), keep = (v: number) => Math.min(1, Math.max(0, v));
    move(keep((e.clientX - b.left) / b.width), keep((e.clientY - b.top) / b.height));
  };
  return { onPointerDown: (e: React.PointerEvent<SVGSVGElement>) => { if (on) e.currentTarget.setPointerCapture(e.pointerId); go(e, true); }, onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => go(e, false), className: on ? "mind drag" : "mind" };
}

const WORDS = [["dry", "dry", 22], ["nearly", "nearly dry", 56], ["damp", "damp", 76], ["wet", "wet", 94]] as const;
/** Fuzzy logic: the soil can be a bit of two words at once. */
export function FuzzyMind() {
  const { moist, demo } = useSoil();
  const drag = useDrag(demo, (x) => void setWorld({ soil: toSoil(x * 100) }));
  const shapes = useMemo(() => WORDS.map(([key]) => "M0,70" + Array.from({ length: 101 }, (_, m) => `L${m * 3},${70 - soilFeel(m)[key] * 50}`).join("") + "L300,70Z"), []);
  if (moist === null) return null;
  const feel = soilFeel(moist), x = moist * 3;
  return <figure className="think">
    <svg viewBox="0 0 300 92" {...drag} role="img" aria-label={`Soil moisture ${moist.toFixed(0)}%: ${WORDS.map(([k, w]) => `${w} ${Math.round(feel[k] * 100)}% true`).join(", ")}`}>
      {WORDS.map(([key, word, at], i) => <g key={key}>
        <path d={shapes[i]} fill={WATER} fillOpacity={0.06 + feel[key] * 0.45} stroke={WATER} strokeWidth={feel[key] > 0.005 ? 2 : 1} strokeOpacity={feel[key] > 0.005 ? 1 : 0.35} strokeLinejoin="round" />
        <text x={at * 3} y={13} textAnchor="middle" fontWeight={feel[key] > 0.005 ? 700 : 500} fill={feel[key] > 0.005 ? INK : "#6b6561"}>{word}</text>
      </g>)}
      <line x1={x} x2={x} y1={18} y2={72} stroke={INK} strokeWidth={2} /><circle cx={x} cy={72} r={6} fill={INK} stroke="#fff" strokeWidth={2} />
      <text x={0} y={90} fill="#6b6561">dry air</text><text x={300} y={90} textAnchor="end" fill="#6b6561">water</text>
    </svg>
    <figcaption>{demo ? "Drag the dot. " : ""}Soil can be partly dry and partly damp. Darker means more true.</figcaption>
  </figure>;
}

const STEPS = 100;
/** The whole decision tree as a map: every soil and every growth stage, and what it would say. */
export function TreeMind() {
  const { moist, demo } = useSoil();
  const stage = useStation((s) => s.stage);
  const drag = useDrag(demo, (x, y) => {
    void setWorld({ soil: toSoil(Math.min(1, Math.max(0, (x * 300 - 24) / 276)) * 100) });
    const row = Math.min(6, Math.max(1, Math.ceil((y * 138) / 20)));
    if (row !== stage) void setStage(row);
  });
  const blocks = useMemo(() => [1, 2, 3, 4, 5, 6].flatMap((s) => {
    const out: { s: number; from: number; to: number; water: number }[] = [];
    for (let i = 0; i < STEPS; i++) {
      const water = riceTree({ soil: 1009 - 5.79 * (i + 0.5), temp: 30, hum: 60, light: 500 }, s).water, last = out.at(-1);
      if (last && last.water === water) last.to = i + 1; else out.push({ s, from: i, to: i + 1, water });
    }
    return out;
  }), []);
  if (moist === null) return null;
  const at = (m: number) => 24 + m * 2.76;
  return <figure className="think">
    <svg viewBox="0 0 300 138" {...drag} role="img" aria-label={`Map of the decision tree. The plant is at ${moist.toFixed(0)}% moisture and growth stage ${stage}`}>
      {blocks.map((b) => <rect key={`${b.s}-${b.from}`} x={at(b.from)} y={(b.s - 1) * 20} width={(b.to - b.from) * 2.76 - 1} height={18} rx={3} fill={b.water ? WATER : WAIT} />)}
      {[1, 2, 3, 4, 5, 6].map((s) => <text key={s} x={10} y={(s - 1) * 20 + 13.5} textAnchor="middle" fontWeight={s === stage ? 700 : 500} fill={s === stage ? INK : "#6b6561"}>{s}</text>)}
      <circle cx={at(moist)} cy={(stage - 1) * 20 + 9} r={7} fill={INK} stroke="#fff" strokeWidth={2.5} />
      <text x={24} y={134} fill="#6b6561">dry air</text><text x={300} y={134} textAnchor="end" fill="#6b6561">water</text>
    </svg>
    <figcaption><span className="key"><i style={{ background: WATER }} />water it<i style={{ background: WAIT }} />wait</span>{demo ? "Drag the dot. " : ""}Every answer the tree can give. The rows are growth stages 1 to 6.</figcaption>
  </figure>;
}
