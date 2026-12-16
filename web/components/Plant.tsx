"use client";
// The subject plant: a potted flower, or potted rice, with a face that feels what the sensors feel.
import { Html, useCursor } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { currentFace, getState, pumping, useStation } from "@/lib/station";
import { growth, makeBlade, makeEar } from "./RiceField";
import { PlantWords } from "./Words";

export const PLANT_AT = new THREE.Vector3(0.78, 0, 0.1);
const { damp, clamp } = THREE.MathUtils;
const color = (hex: string) => new THREE.Color(hex);
const leafTint = new THREE.Color();
const TINT = { fresh: color("#5cc25a"), tired: color("#b9ad57"), pink: color("#ff9ec4"), pale: color("#d9b3a2"), wet: color("#4f3222"), dry: color("#b08a63") };

function makeLeaf() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.13, 0.06, 0.16, 0.25, 0, 0.42);
  s.bezierCurveTo(-0.16, 0.25, -0.13, 0.06, 0, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 2, curveSegments: 10 });
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - p.getY(i) ** 2 * 0.75 + Math.abs(p.getX(i)) * 0.35);
  g.computeVertexNormals();
  return g;
}
function makePetal() {
  const g = new THREE.SphereGeometry(0.1, 16, 12);
  g.scale(0.85, 1.15, 0.3); g.translate(0, 0.14, 0);
  return g;
}
const makePot = () => new THREE.LatheGeometry(
  [[0, 0], [0.23, 0], [0.26, 0.03], [0.35, 0.42], [0.39, 0.42], [0.4, 0.45], [0.4, 0.53], [0.37, 0.55], [0.34, 0.53], [0.33, 0.48]]
    .map(([x, y]) => new THREE.Vector2(x, y)), 40);

/** Where the leaves of the potted rice stand, how far they lean, and which of them carry grain. */
const TUFT = Array.from({ length: 34 }, (_, i) => {
  const out = Math.sqrt(i / 34);
  return { turn: i * 2.4, out: out * 0.1, lean: 0.06 + out * 0.4, size: 0.86 + ((i * 7) % 10) * 0.028, ear: i % 4 === 1 };
});

type Refs = React.RefObject<(THREE.Group | null)[]>;

