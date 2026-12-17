"use client";
// A speech bubble that floats over someone in the 3D farm, but never hides under the cards on top
// of the page, and never runs off the side of a small screen.
import { Html } from "@react-three/drei";
import { useMemo, useRef } from "react";
import * as THREE from "three";

const KEEP_CLEAR = ".brand, .tools, .modes, header .menu";
const GAP = 8;

export default function SafeBubble({ position, avoid = "", children }: { position?: [number, number, number]; avoid?: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const point = useMemo(() => new THREE.Vector3(), []);
  const place = (object: THREE.Object3D, camera: THREE.Camera, size: { width: number; height: number }) => {
    point.setFromMatrixPosition(object.matrixWorld).project(camera);
    let x = (point.x + 1) / 2 * size.width, y = (1 - point.y) / 2 * size.height;
    const el = box.current;
    if (!el || !el.offsetHeight) return [x, y];
    const w = el.offsetWidth, h = el.offsetHeight;                 // the bubble sits just above (x, y)
    x = Math.min(size.width - w / 2 - GAP, Math.max(w / 2 + GAP, x));
    const cards = [...document.querySelectorAll(avoid ? `${KEEP_CLEAR}, ${avoid}` : KEEP_CLEAR)]
      .map((c) => c.getBoundingClientRect()).filter((r) => r.width && r.bottom < size.height * 0.6).sort((a, b) => a.top - b.top);
    for (const r of cards) {                                       // below each card it would touch
      const across = x + w / 2 > r.left - GAP && x - w / 2 < r.right + GAP, down = y > r.top - GAP && y - h < r.bottom + GAP;
      if (across && down) y = r.bottom + GAP + h;
    }
    return [x, y];
  };
  return <Html position={position} center calculatePosition={place} zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
    <div ref={box} style={{ transform: "translateY(-50%)", paddingBottom: 12 }}>{children}</div>
  </Html>;
}
