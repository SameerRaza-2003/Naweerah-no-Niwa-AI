"use client";
// Small living things around the farm. Day or night comes from the real light sensor.
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";

/** Pigeons over the old city, turning together the way Lahore's rooftop flocks do. */
const BIRDS = 22;
function Pigeons() {
  const wings = useRef<THREE.InstancedMesh>(null);
  const bodies = useRef<THREE.InstancedMesh>(null);
  const o = useMemo(() => new THREE.Object3D(), []);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const wing = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0.13, 0, 0, -0.1, 0.42, 0, -0.08], 3));
    return g;
  }, []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    for (let i = 0; i < BIRDS; i++) {
      const a = t * 0.32 - (i % 11) * 0.055 - Math.floor(i / 11) * 0.03, far = Math.sin(i * 12.9);
      o.position.set(1 + Math.cos(a) * (6.5 + far * 1.1), 6.1 + Math.sin(a * 2) * 0.5 + Math.cos(i * 7.7) * 0.5, -21 + Math.sin(a) * (3 + far * 0.6));
      o.rotation.set(0, -a, -0.35);
      o.scale.setScalar(0.62);
      o.updateMatrix();
      bodies.current!.setMatrixAt(i, o.matrix);
      const glide = Math.sin(t * 0.7 + i) > 0.55 ? 0.12 : 1;          // they flap, then glide
      const flap = 0.2 + Math.sin(t * 15 + i * 1.9) * 0.75 * glide;
      for (const side of [0, 1]) {
        m.makeRotationZ(side ? -flap : flap);
        if (side) m.scale(MIRROR);
        wings.current!.setMatrixAt(i * 2 + side, m.premultiply(o.matrix));
      }
    }
    wings.current!.instanceMatrix.needsUpdate = bodies.current!.instanceMatrix.needsUpdate = true;
  });
  return <>
    <instancedMesh ref={bodies} args={[undefined, undefined, BIRDS]} frustumCulled={false}><sphereGeometry args={[0.1, 8, 6, 0, Math.PI * 2]} /><meshBasicMaterial color="#8b93a8" fog={false} /></instancedMesh>
    <instancedMesh ref={wings} args={[wing, undefined, BIRDS * 2]} frustumCulled={false}><meshBasicMaterial color="#aab2c6" side={THREE.DoubleSide} fog={false} /></instancedMesh>
  </>;
}
const MIRROR = new THREE.Vector3(-1, 1, 1);

const FLIERS = [
  { at: [-1.75, 0.75, 0.2], c: "#ffb02e", p: 0 }, { at: [1.7, 0.95, -0.5], c: "#ff8fb8", p: 2.1 },
  { at: [-0.2, 1.1, -1.6], c: "#7fb2ff", p: 4 }, { at: [-2.4, 1, -2.2], c: "#ffffff", p: 5.3 },
] as const;
function Butterflies() {
  const group = useRef<THREE.Group>(null);
  const wing = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.bezierCurveTo(0.02, 0.07, 0.1, 0.1, 0.1, 0.045);
    s.bezierCurveTo(0.1, 0.01, 0.06, 0, 0.045, -0.005);
    s.bezierCurveTo(0.08, -0.03, 0.06, -0.075, 0.03, -0.06);
    s.bezierCurveTo(0.012, -0.05, 0, -0.02, 0, 0);
    return new THREE.ShapeGeometry(s, 8).rotateX(-Math.PI / 2);
  }, []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    group.current?.children.forEach((b, i) => {
      const { at, p } = FLIERS[i], k = t * 0.45 + p;
      b.position.set(at[0] + Math.sin(k) * 0.55, at[1] + Math.sin(k * 2.7) * 0.16 + Math.sin(t * 8 + p) * 0.012, at[2] + Math.cos(k * 1.4) * 0.4);
      b.rotation.set(0.45, Math.sin(k) * 1.3 + p, 0);
      const flap = 0.15 + Math.abs(Math.sin(t * 8 + p)) * 1.1;
      b.children[0].rotation.z = flap;
      b.children[1].rotation.z = -flap;
    });
  });
  return <group ref={group}>{FLIERS.map((f, i) => <group key={i}>
    {[1, -1].map((d) => <group key={d}><mesh geometry={wing} scale={[d, 1, 1]}><meshBasicMaterial color={f.c} side={THREE.DoubleSide} /></mesh></group>)}
    <mesh rotation-x={Math.PI / 2}><capsuleGeometry args={[0.006, 0.07, 4, 6]} /><meshBasicMaterial color="#5b3a30" /></mesh>
  </group>)}</group>;
}