export default function Plant({ ready, onOpen, calm, rice }: { ready: boolean; onOpen: () => void; calm: boolean; rice: number }) {
  const root = useRef<THREE.Group>(null);
  const stems = useRef<(THREE.Group | null)[]>([]);
  const leaves = useRef<(THREE.Group | null)[]>([]);
  const bloom = useRef<THREE.Group>(null);
  const leafMat = useMemo(() => new THREE.MeshToonMaterial({ color: "#5cc25a", side: THREE.DoubleSide }), []);
  const petalMat = useMemo(() => new THREE.MeshToonMaterial({ color: "#ff9ec4" }), []);
  const soilMat = useMemo(() => new THREE.MeshToonMaterial({ color: "#7a5238" }), []);
  const leaf = useMemo(makeLeaf, []);
  const petal = useMemo(makePetal, []);
  const pot = useMemo(makePot, []);
  const tuft = useRef<(THREE.Group | null)[]>([]);
  const pool = useRef<THREE.Mesh>(null);
  const blade = useMemo(() => makeBlade(0.75, 0.03, 7), []);
  const ear = useMemo(() => makeEar(11), []);
  const feel = useRef({ droop: 0, wet: 0.5 });
  const [hover, setHover] = useState(false);
  useCursor(hover);
  const face = useStation(currentFace);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05), t = clock.elapsedTime;
    const s = getState(), f = currentFace(s), on = pumping(s), q = feel.current;
    const soil = s.status?.reading_ok && s.status.reading ? s.status.reading.soil : 600;
    let droop = s.preview ? (f === "dry" ? 1 : f === "hot" ? 0.5 : 0) : clamp((soil - 650) / 250, 0, 1);
    if (on) droop *= 0.35;
    if (f === "dark") droop = Math.max(droop, 0.25);
    const wet = s.preview ? (f === "dry" ? 0 : f === "wet" || on ? 1 : 0.5) : clamp((1009 - soil) / 579, 0, 1);
    q.droop = damp(q.droop, droop, 1.6, dt);
    q.wet = damp(q.wet, wet, 1.6, dt);

    const sway = calm ? 0 : Math.sin(t * 1.3) * 0.035 + (on ? Math.sin(t * 7) * 0.03 : 0);
    stems.current.forEach((g, i) => { if (g) { g.rotation.z = sway - q.droop * (0.1 + i * 0.22); g.rotation.x = q.droop * 0.12 * i; } });
    leaves.current.forEach((g, i) => { if (g) g.rotation.x = 0.85 + q.droop * 1.3 + (calm ? 0 : Math.sin(t * 1.7 + i) * 0.04); });
    tuft.current.forEach((g, i) => {
      if (g) g.rotation.x = TUFT[i].lean + q.droop * (0.35 + TUFT[i].out * 5) + (calm ? 0 : Math.sin(t * 1.4 + i * 0.7) * 0.025 + (on ? Math.sin(t * 7 + i) * 0.02 : 0));
    });
    if (pool.current) { pool.current.position.y = 0.46 + q.wet * 0.055; pool.current.visible = q.wet > 0.25; }      // no standing water on dry soil
    leafMat.color.lerpColors(rice ? leafTint.set(growth(rice).leaf) : TINT.fresh, TINT.tired, q.droop);
    petalMat.color.lerpColors(TINT.pink, TINT.pale, q.droop * 0.8);
    soilMat.color.lerpColors(TINT.dry, TINT.wet, q.wet);
    if (bloom.current) {
      bloom.current.scale.setScalar(damp(bloom.current.scale.x, f === "dark" ? 0.6 : 1 - q.droop * 0.25, 3, dt));
      if (!calm) bloom.current.rotation.y = Math.sin(t * 0.8) * 0.12;
    }
    const shiver = f === "cold" && !calm ? Math.sin(t * 45) * 0.008 : 0;
    const bounce = calm ? 0 : on || f === "happy" || f === "wink" ? Math.abs(Math.sin(t * (on ? 5 : 2.2))) * 0.03 : 0;
    const k = hover ? 1.04 : 1;
    root.current!.position.set(PLANT_AT.x + shiver, 0.3 + bounce, PLANT_AT.z);
    root.current!.scale.set(k * (1 + bounce * 0.4), k * (1 - bounce * 0.4), k);
  });

  return <>
    <group position={PLANT_AT}>
      <mesh position-y={0.15} castShadow receiveShadow><cylinderGeometry args={[0.52, 0.56, 0.3, 28]} /><meshToonMaterial color="#b67f51" /></mesh>
      <mesh position-y={0.302} rotation-x={-Math.PI / 2} receiveShadow><circleGeometry args={[0.5, 28]} /><meshToonMaterial color="#e6bd8c" /></mesh>
      {[0.16, 0.3, 0.41].map((r) => <mesh key={r} position-y={0.306} rotation-x={-Math.PI / 2}><ringGeometry args={[r, r + 0.012, 32]} /><meshBasicMaterial color="#c99a68" /></mesh>)}
    </group>
    <group ref={root} onClick={(e) => { e.stopPropagation(); onOpen(); }}
      onPointerOver={(e) => { e.stopPropagation(); setHover(true); }} onPointerOut={() => setHover(false)}>
      <mesh geometry={pot} castShadow receiveShadow><meshToonMaterial color={rice ? "#4fa9a6" : "#ee8f67"} side={THREE.DoubleSide} /></mesh>
      <mesh position-y={0.5} rotation-x={-Math.PI / 2} material={soilMat} receiveShadow><circleGeometry args={[0.345, 32]} /></mesh>
      {ready && <Html center position={[0.12, 1.2, 0]} zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
        <div style={{ transform: "translateY(-50%)", paddingBottom: 12 }}><PlantWords /></div>
      </Html>}
      <PotFace face={face} calm={calm} />
      {rice > 0 ? <>
        <mesh ref={pool} position-y={0.5} rotation-x={-Math.PI / 2}><circleGeometry args={[0.34, 32]} /><meshBasicMaterial color="#bfe6ee" transparent opacity={0.62} /></mesh>
        <group position-y={0.48} scale={0.62 + growth(rice).height * 0.85}>{TUFT.map((b, i) => <group key={i} rotation-y={b.turn}>
          <group ref={(g) => { tuft.current[i] = g; }} position-z={b.out} scale={b.size * 0.78}>
            <mesh geometry={blade} material={leafMat} castShadow />
            {b.ear && growth(rice).grain > 0 && <mesh geometry={ear} position={[0, 0.74, 0.28]} castShadow><meshToonMaterial color="#f0c453" /></mesh>}
          </group>
        </group>)}</group>
      </> : <group position-y={0.49}>
        <Stem index={0} stems={stems} mat={leafMat}>
          <Leaves at={0.08} turn={0.5} refs={leaves} from={0} geo={leaf} mat={leafMat} size={1.1} />
          <Stem index={1} stems={stems} mat={leafMat}>
            <Leaves at={0.06} turn={1.5} refs={leaves} from={3} geo={leaf} mat={leafMat} size={0.85} />
            <Stem index={2} stems={stems} mat={leafMat}>
              <group ref={bloom} position-y={0.24} rotation-x={0.25}>
                {Array.from({ length: 6 }, (_, i) => <mesh key={i} geometry={petal} material={petalMat} castShadow rotation-z={(i / 6) * Math.PI * 2} />)}
                <mesh position-z={0.03} castShadow><sphereGeometry args={[0.075, 20, 14]} /><meshToonMaterial color="#ffd257" /></mesh>
              </group>
            </Stem>
          </Stem>
        </Stem>
      </group>}
    </group>
  </>;
}

