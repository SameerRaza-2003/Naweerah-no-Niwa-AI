"use client";
// The farm: sky, clouds, hills, trees, fence, flowers, weather. The buildings are in Lahore.tsx.
import { Stars } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { nowSeason } from "@/lib/seasons";
import { currentFace, getState, useStation, type Mode, type Season } from "@/lib/station";
import Lahore from "./Lahore";
import Life from "./Life";
import Touch from "./Touch";
import RiceField, { inPaddy } from "./RiceField";

const LOOK: Record<Season, { grass: string; blade: string; tree: string[]; flowers: string[]; fall: string }> = {
  spring:  { grass: "#8fd873", blade: "#6cc25a", tree: ["#ffc1d9", "#ffa9cb", "#ffd6e6"], flowers: ["#ff8fb8", "#fff3a8", "#ffffff", "#c79bff"], fall: "#ffb7d2" },
  summer:  { grass: "#86d45f", blade: "#5fb947", tree: ["#5fc257", "#7ad168", "#4fb04f"], flowers: ["#ffd84d", "#ff8a5c", "#ffffff", "#ff7fae"], fall: "#ffe9a3" },
  monsoon: { grass: "#62c063", blade: "#3fa350", tree: ["#3fa65a", "#55b76a", "#34944f"], flowers: ["#7fb2ff", "#b59bff", "#ffffff", "#ff9cc6"], fall: "#cfe8ff" },
  autumn:  { grass: "#c3cf66", blade: "#a9b84c", tree: ["#f59a3d", "#e9732f", "#f7bf4b"], flowers: ["#ff9d4d", "#ffd35c", "#e86a5e", "#fff0cf"], fall: "#f08a3c" },
  // Lahore has fog in winter, never snow
  winter:  { grass: "#9fce83", blade: "#78b565", tree: ["#8fb87a", "#a3c48a", "#7fae74"], flowers: ["#ffb02e", "#ff8f2b", "#ffffff", "#ffd84d"], fall: "#ffffff" },
};

// Cartoon shading with three soft steps in place of the usual hard light/dark edge
THREE.ShaderChunk.gradientmap_pars_fragment = `
vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
  float d = dot( normal, lightDirection );
  return vec3( 0.62 + 0.2 * smoothstep( -0.15, 0.1, d ) + 0.18 * smoothstep( 0.35, 0.6, d ) );
}`;

function random(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
}

/** 1 = bright day, 0 = night. Follows the real light sensor. */
export function daylight(): number {
  const s = getState();
  if (s.preview) return s.preview === "dark" ? 0 : 1;
  if (!s.status?.online || !s.status.reading) return 1;
  if (currentFace(s) === "dark") return 0;
  return THREE.MathUtils.smoothstep(s.status.reading.light, 60, 260);
}

const DAY_TOP = new THREE.Color("#3fa4f5"), DAY_LOW = new THREE.Color("#d6f1ff");
const NOON = new THREE.Color("#e8f6ff"), NOON_GROUND = new THREE.Color("#b7dd9a"), SUN = new THREE.Color("#fff3dc");
const MOON = new THREE.Color("#8fa2ff"), MOON_GROUND = new THREE.Color("#5a6ab8");
const NIGHT_TOP = new THREE.Color("#1c2a63"), NIGHT_LOW = new THREE.Color("#7f7fc4");

