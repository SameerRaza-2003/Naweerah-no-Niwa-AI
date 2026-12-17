"use client";
import { useEffect, useRef, useState } from "react";
import { freshDemo, getState, requestWater, setMode, setWorld } from "@/lib/station";
import type { Tab } from "./Panel";

const soil = (moist: number) => Math.round(1009 - 5.79 * moist);
type Stop = { title: string; text: string; tab: Tab | null; go?: () => void };
const STOPS: Stop[] = [
  { title: "This is my flower", text: "Its sensors tell me four things: soil moisture, temperature, humidity and light.", tab: null, go: () => { void setMode("garden"); void setWorld({ soil: soil(72), temp: 24, hum: 55, light: 600, broken: false }); } },
  { title: "It gets thirsty", text: "The soil has dried out. Look how it droops, and watch the numbers on the panel.", tab: "live", go: () => void setWorld({ soil: soil(40), temp: 31, hum: 35 }) },
  { title: "The AI gives its opinion", text: "The AI Advisor asks how dry the soil is, not just yes or no. At 50 points or more it says: water it. Try dragging the dot.", tab: "why" },
  { title: "Then the water flows", text: "The safety rules agree, so the pump may run. It always stops by itself after a few seconds, then it rests.", tab: null, go: () => { if (getState().status?.source === "sim") void requestWater(); } },
  { title: "What if a sensor breaks?", text: "I broke the sensor. Now the safety rules say no, whatever the AI thinks. Safety always wins.", tab: "why", go: () => void setWorld({ broken: true }) },
  { title: "A second brain", text: "In the rice field a decision tree advises me. It learned from thousands of rows of real rice data. This map is everything it knows.", tab: "why", go: () => { void setWorld({ broken: false }); void setMode("rice"); } },
  { title: "Now it is your turn", text: "Change the weather with the sliders and water the flower yourself. And touch things around the farm: the kites, the trees, the birds. There are eight secrets.", tab: "demo", go: () => { void setMode("garden"); void setWorld({ soil: soil(70) }); } },
];

/** Naweerah shows the whole project in about a minute. Only with the pretend plant. */
export default function Tour({ show, onEnd }: { show: (tab: Tab | null) => void; onEnd: () => void }) {
  const [at, setAt] = useState(-1);
  const begun = useRef(false);
  const next = useRef<HTMLButtonElement>(null);
  const go = (i: number) => {
    if (i >= STOPS.length) return onEnd();
    setAt(i);
    show(STOPS[i].tab);
    STOPS[i].go?.();
    next.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (begun.current) return;
    begun.current = true;
    freshDemo();                               // no old rest time that would refuse the watering
    go(0);
  });
  const end = () => { if (getState().status?.source === "sim") void setWorld({ broken: false }); onEnd(); };
  const stop = STOPS[Math.max(0, at)];
  return <section className={stop.tab ? "tour shifted" : "tour"} aria-label="Tour">
    <div aria-live="polite"><b>{stop.title}</b><p>{stop.text}</p></div>
    <footer><span aria-label={`Step ${at + 1} of ${STOPS.length}`}>{STOPS.map((_, i) => <i key={i} className={i === at ? "on" : ""} />)}</span>
      {at < STOPS.length - 1 && <button className="skip" onClick={end}>End tour</button>}
      <button ref={next} className="primary" onClick={() => go(at + 1)}>{at === STOPS.length - 1 ? "Start" : "Next"}</button></footer>
  </section>;
}
