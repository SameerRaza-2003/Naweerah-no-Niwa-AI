"use client";
import { Droplet, Flower2, Settings as Gear, Sprout, Square, Unplug, Usb, Volume2, VolumeX, Wheat } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { playTap, preloadSounds, setVolume, startSound } from "@/lib/sounds";
import { connect, connectArduino, greet, maxRun, ONLINE_DEMO, setState, requestWater, setMode, setPlay, stopPump, useStation, type Mode } from "@/lib/station";
import { usbPossible } from "@/lib/usb";
import Panel, { TABS, type Tab } from "./Panel";
import Tour from "./Tour";
import Words, { PlantWords } from "./Words";

const Scene = dynamic(() => import("./Scene"), { ssr: false });

type Settings = { volume: number; muted: boolean; calm: boolean; flat: boolean };
const KEY = "naweerah-settings";
function loadSettings(): Settings {
  const base = { volume: 0.7, muted: false, calm: window.matchMedia("(prefers-reduced-motion: reduce)").matches, flat: false };
  try { return { ...base, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return base; }
}

export default function Farm() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [entered, setEntered] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<Tab | null>(null);
  const [menu, setMenu] = useState(false);
  const [tour, setTour] = useState(false);
  const mode = useStation((s) => s.mode);
  const stage = useStation((s) => s.stage);
  const playing = useStation((s) => s.connected && s.status?.source === "sim");
  useEffect(() => { if (!playing) setTab((t) => (t === "demo" ? null : t)); }, [playing]);
  const { shown, veil } = useChangeOfScene(mode, entered && !settings?.calm);

  useEffect(() => { setSettings(loadSettings()); preloadSounds(); return connect(); }, []);
  useBelowTheCorner(entered);
  useEffect(() => {
    if (!settings) return;
    setVolume(settings.volume, settings.muted);
    try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private window */ }
  }, [settings]);
  const onLoaded = useCallback(() => setLoaded(true), []);
  const onPlant = useCallback(() => { playTap(); setTab("live"); }, []);
  if (!settings) return null;

  const change = (c: Partial<Settings>) => setSettings({ ...settings, ...c });
  const awake = loaded || settings.flat;
  const enter = (guided = false) => {
    startSound();
    setVolume(settings.volume, settings.muted);
    setEntered(true);
    setState({ entered: true });
    if (guided) return setTour(true);
    if (ONLINE_DEMO && window.innerWidth > 900) setTab("demo");
    greet();
  };

  return <main className={settings.calm ? "farm calm" : "farm"}>
    <div className="world">{settings.flat ? <Flat ready={entered} rice={shown === "rice"} /> : <Scene mode={shown} stage={stage} panel={tab !== null} calm={settings.calm} ready={entered} onLoaded={onLoaded} onPlant={onPlant} />}</div>
    <div className={veil ? "veil on" : "veil"} aria-hidden />

    {!entered ? <div className="welcome">
      <div className="card">
        <div className="corner"><b>Naweerah no Niwa</b>Naweerah's Garden</div>
        <p className="script" lang="ur" dir="rtl">نویرہ</p>
        <h1>Naweerah</h1>
        <p className="meaning">a name from Arabic, meaning <b>flower petal</b></p>
        <p className="what"><Sprout aria-hidden />AI Smart Irrigation</p>
        <p className="story">A little north of Androon Lahore, where the rooftops end and the kites drift out over the fields, there is a small farm with one dearly loved flower. Naweerah watches its soil, its air and its light. Two small AI advisors help her decide when it is thirsty.</p>
        <div className="begin"><button className="primary" onClick={() => enter()} disabled={!awake}>{awake ? "Say hello" : "Waking her up"}</button>
          {ONLINE_DEMO && awake && <button className="second" onClick={() => enter(true)}>Show me around</button>}</div>
        <small>She speaks Japanese. You can mute her at any time.</small>
      </div>
    </div> : <>
      <header>
        <div className="brand"><p className="script" lang="ur" dir="rtl" aria-hidden>نویرہ</p><div><b>Naweerah</b><p className="meaning">flower petal</p></div><p className="place">A {mode === "rice" ? "rice field" : "farm"} north of Androon Lahore</p><Link /><DemoSwitch onStart={() => setTab("demo")} />{ONLINE_DEMO && usbPossible() && <ArduinoButton />}</div>
        <div className="tools">
          <button onClick={() => change({ muted: !settings.muted })} aria-pressed={settings.muted} aria-label={settings.muted ? "Turn sound on" : "Mute"}>{settings.muted ? <VolumeX /> : <Volume2 />}</button>
          <button onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label="Settings"><Gear /></button>
          {menu && <div className="menu">
            <label>Volume<input type="range" min={0} max={1} step={0.05} value={settings.volume} onChange={(e) => change({ volume: +e.target.value, muted: false })} onPointerUp={playTap} /></label>
            <label><input type="checkbox" checked={settings.calm} onChange={(e) => change({ calm: e.target.checked })} /> Less motion</label>
            <label><input type="checkbox" checked={settings.flat} onChange={(e) => change({ flat: e.target.checked })} /> Simple 2D view</label>
            {playing && !tour && <button className="soft" onClick={() => { setMenu(false); playTap(); setTour(true); }}>Take the tour</button>}
          </div>}
        </div>
      </header>
      <ModeSwitch mode={mode} />
      <nav aria-label="Panels">{TABS.filter((t) => t.id !== "demo" || playing).map(({ id, Icon, name }) => <button key={id} aria-pressed={tab === id} onClick={() => { playTap(); setTab(tab === id ? null : id); }}><Icon aria-hidden />{name}</button>)}</nav>
      {tab && <Panel tab={tab} onClose={() => setTab(null)} />}
      {tour && <Tour show={setTab} onEnd={() => setTour(false)} />}
      <Controls shifted={tab !== null} />
    </>}
  </main>;
}

