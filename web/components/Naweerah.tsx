"use client";
// Naweerah herself. The body is a free VRoid model (see public/models/CREDITS.md);
// ears, tail, blush and watering can are added here.
import { VRMLoaderPlugin, VRMUtils, type VRM, type VRMHumanBoneName } from "@pixiv/three-vrm";
import { Html, useCursor } from "@react-three/drei";
import { createPortal, useFrame, useLoader } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MOODS, MORPHS, type Morph } from "@/lib/moods";
import { playPat } from "@/lib/sounds";
import { currentFace, getState, pumping, setState } from "@/lib/station";
import Words from "./Words";
import { PLANT_AT } from "./Plant";

const SIZE = 1.3;
const HOME = new THREE.Vector3(-0.7, 0, 0.1);
const BY_PLANT = new THREE.Vector3(-0.1, 0, 0.2);
const CAN_SPOT = new THREE.Vector3(-1.22, 0.085, 0.42);      // the can waits here, in the grass beside her
const HAIR = "#8a5f49";
const DROPS = 46;
const { damp } = THREE.MathUtils;
const PATTED: Partial<Record<Morph, number>> = { BRW_Joy: 1, EYE_Joy: 1, MTH_Joy: 0.8, HA_Fung1_Up: 1 };      // the one time she smiles with closed eyes

// Arm angles in radians: l/r = side, z = down, y = forward, e = elbow (above 1 = folded forward)
type Pose = Record<"lz" | "ly" | "le" | "rz" | "ry" | "re" | "head" | "tilt" | "spine", number>;
const REST: Pose = { lz: 1.22, ly: 0, le: 0.15, rz: -1.22, ry: 0, re: -0.15, head: 0, tilt: 0, spine: 0 };
const POSES: Record<string, Partial<Pose>> = {
  idle: { tilt: 0.06 },
  cheer: { lz: -0.75, le: -0.7, tilt: -0.1 },
  droop: { head: 0.28, tilt: 0.1, spine: 0.1 },
  pour: { rz: -0.35, ry: 1.25, re: 0.1, head: 0.14, spine: 0.06 },
  carry: { rz: -0.62, ry: 0.5, re: 0.1 },                    // the can stays clear of her skirt
  shiver: { lz: 1.05, ly: -0.85, le: -1.5, rz: -1.05, ry: 0.85, re: 1.5, head: 0.14, spine: 0.08 },
  fan: { lz: 0.75, ly: -0.5, le: -1.9, head: -0.06, tilt: 0.12 },
  sleep: { head: 0.34, tilt: 0.16, spine: 0.06 },
  pout: { lz: 0.95, le: 0.95, tilt: -0.08, head: 0.05 },
  look: { lz: 0.95, ly: -0.6, le: -1.7, tilt: 0.16 },
  tea: { lz: 1.05, ly: -0.65, le: -1.45, head: 0.05 },
};

function makeEar(scale: number) {
  const s = new THREE.Shape();
  s.moveTo(-0.5, 0);
  s.bezierCurveTo(-0.48, 0.45, -0.22, 0.9, 0.02, 1.05);
  s.bezierCurveTo(0.2, 0.9, 0.48, 0.45, 0.5, 0);
  s.quadraticCurveTo(0, -0.18, -0.5, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 4, curveSegments: 14 });
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - p.getX(i) ** 2 * 0.9);      // cupped
  g.scale(scale, scale, scale);
  g.computeVertexNormals();
  return g;
}

const FINGERS = ["Index", "Middle", "Ring", "Little"].flatMap((f) => ["Proximal", "Intermediate"].map((j) => `right${f}${j}`)) as VRMHumanBoneName[];

type Groups = React.RefObject<(THREE.Group | null)[]>;

