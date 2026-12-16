"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { MOODS } from "@/lib/moods";
import { playFace, playPop, setVolume, startSound } from "@/lib/sounds";
import { connect, currentFace, getState, requestWater, stopPump, useStation } from "@/lib/station";
import Panel, { TABS, type Tab } from "./Panel";

const Scene = dynamic(() => import("./Scene"), { ssr: false });

type Settings = { volume: number; muted: boolean; calm: boolean; flat: boolean };
const KEY = "naweerah-settings";
function loadSettings(): Settings {
  const base = { volume: 0.6, muted: false, calm: window.matchMedia("(prefers-reduced-motion: reduce)").matches, flat: false };
  try { return { ...base, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return base; }
}

export default function Farm() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [entered, setEntered] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<Tab | null>(null);
  const [menu, setMenu] = useState(false);

  useEffect(() => { setSettings(loadSettings()); return connect(); }, []);
  useEffect(() => {
    if (!settings) return;
    setVolume(settings.volume, settings.muted);
    try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private window */ }
  }, [settings]);
  const onLoaded = useCallback(() => setLoaded(true), []);
  const onPlant = useCallback(() => { playPop(); setTab("live"); }, []);
  if (!settings) return null;

  const change = (c: Partial<Settings>) => setSettings({ ...settings, ...c });
  const enter = () => {
    startSound();
    setVolume(settings.volume, settings.muted);
    setEntered(true);
    playFace(currentFace(getState()) === "offline" ? "offline" : "boot", true);
  };

  return <main className={settings.calm ? "farm calm" : "farm"}>
    <div className="world">{settings.flat ? <Flat ready={entered} /> : <Scene panel={tab !== null} calm={settings.calm} ready={entered} onLoaded={onLoaded} onPlant={onPlant} />}</div>

    {!entered ? <div className="welcome">
      <div className="card">
        <p className="eyebrow">Smart irrigation helper</p>
        <h1>Naweerah</h1>
        <p>A little catgirl who looks after one very important plant.</p>
        <button className="primary" onClick={enter} disabled={!loaded && !settings.flat}>{loaded || settings.flat ? "Say hi to Naweerah 🐾" : "Waking her up..."}</button>
        <small>Turns on her voice. You can mute her any time.</small>
      </div>
    </div> : <>
      <header><div className="brand"><b>Naweerah</b><Link /></div>
        <div className="tools">
          <button onClick={() => change({ muted: !settings.muted })} aria-pressed={settings.muted} aria-label={settings.muted ? "Turn sound on" : "Mute"}>{settings.muted ? "🔇" : "🔊"}</button>
          <button onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label="Settings">⚙️</button>
          {menu && <div className="menu">
            <label>Volume<input type="range" min={0} max={1} step={0.05} value={settings.volume} onChange={(e) => change({ volume: +e.target.value, muted: false })} onPointerUp={() => playFace("wink", true)} /></label>
            <label><input type="checkbox" checked={settings.calm} onChange={(e) => change({ calm: e.target.checked })} /> Less motion</label>
            <label><input type="checkbox" checked={settings.flat} onChange={(e) => change({ flat: e.target.checked })} /> Simple 2D view</label>
          </div>}
        </div>
      </header>
      <nav aria-label="Panels">{TABS.map((t) => <button key={t.id} aria-pressed={tab === t.id} onClick={() => { playPop(); setTab(tab === t.id ? null : t.id); }}><span aria-hidden>{t.icon}</span>{t.name}</button>)}</nav>
      {tab && <Panel tab={tab} onClose={() => setTab(null)} />}
      <Controls shifted={tab !== null} />
    </>}
  </main>;
}

function Link() {
  const connected = useStation((s) => s.connected);
  const status = useStation((s) => s.status);
  const online = connected && status?.online;
  const text = !connected ? "Plant station is not running" : !online ? "Arduino not connected" : status.source === "sim" ? "Pretend Arduino" : "Live from the Arduino";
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
  const seconds = on ? Math.min(10, s!.pump_seconds + since) : 0;
  return <div className={shifted ? "controls shifted" : "controls"}>
    <button className="primary" onClick={() => void requestWater()} disabled={on || !live}>
      {on ? `Watering... ${seconds.toFixed(0)} s` : rest ? `Resting ${Math.floor(rest / 60)}:${String(rest % 60).padStart(2, "0")}` : "Water now 💧"}
      {on && <i style={{ width: `${seconds * 10}%` }} />}
    </button>
    <button className="stop" onClick={() => void stopPump()}>STOP</button>
  </div>;
}

/** For slow computers: a still picture of the farm with her words on top. */
function Flat({ ready }: { ready: boolean }) {
  const mood = MOODS[useStation(currentFace)];
  const notice = useStation((s) => s.notice);
  return <div className="flat">{ready && <div className="bubble" role="status"><strong>{notice ? "Nya!" : mood.says} <span aria-hidden>{mood.emote}</span></strong><span>{notice ?? mood.plain}</span></div>}</div>;
}