function Sky() {
  const stars = useRef<THREE.Group>(null);
  const mix = useMemo(() => new THREE.Color(), []);
  const material = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: DAY_TOP.clone() }, low: { value: DAY_LOW.clone() } },
    vertexShader: "varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: "uniform vec3 top; uniform vec3 low; varying vec3 p; void main(){ float h = smoothstep(-.02, .5, normalize(p).y); gl_FragColor = vec4(mix(low, top, h), 1.);\n#include <colorspace_fragment>\n}",
  }), []);
  useFrame((state, dt) => {
    const d = daylight(), k = 1 - Math.exp(-dt * 1.5);
    material.uniforms.top.value.lerp(mix.lerpColors(NIGHT_TOP, DAY_TOP, d), k);
    material.uniforms.low.value.lerp(mix.lerpColors(NIGHT_LOW, DAY_LOW, d), k);
    (state.scene.fog as THREE.Fog | null)?.color.copy(material.uniforms.low.value);
    if (stars.current) stars.current.visible = d < 0.35;
  });
  return <>
    <mesh material={material}><sphereGeometry args={[90, 32, 20]} /></mesh>
    <group ref={stars} visible={false}><Stars radius={50} depth={15} count={900} factor={3} fade speed={0.6} /></group>
  </>;
}