const GLOWS = 34;
function Fireflies({ calm }: { calm: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    const t = calm ? 0 : clock.elapsedTime;
    for (let i = 0; i < GLOWS; i++) {
      const a = i * 2.4, d = 1.5 + (i % 9) * 0.5;
      o.position.set(Math.cos(a) * d + Math.sin(t * 0.3 + i) * 0.4, 0.35 + ((i * 7) % 10) * 0.13 + Math.sin(t * 0.5 + i * 2) * 0.15, Math.sin(a) * d * 0.7 - 1.4);
      o.scale.setScalar(calm ? 0.8 : Math.max(0.05, Math.sin(t * 1.3 + i * 1.7)));
      o.updateMatrix();
      mesh.current!.setMatrixAt(i, o.matrix);
    }
    mesh.current!.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[undefined, undefined, GLOWS]} frustumCulled={false}><sphereGeometry args={[0.022, 8, 6]} /><meshBasicMaterial color="#f4ff9a" fog={false} /></instancedMesh>;
}

const BOWL = [[0, 0], [0.05, 0], [0.085, 0.035], [0.09, 0.05], [0.075, 0.045], [0, 0.03]].map(([x, y]) => new THREE.Vector2(x, y));
/** Small clay oil lamps along the front of the fence. */
function Lamps({ calm }: { calm: boolean }) {
  const flames = useRef<(THREE.Group | null)[]>([]);
  useFrame(({ clock }) => {
    if (!calm) flames.current.forEach((f, i) => f?.scale.set(1, 1 + Math.sin(clock.elapsedTime * 9 + i * 2.3) * 0.14, 1));
  });
  return <>{[-3.2, -2.4, -1.6, -0.8, 0, 0.8, 1.6, 2.4, 3.2].map((x, i) => <group key={x} position={[x, 0.71, -5.98]} scale={1.5}>
    <mesh><latheGeometry args={[BOWL, 16]} /><meshToonMaterial color="#c8693f" side={THREE.DoubleSide} /></mesh>
    <group ref={(g) => { flames.current[i] = g; }} position-y={0.05}>
      <mesh position-y={0.04} scale={[1, 2, 1]}><sphereGeometry args={[0.02, 10, 8]} /><meshBasicMaterial color="#ffe08a" fog={false} /></mesh>
      <mesh position-y={0.045}><sphereGeometry args={[0.11, 14, 10]} /><meshBasicMaterial color="#ffb347" transparent opacity={0.22} depthWrite={false} fog={false} /></mesh>
    </group>
  </group>)}</>;
}

