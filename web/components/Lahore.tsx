"use client";
// What can be seen from the farm: the old city of Lahore to the south, a brick haveli, and kites.
// These are simple shapes inspired by Mughal buildings, not copies of one real place.
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import Touch from "./Touch";

const STONE = "#c9705a", DEEP = "#a9523f", MARBLE = "#fff6ea", BRICK = "#c97b57", WOOD = "#2f7f78", LIT = "#ffd98a";
type At = [number, number, number];

/** The pointed Mughal arch, standing on the ground line. */
function archPath<T extends THREE.Path>(p: T, w: number, h: number): T {
  const r = w / 2, s = h * 0.58;
  p.moveTo(-r, 0);
  p.lineTo(-r, s);
  p.bezierCurveTo(-r, s + (h - s) * 0.6, -r * 0.45, s + (h - s) * 0.78, 0, h);
  p.bezierCurveTo(r * 0.45, s + (h - s) * 0.78, r, s + (h - s) * 0.6, r, s);
  p.lineTo(r, 0);
  p.closePath();
  return p;
}
function Arch({ at, w, h, color, glow }: { at: At; w: number; h: number; color: string; glow?: boolean }) {
  const g = useMemo(() => new THREE.ShapeGeometry(archPath(new THREE.Shape(), w, h), 10), [w, h]);
  return <mesh geometry={g} position={at}>{glow ? <meshBasicMaterial color={color} /> : <meshToonMaterial color={color} />}</mesh>;
}

const BULB = [[0.8, 0], [0.95, 0.12], [1.03, 0.36], [1, 0.62], [0.82, 0.94], [0.52, 1.2], [0.22, 1.38], [0.07, 1.52], [0.05, 1.72], [0, 1.9]].map(([x, y]) => new THREE.Vector2(x, y));
function Dome({ at, r }: { at: At; r: number }) {
  return <group position={at} scale={r}>
    <mesh position-y={-0.14}><cylinderGeometry args={[0.82, 0.86, 0.3, 24]} /><meshToonMaterial color={MARBLE} /></mesh>
    <mesh><latheGeometry args={[BULB, 28]} /><meshToonMaterial color={MARBLE} /></mesh>
  </group>;
}
/** A little roof pavilion on posts. */
function Chhatri({ at, r }: { at: At; r: number }) {
  return <group position={at}>
    {[0, 1, 2, 3, 4, 5].map((i) => <mesh key={i} position={[Math.cos(i * 1.047) * r * 0.75, r * 0.55, Math.sin(i * 1.047) * r * 0.75]}><cylinderGeometry args={[r * 0.1, r * 0.1, r * 1.1, 6]} /><meshToonMaterial color={MARBLE} /></mesh>)}
    <mesh position-y={r * 1.15}><cylinderGeometry args={[r * 1.15, r * 1.15, r * 0.14, 16]} /><meshToonMaterial color={MARBLE} /></mesh>
    <Dome at={[0, r * 1.35, 0]} r={r * 0.82} />
  </group>;
}
function Minaret({ at, h }: { at: At; h: number }) {
  return <group position={at}>
    <mesh position-y={h / 2}><cylinderGeometry args={[0.27, 0.38, h, 8]} /><meshToonMaterial color={STONE} /></mesh>
    {[0.36, 0.68, 1].map((k) => <mesh key={k} position-y={h * k}><cylinderGeometry args={[0.46, 0.4, 0.13, 8]} /><meshToonMaterial color={k === 1 ? MARBLE : DEEP} /></mesh>)}
    <Chhatri at={[0, h + 0.06, 0]} r={0.33} />
  </group>;
}

function Mosque() {
  return <group position={[1.2, 0, -27]}>
    <mesh position-y={0.9}><boxGeometry args={[10.4, 1.8, 2]} /><meshToonMaterial color={STONE} /></mesh>
    <mesh position-y={1.84}><boxGeometry args={[10.6, 0.1, 2.2]} /><meshToonMaterial color={MARBLE} /></mesh>
    {[-4.3, -3.2, -2.1, 2.1, 3.2, 4.3].map((x) => <group key={x}><Arch at={[x, 0, 1.02]} w={0.86} h={1.5} color={MARBLE} /><Arch at={[x, 0, 1.04]} w={0.7} h={1.36} color={DEEP} /></group>)}
    <mesh position={[0, 1.4, 0.2]}><boxGeometry args={[2.7, 2.8, 2]} /><meshToonMaterial color={STONE} /></mesh>
    <Arch at={[0, 0, 1.22]} w={1.9} h={2.5} color={MARBLE} /><Arch at={[0, 0, 1.24]} w={1.6} h={2.25} color={DEEP} />
    <Dome at={[0, 3, -0.5]} r={1.25} />
    <Dome at={[-3.1, 2.1, -0.3]} r={0.95} /><Dome at={[3.1, 2.1, -0.3]} r={0.95} />
    {[-6, 6].map((x) => <Minaret key={x} at={[x, 0, 0.6]} h={5.2} />)}
  </group>;
}