function Lights() {
  const sun = useRef<THREE.DirectionalLight>(null);
  const fill = useRef<THREE.HemisphereLight>(null);
  const mix = useMemo(() => new THREE.Color(), []);
  useFrame((_, dt) => {
    const d = daylight(), k = 1 - Math.exp(-dt * 1.5);
    if (sun.current) sun.current.intensity += (0.8 + 1.7 * d - sun.current.intensity) * k;
    if (fill.current) {
      fill.current.intensity += (1.1 + 0.3 * d - fill.current.intensity) * k;
      fill.current.color.lerp(mix.lerpColors(MOON, NOON, d), k);
      fill.current.groundColor.lerp(mix.lerpColors(MOON_GROUND, NOON_GROUND, d), k);
    }
    sun.current?.color.lerp(mix.lerpColors(MOON, SUN, d), k);
  });
  return <>
    <hemisphereLight ref={fill} args={["#e8f6ff", "#b7dd9a", 1.4]} />
    <directionalLight ref={sun} position={[4, 7, 6]} color="#fff3dc" intensity={2.5} castShadow
      shadow-mapSize={PHONE ? [1024, 1024] : [2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.03}
      shadow-camera-left={-5} shadow-camera-right={5} shadow-camera-top={5} shadow-camera-bottom={-4} />
  </>;
}

function Clouds({ calm }: { calm: boolean }) {
  const group = useRef<THREE.Group>(null);
  const clouds = useMemo(() => {
    const r = random(7);
    return Array.from({ length: 10 }, (_, i) => ({
      x: -38 + i * 8.5 + r() * 4, y: 8 + r() * 8, z: -30 - r() * 12, s: 0.75 + r() * 0.9,
      puffs: Array.from({ length: 6 }, (_, j) => {
        const hump = Math.sin((j / 5) * Math.PI);
        return [(j - 2.5) * 0.95 + r() * 0.4, hump * 0.85 + r() * 0.2, r() * 0.8, 0.75 + hump * 0.7] as const;
      }),
    }));
  }, []);
  useFrame((_, dt) => {
    if (calm) return;
    group.current?.children.forEach((c, i) => {
      c.position.x += dt * (0.22 + (i % 3) * 0.08);
      if (c.position.x > 44) c.position.x = -44;
    });
  });
  return <group ref={group}>{clouds.map((c, i) => (
    <group key={i} position={[c.x, c.y, c.z]} scale={c.s}>
      {c.puffs.map(([x, y, z, s], j) => (
        <mesh key={j} position={[x, y, z]} scale={[s, s * 0.82, s * 0.8]}>
          <sphereGeometry args={[1, 18, 14]} />
          <meshToonMaterial color="#ffffff" emissive="#dcefff" emissiveIntensity={0.55} fog={false} />
        </mesh>))}
    </group>))}
  </group>;
}

/** Small touch screens get a lighter farm: less grass and a smaller shadow map. */
export const PHONE = typeof window !== "undefined" && window.matchMedia("(pointer: coarse) and (max-width: 900px)").matches;
const BLADES = PHONE ? 15000 : 26000, FLOWERS = 210;

function Meadow({ season, calm, rice }: { season: Season; calm: boolean; rice: boolean }) {
  const look = LOOK[season];
  const blades = useRef<THREE.InstancedMesh>(null);
  const petals = useRef<THREE.InstancedMesh>(null);
  const centres = useRef<THREE.InstancedMesh>(null);
  const time = useMemo(() => ({ value: 0 }), []);

  const bladeGeo = useMemo(() => { const g = new THREE.ConeGeometry(0.017, 0.17, 3); g.translate(0, 0.085, 0); return g; }, []);
  const petalGeo = useMemo(() => mergeGeometries(Array.from({ length: 5 }, (_, i) => {
    const g = new THREE.SphereGeometry(0.045, 8, 6);
    g.scale(1, 0.35, 0.75); g.translate(0.052, 0, 0); g.rotateY((i / 5) * Math.PI * 2);
    return g;
  })), []);
  const bladeMat = useMemo(() => {
    const m = new THREE.MeshLambertMaterial();
    m.onBeforeCompile = (s) => {                                   // a soft breeze
      s.uniforms.time = time;
      s.vertexShader = "uniform float time;\nvarying float tip;\n" + s.vertexShader.replace("#include <begin_vertex>",
        "#include <begin_vertex>\n vec4 w = instanceMatrix * vec4(0., 0., 0., 1.); transformed.x += sin(time * 1.6 + w.x * 1.3 + w.z) * .2 * position.y; tip = position.y / .17;");
      s.fragmentShader = "varying float tip;\n" + s.fragmentShader
        .replace("#include <color_fragment>", "#include <color_fragment>\n diffuseColor.rgb *= mix(1., 1.12, tip);")     // darker at the root
        .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\n normal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);");
    };
    return m;
  }, [time]);

  useEffect(() => {
    const bare = (p: THREE.Vector3, edge: number) => rice && (inPaddy(p.x, p.z, edge) || Math.abs(p.z - 0.02) < 0.6);   // water, or her path
    const r = random(21), o = new THREE.Object3D(), c = new THREE.Color(), tipColor = new THREE.Color();
    for (let i = 0; i < BLADES; i++) {
      const a = r() * Math.PI * 2, d = 0.3 + Math.pow(r(), 0.62) * 12;
      o.position.set(Math.cos(a) * d, 0, Math.sin(a) * d - 2.5);
      o.rotation.set((r() - 0.5) * 0.5, r() * 6, (r() - 0.5) * 0.5);
      const patch = 0.75 + 0.35 * Math.sin(o.position.x * 1.7) * Math.cos(o.position.z * 1.3);
      o.scale.setScalar((0.4 + r() * 0.75) * patch * (bare(o.position, 0.02) ? 0 : 1));
      o.updateMatrix();
      blades.current!.setMatrixAt(i, o.matrix);
      blades.current!.setColorAt(i, c.set(look.grass).lerp(tipColor.set(look.blade), 0.5 + r() * 0.3));
    }
    for (let i = 0; i < FLOWERS; i++) {
      const a = r() * Math.PI * 2, d = 2.3 + Math.sqrt(r()) * 7;
      o.position.set(Math.cos(a) * d, 0.1 + r() * 0.08, Math.sin(a) * d - 2.4);
      if (o.position.z > 0.5 && Math.abs(o.position.x) < 2) o.position.z -= 5;     // keep the front clear
      o.rotation.set(0.35 + r() * 0.3, r() * 6, 0);
      o.scale.setScalar((0.7 + r() * 0.6) * (bare(o.position, 0.06) ? 0 : 1));
      o.updateMatrix();
      petals.current!.setMatrixAt(i, o.matrix);
      centres.current!.setMatrixAt(i, o.matrix);
      petals.current!.setColorAt(i, c.set(look.flowers[Math.floor(r() * look.flowers.length)]));
    }
    for (const m of [blades.current!, petals.current!, centres.current!]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }, [look, rice]);
  useFrame((_, dt) => { if (!calm) time.value += dt; });

  return <>
    {!rice && <mesh rotation-x={-Math.PI / 2} receiveShadow><circleGeometry args={[70, 64]} /><meshToonMaterial color={look.grass} /></mesh>}
    {[[-18, -28, 14, 3], [5, -34, 20, 3.4], [26, -29, 15, 2.8], [-38, -34, 16, 4]].map(([x, z, w, h], i) => (
      <mesh key={i} position={[x, -0.6, z]} scale={[w, h, 8]}>
        <sphereGeometry args={[1, 32, 18]} />
        <meshToonMaterial color={new THREE.Color(look.grass).offsetHSL(0.01, -0.05, i % 2 ? 0.03 : -0.02)} />
      </mesh>))}
    <instancedMesh ref={blades} args={[bladeGeo, bladeMat, BLADES]} frustumCulled={false} />
    <instancedMesh ref={petals} args={[petalGeo, undefined, FLOWERS]} frustumCulled={false}><meshToonMaterial side={THREE.DoubleSide} /></instancedMesh>
    <instancedMesh ref={centres} args={[undefined, undefined, FLOWERS]} frustumCulled={false}><sphereGeometry args={[0.032, 8, 6]} /><meshToonMaterial color="#ffd257" /></instancedMesh>
  </>;
}

/** One rounded crown made of many small tufts, lighter towards the top. */
function makeCrown(seed: number) {
  const r = random(seed), tufts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 46; i++) {
    const up = 1 - (i / 45) * 1.75, turn = i * 2.4, round = Math.sqrt(Math.max(0, 1 - up * up));
    const g = new THREE.IcosahedronGeometry(0.27 + r() * 0.13, 2);
    g.scale(1, 0.85, 1);
    g.translate(Math.cos(turn) * round * 0.82, 2.05 + up * 0.78, Math.sin(turn) * round * 0.82);
    tufts.push(g);
  }
  tufts.push(new THREE.IcosahedronGeometry(0.85, 3).translate(0, 2.05, 0));
  const g = mergeGeometries(tufts.map((t) => (t.index ? t.toNonIndexed() : t)));
  const p = g.attributes.position, shade = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) shade.fill(0.84 + 0.16 * THREE.MathUtils.smoothstep(p.getY(i), 1.1, 2.7), i * 3, i * 3 + 3);
  g.setAttribute("color", new THREE.BufferAttribute(shade, 3));
  return g;
}
const LEAVES = 26;
function Tree({ at, size, colors, kind }: { at: [number, number, number]; size: number; colors: string[]; kind: number }) {
  const body = useRef<THREE.Group>(null);
  const leaves = useRef<THREE.InstancedMesh>(null);
  const touched = useRef(-99), time = useRef(0);
  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    const t = time.current = clock.elapsedTime, age = t - touched.current;
    body.current!.rotation.z = age < 2 ? Math.sin(age * 24) * 0.05 * Math.exp(-age * 2.5) : 0;
    leaves.current!.visible = age < 4;
    if (age >= 4) return;
    for (let i = 0; i < LEAVES; i++) {
      const a = i * 2.4, d = 0.3 + (i % 7) * 0.14;
      o.position.set(Math.cos(a) * d + Math.sin(age * 2 + i) * 0.15, Math.max(0.03, 2.5 - (i % 5) * 0.2 - age * (0.65 + (i % 4) * 0.12)), Math.sin(a) * d + 0.5);
      o.rotation.set(age * 3 + i, i, age * 2);
      o.scale.setScalar(Math.min(1, (4 - age) * 2));
      o.updateMatrix();
      leaves.current!.setMatrixAt(i, o.matrix);
    }
    leaves.current!.instanceMatrix.needsUpdate = true;
  });
  const crown = useMemo(() => makeCrown(kind + 11), [kind]);
  return <group position={at} scale={size} rotation-y={kind}><Touch id="tree" onTouch={() => { touched.current = time.current; }}><group ref={body}>
    <mesh position-y={0.7}><cylinderGeometry args={[0.1, 0.17, 1.4, 10]} /><meshToonMaterial color="#8f6547" /></mesh>
    <mesh geometry={crown}><meshToonMaterial color={colors[kind % colors.length]} vertexColors /></mesh></group></Touch>
    <instancedMesh ref={leaves} args={[undefined, undefined, LEAVES]} visible={false} frustumCulled={false}><circleGeometry args={[0.07, 6]} /><meshBasicMaterial color={colors[kind % colors.length]} side={THREE.DoubleSide} /></instancedMesh>
  </group>;
}