function Ears({ ears }: { ears: Groups }) {
  const outer = useMemo(() => makeEar(0.092), []);
  const inner = useMemo(() => makeEar(0.058), []);
  // The model's own head space looks along -z, so "front" is negative here
  return <>{[-1, 1].map((d, i) => (
    <group key={d} position={[d * 0.074, 0.218, 0]} rotation={[0, Math.PI + d * -0.2, 0]}>
      <group ref={(g) => { ears.current[i] = g; }}>
        <mesh geometry={outer} castShadow><meshToonMaterial color={HAIR} /></mesh>
        <mesh geometry={inner} position={[0, 0.008, 0.0125]}><meshToonMaterial color="#ffb3c7" /></mesh>
      </group>
    </group>))}</>;
}

const JOINTS = 11;
function Tail({ joints }: { joints: Groups }) {
  const part = (i: number): React.ReactNode => i === JOINTS ? null : (
    <group key={i} position-y={i ? 0.048 : 0} ref={(g) => { joints.current[i] = g; }}>
      <mesh position-y={0.024} castShadow>
        <capsuleGeometry args={[0.021 + Math.sin((i / (JOINTS - 1)) * Math.PI) * 0.009, 0.04, 6, 12]} />
        <meshToonMaterial color={i > JOINTS - 4 ? "#fff3e6" : HAIR} />
      </mesh>
      {part(i + 1)}
    </group>);
  return <group position={[0, 0.03, 0.08]} rotation-x={1.75}>{part(0)}</group>;
}

function WateringCan() {
  return <group>
    <mesh castShadow><cylinderGeometry args={[0.075, 0.085, 0.13, 24]} /><meshToonMaterial color="#ff9fc0" /></mesh>
    <mesh position-y={0.066}><cylinderGeometry args={[0.079, 0.079, 0.012, 24]} /><meshToonMaterial color="#fff3f7" /></mesh>
    <mesh position={[0, 0.03, 0.15]} rotation-x={0.95}><cylinderGeometry args={[0.013, 0.021, 0.2, 12]} /><meshToonMaterial color="#ff9fc0" /></mesh>
    <mesh position={[0, 0.093, 0.238]} rotation-x={0.95}><cylinderGeometry args={[0.036, 0.018, 0.03, 16]} /><meshToonMaterial color="#fff3f7" /></mesh>
    <mesh position={[0, 0.07, 0]} rotation-y={Math.PI / 2}><torusGeometry args={[0.068, 0.0085, 8, 22, Math.PI]} /><meshToonMaterial color="#fff3f7" /></mesh>
    {[-1, 1].map((d) => <group key={d} position-x={d * 0.082}>
      {[0, 1, 2, 3, 4].map((i) => <mesh key={i} position={[0, Math.sin(i * 1.257) * 0.021, Math.cos(i * 1.257) * 0.021]}><sphereGeometry args={[0.0125, 10, 8]} /><meshToonMaterial color="#ffffff" /></mesh>)}
      <mesh position-x={d * 0.004}><sphereGeometry args={[0.011, 10, 8]} /><meshToonMaterial color="#ffd257" /></mesh>
    </group>)}
  </group>;
}

