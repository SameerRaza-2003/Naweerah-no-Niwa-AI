"use client";
import { MOODS } from "@/lib/moods";
import { currentFace, pumping, useStation } from "@/lib/station";

/** What she says, and the same thing in plain English. */
export default function Words() {
  const face = useStation(currentFace);
  const notice = useStation((s) => s.notice);
  const practice = useStation((s) => !s.preview && pumping(s) && Boolean(s.status?.practice));
  const mood = MOODS[face];
  return <div className="bubble" key={notice ?? face} role="status">
    {!notice && <strong>{mood.says}</strong>}
    <span>{notice ?? (practice ? "Practice run. No pump is connected yet, so no water flows." : mood.plain)}</span>
  </div>;
}