function Fence() {
  return <group position={[0, 0, -6]}>
    {Array.from({ length: 25 }, (_, i) => <mesh key={i} position={[(i - 12) * 0.8, 0.32, 0]}><boxGeometry args={[0.13, 0.7, 0.07]} /><meshToonMaterial color="#fffaf0" /></mesh>)}
    {[0.2, 0.45].map((y) => <mesh key={y} position-y={y}><boxGeometry args={[19.6, 0.08, 0.05]} /><meshToonMaterial color="#fff3df" /></mesh>)}
  </group>;
}

/** Petals, leaves or rain, depending on the season. */
function Falling({ season }: { season: Season }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const rain = season === "monsoon";
  const count = rain ? 260 : 60;
  const bits = useMemo(() => {
    const r = random(5);
    return Array.from({ length: count }, () => ({ x: (r() - 0.5) * 13, y: r() * 6, z: -6 + r() * 8, v: 0.75 + r() * 0.6, p: r() * 6 }));
  }, [count]);
  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    bits.forEach((b, i) => {
      b.y -= Math.min(dt, 0.1) * b.v * (rain ? 7 : 0.45);
      if (b.y < 0) b.y = 6;
      o.position.set(b.x + (rain ? 0 : Math.sin(t * 0.7 + b.p) * 0.5), b.y, b.z);
      if (rain) o.rotation.set(0, 0, 0); else o.rotation.set(t * b.v + b.p, t * 0.6 + b.p, b.p);
      o.updateMatrix();
      mesh.current!.setMatrixAt(i, o.matrix);
    });
    mesh.current!.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[undefined, undefined, count]} frustumCulled={false}>
    {rain ? <boxGeometry args={[0.008, 0.28, 0.008]} /> : <circleGeometry args={[0.05, 5]} />}
    <meshBasicMaterial color={LOOK[season].fall} side={THREE.DoubleSide} transparent opacity={rain ? 0.55 : 0.95} />
  </instancedMesh>;
}