/** Only offered while the real Arduino is away. */
function DemoSwitch({ onStart }: { onStart: () => void }) {
  const on = useStation((s) => s.status?.source === "sim");
  const offer = useStation((s) => s.connected && Boolean(s.status?.can_switch_demo && (s.status.source === "sim" || !s.status.online)));
  if (!offer) return null;
  return <label className="demo-switch"><span>Demo mode</span>
    <input type="checkbox" role="switch" checked={on} onChange={async (e) => { const want = e.target.checked; playTap(); if (await setPlay(want) && want) onStart(); }} /></label>;
}

/** Online version only: an Arduino plugged into this computer, used straight from the browser. */
function ArduinoButton() {
  const real = useStation((s) => s.status?.source === "real");
  return <button className="usb" onClick={() => { playTap(); void (real ? setPlay(true) : connectArduino()); }}>
    {real ? <><Unplug aria-hidden />Back to the demo plant</> : <><Usb aria-hidden />Connect Arduino</>}</button>;
}

/** On narrow screens the garden and rice field card sits under the corner card, however tall that card is. */
function useBelowTheCorner(entered: boolean) {
  useEffect(() => {
    const corner = document.querySelector(".brand");
    if (!corner) return;
    const place = () => document.documentElement.style.setProperty("--corner-bottom", `${Math.round(corner.getBoundingClientRect().bottom)}px`);
    const watch = new ResizeObserver(place);
    watch.observe(corner);
    place();
    return () => watch.disconnect();
  }, [entered]);
}

/** Covers the world for a moment, so one field never flickers into the other. */
function useChangeOfScene(mode: Mode, gently: boolean) {
  const [shown, setShown] = useState(mode);
  const [veil, setVeil] = useState(false);
  useEffect(() => {
    if (mode === shown) {
      const id = setTimeout(() => setVeil(false), 120);      // let the new field draw once first
      return () => clearTimeout(id);
    }
    if (gently) setVeil(true);
    const id = setTimeout(() => setShown(mode), gently ? 380 : 0);
    return () => clearTimeout(id);
  }, [mode, shown, gently]);
  return { shown, veil };
}

const MODES = [
  { id: "garden", Icon: Flower2, name: "Garden", how: "AI Advisor" },
  { id: "rice", Icon: Wheat, name: "Rice field", how: "Decision tree" },
] as const;
function ModeSwitch({ mode }: { mode: Mode }) {
  return <div className={`modes ${mode}`} role="group" aria-label="Who gives the advice">
    {MODES.map(({ id, Icon, name, how }) => <button key={id} aria-pressed={mode === id} onClick={() => { if (id !== mode) { playTap(); void setMode(id); } }}>
      <Icon aria-hidden /><span><b>{name}</b>{how}</span></button>)}
  </div>;
}

function Link() {
  const connected = useStation((s) => s.connected);
  const status = useStation((s) => s.status);
  const online = connected && status?.online;
  if (online && status.source === "sim") return null;          // the pretend plant: Connect Arduino already says so
  const text = !connected ? "Plant station is not running" : !online ? "Arduino not connected" : "Live from the Arduino";
  return <span className={online ? "link on" : "link"}>{text}</span>;
}

function Controls({ shifted }: { shifted: boolean }) {
  const s = useStation((x) => x.status);
  const connected = useStation((x) => x.connected);
  const receivedAt = useStation((x) => x.receivedAt);
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 250); return () => clearInterval(id); }, []);
  const live = connected && Boolean(s?.online);
  const since = (performance.now() - receivedAt) / 1000;
  const on = live && s!.pump_on;
  const rest = live ? Math.max(0, Math.ceil(s!.cooldown_left - since)) : 0;
  const longest = maxRun(s);
  const seconds = on ? Math.min(longest, s!.pump_seconds + since) : 0;
  return <div className={shifted ? "controls shifted" : "controls"}>
    <button className="primary" onClick={() => void requestWater()} disabled={on || !live}>
      <Droplet aria-hidden />{on ? `${s!.practice ? "Practice run" : "Watering"} ${seconds.toFixed(0)} s` : rest ? `Resting ${Math.floor(rest / 60)}:${String(rest % 60).padStart(2, "0")}` : "Water now"}
      {on && <i style={{ width: `${(seconds / longest) * 100}%` }} />}
    </button>
    <button className="stop" onClick={() => void stopPump()}><Square aria-hidden />Stop</button>
  </div>;
}

/** For slow computers: a still picture of the farm with her words on top. */
function Flat({ ready, rice }: { ready: boolean; rice: boolean }) {
  return <div className={rice ? "flat rice" : "flat"}>{ready && <><Words /><PlantWords /></>}</div>;
}
