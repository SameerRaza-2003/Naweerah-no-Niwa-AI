"use client";
// Rice mode: flooded paddies between earth paths, as in the basmati fields north of Lahore.
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import Touch from "./Touch";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { getState, pumping } from "@/lib/station";

const { lerp, clamp, damp } = THREE.MathUtils;
const WATER_AT = -0.07;

// Naweerah walks on the wide path between the back rows and the front one
const COLUMNS = [[-17, -10.1], [-9.8, -3.5], [-3.2, 3.2], [3.5, 9.8], [10.1, 17]];
const ROWS = [[-9.6, -5.6], [-5.3, -1.15], [1.5, 5.4]];
const PADDIES = ROWS.flatMap(([z0, z1]) => COLUMNS.map(([x0, x1]) => ({ x0, x1, z0, z1 })));
export const inPaddy = (x: number, z: number, edge = 0) =>
  PADDIES.some((p) => x > p.x0 - edge && x < p.x1 + edge && z > p.z0 - edge && z < p.z1 + edge);

/** How the rice looks at each growth stage of the model: taller, then golden and heavy with grain. */
const GROWTH = [
  { height: 0.17, leaf: "#a6dc5c", base: "#6db348", grain: 0 },
  { height: 0.25, leaf: "#8fd557", base: "#55a544", grain: 0 },
  { height: 0.34, leaf: "#72c850", base: "#42953f", grain: 0 },
  { height: 0.42, leaf: "#84c850", base: "#4c9840", grain: 0.45 },
  { height: 0.46, leaf: "#bccb52", base: "#7da443", grain: 0.85 },
  { height: 0.46, leaf: "#e6c04a", base: "#b59a3e", grain: 1 },
];
export const growth = (stage: number) => GROWTH[clamp(stage, 1, 6) - 1];

function random(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
}