function Stem({ index, stems, mat, children }: { index: number; stems: Refs; mat: THREE.Material; children: React.ReactNode }) {
  return <group position-y={index ? 0.2 : 0} ref={(g) => { stems.current[index] = g; }}>
    <mesh position-y={0.1} material={mat} castShadow><cylinderGeometry args={[0.024 - index * 0.003, 0.028 - index * 0.003, 0.22, 10]} /></mesh>
    {children}
  </group>;
}

function Leaves({ at, turn, refs, from, geo, mat, size }: { at: number; turn: number; refs: Refs; from: number; geo: THREE.BufferGeometry; mat: THREE.Material; size: number }) {
  return <>{[0, 1, 2].map((i) => (
    <group key={i} position-y={at} rotation-y={turn + (i / 3) * Math.PI * 2}>
      <group ref={(g) => { refs.current[from + i] = g; }} scale={size}><mesh geometry={geo} material={mat} castShadow /></group>
    </group>))}</>;
}

function Ink() { return <meshBasicMaterial color="#4b2a24" />; }

function PotFace({ face, calm }: { face: string; calm: boolean }) {
  const mouth = useRef<THREE.Mesh>(null);
  const talking = useStation((s) => s.thanking);
  useFrame(({ clock }) => mouth.current?.scale.setY(talking && !calm ? 0.75 + Math.sin(clock.elapsedTime * 22) * 0.5 : 0.9));
  const closed = face === "wink" ? "up" : face === "dark" ? "down" : null;
  const sad = ["dry", "hot", "cold", "error", "offline"].includes(face);
  const open = talking || face === "watering" || face === "boot";
  return <group position={[0, 0.25, 0.32]} rotation-x={-0.2} scale={1.35}>
    {[-1, 1].map((d) => <group key={d} position={[d * 0.095, 0.03, -0.012]} rotation-y={d * 0.35}>
      {face === "error" ? [0.8, -0.8].map((r) => <mesh key={r} rotation-z={r}><boxGeometry args={[0.07, 0.014, 0.01]} /><Ink /></mesh>)
        : closed ? <mesh rotation-z={closed === "up" ? 0 : Math.PI} position-y={closed === "up" ? -0.012 : 0.02}><torusGeometry args={[0.03, 0.008, 8, 20, Math.PI]} /><Ink /></mesh>
        : <><mesh scale={[0.85, 1.1, 0.35]}><sphereGeometry args={[0.034, 18, 14]} /><Ink /></mesh>
          <mesh position={[-0.009, 0.013, 0.013]}><sphereGeometry args={[0.0105, 10, 8]} /><meshBasicMaterial color="#ffffff" /></mesh></>}
      <mesh position={[d * 0.04, -0.05, 0]} scale={[1.3, 0.75, 0.15]}><sphereGeometry args={[0.025, 14, 10]} /><meshBasicMaterial color="#ff5f7e" transparent opacity={0.6} /></mesh>
    </group>)}
    {open ? <mesh ref={mouth} position={[0, -0.03, 0.005]} scale={[1, 0.9, 0.3]}><sphereGeometry args={[0.025, 16, 12]} /><meshBasicMaterial color="#b23c4b" /></mesh>
      : sad ? <mesh position={[0, -0.045, 0.004]}><torusGeometry args={[0.022, 0.0065, 8, 18, Math.PI]} /><Ink /></mesh>
      : [-1, 1].map((d) => <mesh key={d} position={[d * 0.016, -0.022, 0.004]} rotation-z={Math.PI}><torusGeometry args={[0.016, 0.006, 8, 16, Math.PI]} /><Ink /></mesh>)}
  </group>;
}