export default function Naweerah({ calm, ready }: { calm: boolean; ready: boolean }) {
  const gltf = useLoader(GLTFLoader, "/models/naweerah.vrm", (l) => { l.register((p) => new VRMLoaderPlugin(p)); });
  const vrm = gltf.userData.vrm as VRM;
  const root = useRef<THREE.Group>(null);
  const can = useRef<THREE.Group>(null);
  const bubble = useRef<THREE.Group>(null);
  const water = useRef<THREE.InstancedMesh>(null);
  const ears = useRef<(THREE.Group | null)[]>([]);
  const tail = useRef<(THREE.Group | null)[]>([]);
  const blush = useRef<(THREE.Mesh | null)[]>([]);
  const anim = useRef({ pose: { ...REST }, expr: {} as Partial<Record<Morph, number>>, ear: 1, blush: 0.6, tilt: 0, pour: 0, held: 0, pat: -10, seen: 0, blinkAt: 2, yaw: 0.25 });
  const tmp = useMemo(() => ({ hand: new THREE.Vector3(), palm: new THREE.Vector3(), tip: new THREE.Vector3(), end: new THREE.Vector3(), o: new THREE.Object3D(), gaze: new THREE.Object3D() }), []);
  const [hover, setHover] = useState(false);
  useCursor(hover);

  const bones = useMemo(() => {
    if (!vrm.scene.userData.prepared) {
      VRMUtils.rotateVRM0(vrm);
      vrm.scene.userData.prepared = true;
    }
    vrm.scene.traverse((m) => {
      m.frustumCulled = false;
      if ((m as THREE.Mesh).isMesh) { m.castShadow = true; m.raycast = () => {}; }
    });
    // VRoid keeps these names on the mesh parts, where three.js does not look
    type Named = { extras?: { targetNames?: string[] } };
    const names = (gltf.parser.json.meshes as (Named & { primitives: Named[] })[])
      .map((m) => m.extras?.targetNames ?? m.primitives[0].extras?.targetNames).find(Boolean) ?? [];
    const faces: { weights: number[]; at: Partial<Record<Morph, number>> }[] = [];
    vrm.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.morphTargetInfluences?.length) return;
      const at: Partial<Record<Morph, number>> = {};
      for (const k of MORPHS) { const i = names.findIndex((n) => n.endsWith(`Fcl_${k}`)); if (i >= 0) at[k] = i; }
      faces.push({ weights: m.morphTargetInfluences, at });
    });
    const raw = (n: VRMHumanBoneName) => vrm.humanoid.getRawBoneNode(n)!;
    return { head: raw("head"), hips: raw("hips"), hand: raw("rightHand"), palm: raw("rightMiddleProximal"), faces };
  }, [vrm, gltf]);

  useFrame(({ clock, pointer, camera }, rawDt) => {
    const dt = Math.min(rawDt, 0.05), t = clock.elapsedTime, s = getState(), q = anim.current;
    const mood = MOODS[currentFace(s)], on = pumping(s);
    if (s.patted !== q.seen) { q.seen = s.patted; q.pat = t; }
    const patted = t - q.pat < 1.8;

    // walk between her spot and the plant
    const group = root.current!;
    const target = on ? BY_PLANT : HOME;
    const gap = target.x - group.position.x;
    const away = Math.abs(gap) > 0.02;
    const holding = on || away;                              // she puts the can down once she is home again
    q.held = THREE.MathUtils.clamp(q.held + (holding ? dt : -dt) / 0.4, 0, 1);
    const walking = away && q.held > 0.95;                   // first pick it up, then walk
    if (walking) group.position.x += Math.sign(gap) * Math.min(Math.abs(gap), dt * 0.85);
    group.position.z = damp(group.position.z, target.z, 4, dt);
    q.yaw = damp(q.yaw, walking ? Math.sign(gap) * 1.25 : on ? 1.12 : 0.25, 7, dt);
    group.rotation.y = q.yaw;
    const hop = !calm && !walking && (mood.pose === "cheer" || patted) ? Math.abs(Math.sin(t * 5)) * 0.035 : 0;
    group.position.y = hop;

    // body
    const pouring = on && !away;
    const aim: Pose = { ...REST, ...POSES[pouring ? "pour" : holding ? "carry" : mood.pose] };
    for (const k of Object.keys(aim) as (keyof Pose)[]) q.pose[k] = damp(q.pose[k], aim[k], 6, dt);
    const p = q.pose;
    const bone = (n: VRMHumanBoneName) => vrm.humanoid.getNormalizedBoneNode(n)!;
    const breathe = calm ? 0 : Math.sin(t * 1.9);
    const shake = !calm && mood.pose === "shiver" ? Math.sin(t * 42) * 0.025 : 0;
    const wave = !calm && !on && mood.pose === "cheer" ? Math.sin(t * 7) * 0.28 : 0;
    const flap = !calm && mood.pose === "fan" ? Math.sin(t * 13) * 0.22 : 0;
    // In this model, leaning forward is a negative x rotation
    const step = walking && !calm ? Math.sin(t * 9) : 0;
    const folded = (v: number) => THREE.MathUtils.clamp((Math.abs(v) - 0.95) / 0.3, 0, 1);
    const lf = folded(p.le), rf = folded(p.re);
    bone("leftUpperArm").rotation.set(step * 0.35, p.ly, p.lz + breathe * 0.015);
    bone("leftLowerArm").rotation.set(0, p.le * lf + flap, p.le * (1 - lf) + wave);
    bone("rightUpperArm").rotation.set(0, p.ry, p.rz - breathe * 0.015);
    bone("rightLowerArm").rotation.set(0, p.re * rf, p.re * (1 - rf));
    for (const f of FINGERS) vrm.humanoid.getNormalizedBoneNode(f)?.rotation.set(0, 0, -0.95 * q.held);     // round the handle
    bone("leftUpperLeg").rotation.x = step * 0.5;
    bone("rightUpperLeg").rotation.x = -step * 0.5;
    bone("leftLowerLeg").rotation.x = Math.max(0, -step) * -0.7;
    bone("rightLowerLeg").rotation.x = Math.max(0, step) * -0.7;
    bone("spine").rotation.set(-p.spine - breathe * 0.012, shake, 0);
    const follows = !pouring && !walking && mood.pose !== "sleep" && mood.pose !== "droop";
    bone("neck").rotation.set(-p.head * 0.5, follows ? pointer.x * 0.22 : 0, p.tilt * 0.4);
    bone("head").rotation.set(-p.head * 0.5 + (follows ? pointer.y * 0.12 : 0), follows ? pointer.x * 0.2 : 0, p.tilt + (calm ? 0 : Math.sin(t * 0.8) * 0.025));

    // face
    if (t > q.blinkAt + 0.14) q.blinkAt = t + 1.8 + Math.random() * 3.5;
    const look = patted ? PATTED : mood.look;
    const blinking = t > q.blinkAt && !look.EYE_Close && !look.EYE_Extra && !look.EYE_Joy && !look.EYE_Joy_R;
    tmp.gaze.position.set(pointer.x * 2.2, 1.1 + pointer.y * 1.1, camera.position.z);
    tmp.gaze.updateMatrixWorld();
    if (vrm.lookAt) vrm.lookAt.target = follows ? tmp.gaze : null;
    vrm.update(dt);
    for (const k of MORPHS) {
      const want = k === "EYE_Close" && blinking ? 1 : look[k] ?? 0;
      const now = q.expr[k] = damp(q.expr[k] ?? 0, want, k === "EYE_Close" ? 32 : 9, dt);
      for (const f of bones.faces) { const i = f.at[k]; if (i !== undefined) f.weights[i] = now; }
    }

    // ears, tail, blush
    q.ear = damp(q.ear, patted ? 0.55 : mood.ears, 7, dt);
    const twitch = !calm && t % 4.3 < 0.28 ? Math.sin((t % 4.3) * 45) * 0.14 : 0;
    ears.current.forEach((g, i) => {
      if (g) g.rotation.set((1 - q.ear) * 0.35, 0, (i ? 1 : -1) * (0.22 + (1 - q.ear) * 1.05 + (i ? twitch : 0)));
    });
    const wag = mood.pose === "cheer" || on || patted ? 5 : mood.pose === "pout" || mood.pose === "look" ? 3.2 : 1.6;
    tail.current.forEach((g, i) => { if (g) g.rotation.set(i ? -0.13 - i * 0.012 : 0, 0, calm ? 0.03 : Math.sin(t * wag - i * 0.42) * (0.1 + i * 0.008)); });
    q.blush = damp(q.blush, patted ? 1 : mood.blush, 5, dt);
    blush.current.forEach((m) => { if (m) (m.material as THREE.MeshBasicMaterial).opacity = q.blush * 0.62; });

    // the can stands in the grass, hangs from her hand, and tips when she pours
    group.updateMatrixWorld(true);
    bones.hand.getWorldPosition(tmp.hand);
    q.tilt = damp(q.tilt, pouring ? 0.62 : 0, 5, dt);
    const c = can.current!;
    const lift = THREE.MathUtils.smoothstep(q.held, 0, 1);
    tmp.hand.lerp(bones.palm.getWorldPosition(tmp.palm), 0.8);        // the grip is in the palm, not at the wrist
    tmp.hand.y -= 0.15 * SIZE;
    c.position.lerpVectors(CAN_SPOT, tmp.hand, lift);
    c.rotation.set(q.tilt, THREE.MathUtils.lerp(0.7, q.yaw, lift), 0, "YXZ");
    c.updateMatrixWorld();
    q.pour = damp(q.pour, pouring && q.tilt > 0.45 ? 1 : 0, 9, dt);
    tmp.tip.set(0, 0.105, 0.255).applyMatrix4(c.matrixWorld);
    tmp.end.set(PLANT_AT.x, 0.85, PLANT_AT.z);
    for (let i = 0; i < DROPS; i++) {
      const u = (t * 1.7 + i / DROPS) % 1;
      tmp.o.position.lerpVectors(tmp.tip, tmp.end, u);
      tmp.o.position.x += Math.sin(i * 12.99) * 0.1 * u;
      tmp.o.position.z += Math.cos(i * 7.3) * 0.08 * u;
      tmp.o.position.y += Math.sin(u * Math.PI) * 0.06;
      tmp.o.scale.setScalar(q.pour * (0.6 + (i % 3) * 0.3));
      tmp.o.updateMatrix();
      water.current!.setMatrixAt(i, tmp.o.matrix);
    }
    water.current!.instanceMatrix.needsUpdate = true;
    water.current!.visible = q.pour > 0.03;

    bubble.current!.position.set(group.position.x, 1.92 + hop, group.position.z);
  });

  const pat = () => { playPat(); setState({ patted: getState().patted + 1 }); };
  return <>
    <group ref={root} position={HOME}>
      <primitive object={vrm.scene} scale={SIZE} />
      <mesh position-y={0.8} onClick={(e) => { e.stopPropagation(); pat(); }}
        onPointerOver={(e) => { e.stopPropagation(); setHover(true); }} onPointerOut={() => setHover(false)}>
        <capsuleGeometry args={[0.28, 1.1, 4, 10]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
    {createPortal(<>
      <Ears ears={ears} />
      {[-1, 1].map((d, i) => <mesh key={d} ref={(m) => { blush.current[i] = m; }} position={[d * 0.052, 0.042, -0.088]} rotation={[0, Math.PI - d * 0.55, 0]} scale={[1.35, 0.75, 1]} renderOrder={5}>
        <circleGeometry args={[0.016, 20]} /><meshBasicMaterial color="#ff6f91" transparent opacity={0.5} depthWrite={false} /></mesh>)}
    </>, bones.head)}
    {createPortal(<Tail joints={tail} />, bones.hips)}
    <group ref={can} scale={SIZE}><WateringCan /></group>
    <instancedMesh ref={water} args={[undefined, undefined, DROPS]} frustumCulled={false}>
      <sphereGeometry args={[0.014, 8, 6]} /><meshBasicMaterial color="#6cc6ff" transparent opacity={0.9} />
    </instancedMesh>
    <group ref={bubble}>{ready && <Bubble />}</group>
  </>;
}

function Bubble() {
  return <Html center zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
    <div style={{ transform: "translateY(-50%)", paddingBottom: 12 }}><Words /></div>
  </Html>;
}