const MATKA = [[0, 0], [0.09, 0], [0.18, 0.08], [0.205, 0.17], [0.17, 0.27], [0.085, 0.325], [0.08, 0.36], [0.115, 0.385]].map(([x, y]) => new THREE.Vector2(x, y));
/** The garden's name, painted on a wooden board. */
function Sign() {
  const paint = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 1024; c.height = 420;
    const g = c.getContext("2d")!, font = getComputedStyle(document.body).fontFamily;
    g.fillStyle = "#fff6ea"; g.fillRect(0, 0, 1024, 420);
    g.strokeStyle = "#ff9fc0"; g.lineWidth = 14; g.strokeRect(22, 22, 980, 376);
    g.textAlign = "center";
    g.fillStyle = "#c93a6b"; g.font = `700 96px ${font}`; g.fillText("Naweerah no Niwa", 512, 168);
    g.fillStyle = "#33302e"; g.font = `700 66px ${font}`; g.fillText("Naweerah's Garden", 512, 262);
    g.fillStyle = "#1f7f59"; g.font = `700 50px ${font}`; g.fillText("AI Smart Irrigation", 512, 344);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, []);
  return <group position={[2.75, 0, -3.4]} rotation-y={-0.2}>
    {[-0.62, 0.62].map((x) => <mesh key={x} position={[x, 0.5, -0.05]} castShadow><cylinderGeometry args={[0.04, 0.045, 1, 10]} /><meshToonMaterial color="#8d5638" /></mesh>)}
    <mesh position-y={0.98} castShadow><boxGeometry args={[1.72, 0.74, 0.06]} /><meshToonMaterial color="#b67f51" /></mesh>
    <mesh position={[0, 0.98, 0.032]}><planeGeometry args={[1.6, 0.656]} /><meshToonMaterial map={paint} /></mesh>
  </group>;
}

/** A charpai with a woven top, and a clay pot that keeps drinking water cool. */
function Charpai() {
  const weave = useMemo(() => Array.from({ length: 11 }, (_, i) => (i - 5) * 0.135), []);
  return <group position={[-2.35, 0, -3.1]} rotation-y={0.35}>
    {[-0.8, 0.8].flatMap((x) => [-0.4, 0.4].map((z) => <mesh key={`${x}${z}`} position={[x, 0.24, z]} castShadow><cylinderGeometry args={[0.045, 0.032, 0.5, 10]} /><meshToonMaterial color="#b0563a" /></mesh>))}
    {[-0.4, 0.4].map((z) => <mesh key={z} position={[0, 0.4, z]} rotation-z={Math.PI / 2} castShadow><cylinderGeometry args={[0.03, 0.03, 1.6, 8]} /><meshToonMaterial color="#8d5638" /></mesh>)}
    {[-0.8, 0.8].map((x) => <mesh key={x} position={[x, 0.4, 0]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.03, 0.03, 0.8, 8]} /><meshToonMaterial color="#8d5638" /></mesh>)}
    <mesh position-y={0.395} castShadow><boxGeometry args={[1.54, 0.02, 0.76]} /><meshToonMaterial color="#f3e2bd" /></mesh>
    {weave.map((x, i) => <mesh key={x} position={[x, 0.408, 0]}><boxGeometry args={[0.06, 0.012, 0.76]} /><meshToonMaterial color={i % 2 ? "#e8476a" : "#2f9fa0"} /></mesh>)}
    <mesh position={[-0.55, 0.49, 0]} rotation-x={Math.PI / 2} castShadow><capsuleGeometry args={[0.09, 0.44, 6, 14]} /><meshToonMaterial color="#ffd257" /></mesh>
    <group position={[1.25, 0, 0.3]}>
      <mesh castShadow><latheGeometry args={[MATKA, 24]} /><meshToonMaterial color="#cf7a4c" side={THREE.DoubleSide} /></mesh>
      <mesh position-y={0.17}><cylinderGeometry args={[0.207, 0.207, 0.022, 24, 1, true]} /><meshToonMaterial color="#fff3df" /></mesh>
      <mesh position-y={0.385}><cylinderGeometry args={[0.12, 0.12, 0.02, 20]} /><meshToonMaterial color="#b0563a" /></mesh>
    </group>
  </group>;
}

export default function Life({ calm, night, wet, rice }: { calm: boolean; night: boolean; wet: boolean; rice: boolean }) {
  return <>
    <Sign />
    {!rice && <Charpai />}
    {night ? <><Fireflies calm={calm} />{!rice && <Lamps calm={calm} />}</> : !calm && <><Pigeons />{!wet && <Butterflies />}</>}
  </>;
}