export default function World({ calm, mode, stage }: { calm: boolean; mode: Mode; stage: number }) {
  const season = useStation((s) => s.season) ?? nowSeason();
  const night = useStation(currentFace) === "dark";
  const { tree, grass } = LOOK[season];
  const rice = mode === "rice";
  return <>
    <fog key={season} attach="fog" args={["#d6f1ff", season === "winter" ? 9 : 16, season === "winter" ? 50 : 62]} />
    <Sky /><Lights /><Clouds calm={calm} />
    <Meadow season={season} calm={calm} rice={rice} />
    {rice ? <RiceField stage={stage} calm={calm} grass={grass} rain={season === "monsoon"} /> : <Fence />}
    <Lahore calm={calm} night={night} />
    <Life calm={calm} night={night} wet={season === "monsoon"} rice={rice} />
    <Tree at={[-8.6, 0, -10.5]} size={1.05} kind={0} colors={tree} />
    <Tree at={[9.4, 0, -10.5]} size={1.2} kind={1} colors={tree} />
    <Tree at={[4.9, 0, -19]} size={1.5} kind={2} colors={tree} />
    <Tree at={[-3.6, 0, -19]} size={1.5} kind={3} colors={tree} />
    {!calm && season !== "winter" && <Falling key={season} season={season} />}
  </>;
}