/** Flat-roofed old-city houses along the horizon. */
function OldCity() {
  const houses = useMemo(() => Array.from({ length: 22 }, (_, i) => {
    const a = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1, b = Math.abs(Math.sin(i * 78.233) * 12543.123) % 1;
    const side = i % 2 ? 1 : -1, x = 1.2 + side * (8 + Math.floor(i / 2) * 1.35 + a * 0.4);
    return { x, z: -28 + b * 2, w: 1.1 + a * 0.6, h: 1 + b * 1.5, c: ["#d99b78", "#e3b591", "#c98467", "#ecd0ac"][i % 4], roof: i % 5 === 2 };
  }), []);
  return <>{houses.map((h, i) => <group key={i} position={[h.x, 0, h.z]}>
    <mesh position-y={h.h / 2}><boxGeometry args={[h.w, h.h, 1]} /><meshToonMaterial color={h.c} /></mesh>
    <mesh position-y={h.h}><boxGeometry args={[h.w + 0.1, 0.09, 1.1]} /><meshToonMaterial color="#f6e3c8" /></mesh>
    {[-0.25, 0.25].map((x) => <Arch key={x} at={[x * h.w, h.h * 0.5, 0.52]} w={0.24} h={0.42} color="#7d4a3b" />)}
    {h.roof && <Chhatri at={[0, h.h, 0]} r={0.3} />}
  </group>)}</>;
}

/** The farmhouse: old brick, a carved wooden balcony and teal shutters. */
function Haveli({ night }: { night: boolean }) {
  const pane = night ? LIT : WOOD;                    // someone is home
  return <group position={[-6.5, 0, -14]} rotation-y={0.42}>
    <mesh position-y={1.15}><boxGeometry args={[3.2, 2.3, 2.6]} /><meshToonMaterial color={BRICK} /></mesh>
    {[1.1, 2.3].map((y) => <mesh key={y} position-y={y}><boxGeometry args={[3.36, 0.1, 2.76]} /><meshToonMaterial color="#f6e3c8" /></mesh>)}
    {[-1.5, -0.9, -0.3, 0.3, 0.9, 1.5].map((x) => <mesh key={x} position={[x, 2.45, 1.28]}><boxGeometry args={[0.36, 0.24, 0.1]} /><meshToonMaterial color={BRICK} /></mesh>)}
    <Arch at={[0, 0, 1.32]} w={0.95} h={1.02} color={MARBLE} /><Arch at={[0, 0, 1.34]} w={0.76} h={0.9} color={WOOD} />
    {[-1.08, 1.08].map((x) => <group key={x}>
      <Arch at={[x, 0.3, 1.32]} w={0.56} h={0.68} color={MARBLE} /><Arch at={[x, 0.34, 1.34]} w={0.42} h={0.56} color={pane} glow={night} />
      <Arch at={[x, 1.35, 1.32]} w={0.56} h={0.78} color={MARBLE} /><Arch at={[x, 1.39, 1.34]} w={0.42} h={0.66} color={pane} glow={night} />
    </group>)}
    <group position={[0, 1.28, 1.52]}>
      <mesh position-y={0.12}><boxGeometry args={[0.98, 0.24, 0.46]} /><meshToonMaterial color="#8d5638" /></mesh>
      {[-0.44, -0.15, 0.15, 0.44].map((x) => <mesh key={x} position={[x, 0.46, 0.19]}><boxGeometry args={[0.06, 0.5, 0.06]} /><meshToonMaterial color="#8d5638" /></mesh>)}
      <mesh position-y={0.74}><boxGeometry args={[1.1, 0.08, 0.58]} /><meshToonMaterial color="#8d5638" /></mesh>
    </group>
    <Chhatri at={[-1.1, 2.35, -0.5]} r={0.36} />
  </group>;
}

