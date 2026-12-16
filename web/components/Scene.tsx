"use client";
import { OrbitControls } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useRef } from "react";
import * as THREE from "three";
import Naweerah from "./Naweerah";
import Plant from "./Plant";
import World from "./World";

/** Slides the picture sideways so an open panel never covers Naweerah. */
function Framing({ panel }: { panel: boolean }) {
  const shift = useRef(0);
  useFrame(({ camera, size }, dt) => {
    shift.current = THREE.MathUtils.damp(shift.current, panel && size.width > 900 ? 115 : 0, 5, dt);
    (camera as THREE.PerspectiveCamera).setViewOffset(size.width, size.height, shift.current, 0, size.width, size.height);
  });
  return null;
}

function Loaded({ done }: { done: () => void }) {
  useEffect(done, [done]);
  return null;
}

type Props = { panel: boolean; calm: boolean; ready: boolean; onLoaded: () => void; onPlant: () => void };

export default function Scene({ panel, calm, ready, onLoaded, onPlant }: Props) {
  return <Canvas shadows dpr={[1, 1.75]} camera={{ position: [0.25, 1.4, 5.3], fov: 32, near: 0.1, far: 200 }} gl={{ toneMapping: THREE.NoToneMapping }}>
    <World calm={calm} />
    <Suspense fallback={null}>
      <Plant onOpen={onPlant} calm={calm} />
      <Naweerah calm={calm} ready={ready} />
      <Loaded done={onLoaded} />
    </Suspense>
    <Framing panel={panel} />
    <OrbitControls target={[0.05, 1.08, 0]} enablePan={false} minDistance={3.4} maxDistance={7.5}
      minPolarAngle={1.05} maxPolarAngle={1.6} minAzimuthAngle={-0.9} maxAzimuthAngle={0.9} enableDamping={!calm} />
  </Canvas>;
}