/** One curved leaf of height 1 that bends over by `bend`. `shade` runs from 0 at the root to 1 at the tip. */
export function makeBlade(bend: number, width: number, parts = 4) {
  const at: number[] = [], shade: number[] = [], index: number[] = [];
  for (let i = 0; i <= parts; i++) {
    const u = i / parts, w = width * (1 - u ** 1.8) * (0.55 + u * 0.9), y = u * (1 - bend * 0.28 * u), z = bend * u * u * 0.62;
    at.push(-w, y, z, w, y, z);
    shade.push(u, u);
    if (i < parts) { const k = i * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("shade", new THREE.Float32BufferAttribute(shade, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A drooping ear of grain, from the top of the stem. */
export function makeEar(grains: number) {
  return mergeGeometries(Array.from({ length: grains }, (_, i) => {
    const u = i / (grains - 1), g = new THREE.SphereGeometry(0.02, 5, 4);
    g.scale(0.8, 1.5, 0.8);
    g.rotateX(0.5 + u * 1.5);
    g.translate((i % 2 ? 1 : -1) * 0.014, 0.1 * Math.sin(u * 2.4), u * 0.24);
    return g;
  }));
}

function makeClump() {
  const r = random(3);
  return mergeGeometries(Array.from({ length: 9 }, (_, i) => {
    const g = makeBlade(0.25 + r() * 0.75, 0.032 + r() * 0.012), s = 0.72 + r() * 0.34;
    g.scale(1, s, s);
    g.translate(0, 0, 0.03);
    g.rotateY((i / 9) * Math.PI * 2 + r() * 0.5);
    return g;
  }));
}
const makeEars = () => mergeGeometries([0.3, 2.3, 4.4].map((a) => { const g = makeEar(7); g.translate(0, 0, 0.1); g.rotateY(a); return g; }));

/** Soft shading with a breeze and darker roots. The mirrored one is the reflection under the water. */
function leafMaterial(time: { value: number }, root: { value: THREE.Color }, mirrored: boolean) {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.time = time;
    s.uniforms.root = root;
    s.vertexShader = "uniform float time;\nattribute float shade;\nvarying float tip;\n" + s.vertexShader.replace("#include <begin_vertex>",
      `#include <begin_vertex>
      tip = shade;
      vec4 w = instanceMatrix * vec4(0., 0., 0., 1.);
      transformed.x += (sin(time * 1.5 + w.x * .9 + w.z * .6) + .5 * sin(time * 2.7 + w.x * 2.1)) * .09 * shade * shade;`);
    s.fragmentShader = "uniform vec3 root;\nvarying float tip;\n" + s.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>\n diffuseColor.rgb = mix(root, diffuseColor.rgb, smoothstep(0., .75, tip))${mirrored ? " * .78" : ""};`)
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\n normal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);");
  };
  m.customProgramCacheKey = () => `rice-${mirrored}`;
  return m;
}

/** The paths: one slab of grassy earth with a hole for every paddy. */
function Paths({ grass }: { grass: string }) {
  const slab = useMemo(() => {
    const s = new THREE.Shape().absarc(0, 0, 70, 0, Math.PI * 2, false), c = 0.28;
    for (const { x0, x1, z0, z1 } of PADDIES) {              // the shape is laid flat, so its y is -z
      const p = new THREE.Path(), a = -z1, b = -z0;
      p.moveTo(x0 + c, a);
      p.lineTo(x1 - c, a); p.quadraticCurveTo(x1, a, x1, a + c);
      p.lineTo(x1, b - c); p.quadraticCurveTo(x1, b, x1 - c, b);
      p.lineTo(x0 + c, b); p.quadraticCurveTo(x0, b, x0, b - c);
      p.lineTo(x0, a + c); p.quadraticCurveTo(x0, a, x0 + c, a);
      s.holes.push(p);
    }
    return new THREE.ExtrudeGeometry(s, { depth: 0.6, bevelEnabled: false, curveSegments: 16 });
  }, []);
  return <>
    <mesh geometry={slab} rotation-x={-Math.PI / 2} position-y={-0.6} receiveShadow>
      <meshToonMaterial attach="material-0" color={grass} />
      <meshToonMaterial attach="material-1" color="#9a6f4a" />
    </mesh>
    <mesh rotation-x={-Math.PI / 2} position={[0, 0.004, 0.02]} receiveShadow>
      <planeGeometry args={[34, 1.15]} /><meshToonMaterial color="#d9bb8c" />
    </mesh>
  </>;
}

const WATER_VERTEX = `
varying vec3 w;
#include <fog_pars_vertex>
void main() {
  vec4 p = modelMatrix * vec4(position, 1.);
  w = p.xyz;
  vec4 mvPosition = viewMatrix * p;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const WATER_FRAGMENT = `
uniform float time, day, mud, drops;
varying vec3 w;
#include <fog_pars_fragment>
vec2 rnd(vec2 c) { return fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5453); }
float ring(vec2 p, float n) {                                // circles spreading from a drop
  vec2 c = floor(p), f = fract(p), r = rnd(c + n);
  float age = fract(time * .55 + r.x + n * .37), d = length(f - .25 - r * .5);
  return (1. - smoothstep(0., .035, abs(d - age * .24))) * (1. - age) * step(r.y, drops);
}
void main() {
  vec3 toEye = normalize(cameraPosition - w);
  float slant = pow(1. - clamp(toEye.y, 0., 1.), 2.2);
  vec3 deep = mix(vec3(.10, .13, .30), vec3(.10, .40, .48), day);
  vec3 sky = mix(vec3(.20, .22, .50), vec3(.36, .72, .98), day);
  deep = mix(deep, vec3(.30, .20, .11) * (.4 + .6 * day), mud * .7);
  float wave = sin(w.x * 5. + time * 1.1 + sin(w.z * 3.)) * sin(w.z * 7. - time * .8 + sin(w.x * 2.));
  vec3 c = mix(deep, sky, clamp(slant + wave * .05, 0., 1.));
  c += smoothstep(.93, 1., wave) * .16 * (.3 + .7 * day);     // small glints
  c += (ring(w.xz * 1.6, 0.) + ring(w.xz * 2.1 + 5., 1.)) * .4;
  gl_FragColor = vec4(c, mix(.66, .9, slant));
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

function Water({ calm, rain }: { calm: boolean; rain: boolean }) {
  const material = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, fog: true, vertexShader: WATER_VERTEX, fragmentShader: WATER_FRAGMENT,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { time: { value: 0 }, day: { value: 1 }, mud: { value: 0 }, drops: { value: 0 } }]),
  }), []);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05), s = getState(), u = material.uniforms, r = s.status?.online ? s.status.reading : null;
    const day = (s.preview ?? s.face) === "dark" ? 0 : s.preview || !r ? 1 : THREE.MathUtils.smoothstep(r.light, 60, 260);
    if (!calm) u.time.value += dt;
    u.day.value = damp(u.day.value, day, 1.5, dt);
    u.mud.value = damp(u.mud.value, r && s.status?.reading_ok ? clamp((r.soil - 600) / 400, 0, 1) : 0, 1.5, dt);   // dry soil, muddy water
    u.drops.value = damp(u.drops.value, calm ? 0 : rain ? 0.95 : pumping(s) ? 0.6 : 0.06, 2, dt);
  });
  return <>
    <mesh rotation-x={-Math.PI / 2} position={[0, -0.59, -2.2]}><planeGeometry args={[35, 16]} /><meshBasicMaterial color="#4f7267" /></mesh>
    <mesh rotation-x={-Math.PI / 2} position={[0, WATER_AT, -2.2]} material={material} renderOrder={2}><planeGeometry args={[35, 16]} /></mesh>
  </>;
}

function Rice({ stage, calm }: { stage: number; calm: boolean }) {
  const up = useRef<THREE.InstancedMesh>(null);
  const down = useRef<THREE.InstancedMesh>(null);
  const ears = useRef<THREE.InstancedMesh>(null);
  const look = growth(stage);
  const time = useMemo(() => ({ value: 0 }), []);
  const root = useMemo(() => ({ value: new THREE.Color() }), []);
  const clump = useMemo(makeClump, []);
  const ear = useMemo(makeEars, []);
  const [real, mirror] = useMemo(() => [leafMaterial(time, root, false), leafMaterial(time, root, true)], [time, root]);
  const spots = useMemo(() => {                              // planted by hand: rows, but never perfectly straight
    const r = random(17), list: { x: number; z: number; s: number; turn: number; tone: number }[] = [];
    for (const p of PADDIES) for (let x = p.x0 + 0.22; x < p.x1 - 0.15; x += 0.27) for (let z = p.z0 + 0.22; z < p.z1 - 0.15; z += 0.3)
      list.push({ x: x + (r() - 0.5) * 0.06, z: z + (r() - 0.5) * 0.06, s: 0.82 + r() * 0.36, turn: r() * 6.28, tone: r() });
    return list;
  }, []);

  useEffect(() => {
    const o = new THREE.Object3D(), c = new THREE.Color();
    const meshes = [up.current!, down.current!, ears.current!];
    root.value.set(look.base);
    spots.forEach(({ x, z, s, turn, tone }, i) => {
      const h = look.height * s * (z > 1 ? 0.5 : 1),            // the front row stays low, or it hides her feet
        wide = lerp(0.26, 0.42, look.height / 0.46) * s * (z > 1 ? 0.65 : 1);
      c.set(look.leaf).offsetHSL((tone - 0.5) * 0.02, 0, (tone - 0.5) * 0.07);
      o.rotation.set(0, turn, 0);
      o.position.set(x, WATER_AT, z);
      [h, -h].forEach((tall, k) => {
        o.scale.set(wide, tall, wide);
        o.updateMatrix();
        meshes[k].setMatrixAt(i, o.matrix);
        meshes[k].setColorAt(i, c);
      });
      o.position.y = WATER_AT + h * 0.84;
      o.scale.setScalar(tone < look.grain ? s * (z > 1 ? 0.45 : 0.85) : 0);
      o.updateMatrix();
      meshes[2].setMatrixAt(i, o.matrix);
      meshes[2].setColorAt(i, c.set("#f0c958").offsetHSL(0, 0, (s - 1) * 0.15));
    });
    for (const m of meshes) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }, [look, spots, root]);
  useFrame((_, dt) => { if (!calm) time.value += Math.min(dt, 0.05); });

  return <>
    <instancedMesh ref={down} args={[clump, mirror, spots.length]} frustumCulled={false} />
    <instancedMesh ref={up} args={[clump, real, spots.length]} frustumCulled={false} />
    <instancedMesh ref={ears} args={[ear, undefined, spots.length]} frustumCulled={false} visible={look.grain > 0}>
      <meshLambertMaterial emissive="#7a5a14" emissiveIntensity={0.5} />
    </instancedMesh>
  </>;
}

type Bird = { at: [number, number, number]; turn: number; size: number };
const BIRDS: Bird[] = [
  { at: [-2.35, WATER_AT, -3.3], turn: 0.7, size: 1.25 },
  { at: [2.7, WATER_AT, -4.4], turn: -1.1, size: 1.35 },
  { at: [-4.7, WATER_AT, -6.6], turn: 1.9, size: 1.45 },
];
const WHITE = <meshToonMaterial color="#ffffff" emissive="#dfe9f5" emissiveIntensity={0.35} />;
/** An egret, the white bird that follows the farmers here. */
function Egret({ bird, seed, calm }: { bird: Bird; seed: number; calm: boolean }) {
  const neck = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const touched = useRef(-99), time = useRef(0);
  const tube = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(
    [[0, 0], [0.09, 0.06], [0.18, 0.015], [0.28, 0.06]].map(([y, z]) => new THREE.Vector3(0, y, z))), 20, 0.018, 8), []);
  useFrame(({ clock }, dt) => {                              // now and then it looks for a fish
    const t = (clock.elapsedTime + seed * 3.7) % 11, dip = !calm && t < 1.6 ? Math.sin((t / 1.6) * Math.PI) : 0;
    time.current = clock.elapsedTime;
    const age = time.current - touched.current;
    body.current!.position.y = age < 1.1 && !calm ? Math.sin((age / 1.1) * Math.PI) * 0.35 : 0;          // a surprised little jump
    if (neck.current) neck.current.rotation.x = damp(neck.current.rotation.x, dip * 1.75, 9, Math.min(dt, 0.05));
  });
  return <group position={bird.at} rotation-y={bird.turn} scale={bird.size}><Touch id="egret" onTouch={() => { touched.current = time.current; }}><group ref={body}>
    <mesh position-y={0.35}><sphereGeometry args={[0.3, 8, 6]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} /></mesh>
    {[-0.028, 0.028].map((x) => <mesh key={x} position={[x, 0.13, 0]}><cylinderGeometry args={[0.006, 0.006, 0.34, 6]} /><meshToonMaterial color="#3d4250" /></mesh>)}
    <group position-y={0.36} rotation-x={-0.22}>
      <mesh scale={[0.72, 0.75, 1.6]}><sphereGeometry args={[0.1, 18, 12]} />{WHITE}</mesh>
      <mesh position={[0, -0.01, -0.17]} rotation-x={0.3} scale={[0.7, 0.35, 1]}><sphereGeometry args={[0.07, 12, 8]} />{WHITE}</mesh>
    </group>
    <group ref={neck} position={[0, 0.4, 0.12]}>
      <mesh geometry={tube}>{WHITE}</mesh>
      <mesh position={[0, 0.29, 0.075]} scale={[0.8, 0.85, 1.25]}><sphereGeometry args={[0.033, 12, 10]} />{WHITE}</mesh>
      <mesh position={[0, 0.282, 0.16]} rotation-x={Math.PI / 2}><coneGeometry args={[0.01, 0.11, 8]} /><meshToonMaterial color="#f2a93b" /></mesh>
      {[-1, 1].map((d) => <mesh key={d} position={[d * 0.024, 0.297, 0.095]}><sphereGeometry args={[0.0055, 8, 6]} /><meshBasicMaterial color="#33302e" /></mesh>)}
    </group>
  </group></Touch></group>;
}

export default function RiceField({ stage, calm, grass, rain }: { stage: number; calm: boolean; grass: string; rain: boolean }) {
  return <>
    <Paths grass={grass} />
    <Rice stage={stage} calm={calm} />
    <Water calm={calm} rain={rain} />
    {BIRDS.map((b, i) => <Egret key={i} bird={b} seed={i} calm={calm} />)}
  </>;
}