/** An old-city gate beside the fields. */
function Gate() {
  const wall = useMemo(() => {
    const s = new THREE.Shape([[-1.5, 0], [1.5, 0], [1.5, 2.9], [-1.5, 2.9]].map(([x, y]) => new THREE.Vector2(x, y)));
    s.holes.push(archPath(new THREE.Path(), 1.5, 2.15));
    return new THREE.ExtrudeGeometry(s, { depth: 0.9, bevelEnabled: false });
  }, []);
  return <group position={[8.4, 0, -16]} rotation-y={-0.35}>
    <mesh geometry={wall} position-z={-0.45}><meshToonMaterial color={STONE} /></mesh>
    <mesh position-y={2.95}><boxGeometry args={[3.2, 0.12, 1.1]} /><meshToonMaterial color={MARBLE} /></mesh>
    {[-1.75, 1.75].map((x) => <group key={x} position-x={x}>
      <mesh position-y={1.6}><cylinderGeometry args={[0.42, 0.5, 3.2, 8]} /><meshToonMaterial color={DEEP} /></mesh>
      <Chhatri at={[0, 3.2, 0]} r={0.42} />
    </group>)}
    {[-0.5, 0, 0.5].map((x) => <Dome key={x} at={[x * 1.5, 3.15, 0]} r={0.24} />)}
  </group>;
}

const KITES: { at: At; size: number; a: string; b: string }[] = [
  { at: [-5.2, 5.1, -13], size: 0.5, a: "#e8476a", b: "#ffd257" },
  { at: [1.5, 5.9, -17], size: 0.55, a: "#2f9fa0", b: "#fff6ea" },
  { at: [4.4, 4.7, -13], size: 0.42, a: "#ffb02e", b: "#d8434f" },
  { at: [-1.6, 6.9, -20], size: 0.5, a: "#8a5fd0", b: "#ffd257" },
  { at: [7.6, 6.4, -18], size: 0.55, a: "#e8476a", b: "#fff6ea" },
];
/** Patang: the square paper kites of Lahore, two colours and a small tail. */
function Kites({ calm }: { calm: boolean }) {
  const group = useRef<THREE.Group>(null);
  const cut = useRef<number[]>([]);                  // when each kite's string was cut
  const now = useRef(0);
  const parts = useMemo(() => {
    const tri = (...p: number[][]) => new THREE.ShapeGeometry(new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y))));
    return { left: tri([0, 0.8], [-0.8, 0], [0, -0.8]), right: tri([0, 0.8], [0, -0.8], [0.8, 0]), tail: tri([0, -0.72], [-0.24, -1.12], [0.24, -1.12]) };
  }, []);
  useFrame(({ clock }) => {
    const t = now.current = clock.elapsedTime;
    if (calm) return;
    group.current?.children.forEach((k, i) => {
      const [x, y, z] = KITES[i].at, age = t - (cut.current[i] ?? -99);
      if (age < 9) {                                  // it tumbles away, then a new one goes up
        const up = Math.max(0, age - 6) / 3;
        if (age < 6) { k.position.set(x + age * 1.1 + Math.sin(age * 3) * 0.5, y + 0.5 - age * age * 0.2, z); k.rotation.set(0.15, age * 1.5, Math.sin(age * 4) * 1.2); }
        else { k.position.set(x, 2 + (y - 2) * up, z); k.rotation.set(0.15, 0, 0); }
        return;
      }
      k.position.set(x + Math.sin(t * 0.35 + i * 2) * 0.8, y + Math.sin(t * 0.6 + i * 1.3) * 0.35, z);
      k.rotation.set(0.15, Math.sin(t * 0.5 + i) * 0.3, Math.sin(t * 0.9 + i * 1.7) * 0.28);
    });
  });
  return <group ref={group}>{KITES.map((k, i) => <group key={i} position={k.at} scale={k.size}><Touch id="kite" onTouch={() => { cut.current[i] = now.current; }}>
    <mesh><circleGeometry args={[1.25, 12]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} /></mesh>
    <mesh geometry={parts.left}><meshBasicMaterial color={k.a} side={THREE.DoubleSide} fog={false} /></mesh>
    <mesh geometry={parts.right}><meshBasicMaterial color={k.b} side={THREE.DoubleSide} fog={false} /></mesh>
    <mesh geometry={parts.tail}><meshBasicMaterial color={k.a} side={THREE.DoubleSide} fog={false} /></mesh>
  </Touch></group>)}</group>;
}

export default function Lahore({ calm, night }: { calm: boolean; night: boolean }) {
  return <><Mosque /><OldCity /><Touch id="haveli"><Haveli night={night} /></Touch><Touch id="gate"><Gate /></Touch>{!night && <Kites calm={calm} />}</>;
}
