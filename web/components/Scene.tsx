"use client";
import { OrbitControls } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useRef } from "react";
import * as THREE from "three";
import type { Mode } from "@/lib/station";
import Naweerah from "./Naweerah";
import Plant from "./Plant";
import World, { PHONE } from "./World";

/** Slides the picture sideways so an open panel never covers Naweerah, and looks wider on a narrow phone. */
function Framing({ panel, entered }: { panel: boolean; entered: boolean }) {
  const shift = useRef(0), down = useRef(0);
  useFrame(({ camera, size }, dt) => {
    shift.current = THREE.MathUtils.damp(shift.current, panel && size.width > 900 ? 115 : 0, 5, dt);
    down.current = THREE.MathUtils.damp(down.current, size.width > 480 ? 0 : !entered ? size.height * 0.2 : panel ? 0 : -70, 5, dt);       // room for her words on a phone
    const c = camera as THREE.PerspectiveCamera, narrow = Math.max(1, 0.95 / (size.width / size.height));
    c.fov = Math.min(62, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(16)) * narrow)));
    c.setViewOffset(size.width, size.height, shift.current, down.current, size.width, size.height);
  });
  return null;
}

function Loaded({ done }: { done: () => void }) {
  useEffect(done, [done]);
  return null;
}

type Props = { mode: Mode; stage: number; panel: boolean; calm: boolean; ready: boolean; onLoaded: () => void; onPlant: () => void };

export default function Scene({ mode, stage, panel, calm, ready, onLoaded, onPlant }: Props) {
  return <Canvas shadows dpr={[1, PHONE ? 1.5 : 1.75]} camera={{ position: [0.25, 1.4, 5.3], fov: 32, near: 0.1, far: 200 }} gl={{ toneMapping: THREE.NoToneMapping }}>
    <World calm={calm} mode={mode} stage={stage} />
    <Suspense fallback={null}>
      <Plant ready={ready} onOpen={onPlant} calm={calm} rice={mode === "rice" ? stage : 0} />
      <Naweerah calm={calm} ready={ready} />
      <Loaded done={onLoaded} />
    </Suspense>
    <Framing panel={panel} entered={ready} />
    <OrbitControls target={[0.05, 1.08, 0]} enablePan={false} minDistance={3.4} maxDistance={7.5}
      minPolarAngle={1.05} maxPolarAngle={1.6} minAzimuthAngle={-0.9} maxAzimuthAngle={0.9} enableDamping={!calm} />
  </Canvas>;
}
