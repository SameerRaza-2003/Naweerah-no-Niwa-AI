"use client";
// Wraps anything on the farm that answers to a tap. Each one hides a small true story.
import { useCursor } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import { useState } from "react";
import { discover, getState, type Secret } from "@/lib/station";

export default function Touch({ id, onTouch, children }: { id: Secret; onTouch?: () => void; children: React.ReactNode }) {
  const [over, setOver] = useState(false);
  useCursor(over);
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 8 || !getState().entered) return;          // a drag turns the camera
    e.stopPropagation();
    onTouch?.();
    discover(id);
  };
  return <group onClick={click} onPointerOver={(e) => { if (getState().entered) { e.stopPropagation(); setOver(true); } }} onPointerOut={() => setOver(false)}>{children}</group>;
}
