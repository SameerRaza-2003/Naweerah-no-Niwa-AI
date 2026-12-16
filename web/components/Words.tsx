"use client";
import { MOODS } from "@/lib/moods";
import { currentFace, pumping, useStation } from "@/lib/station";

/** The plant thanks her while it is being watered. */
export function PlantWords() {
  const thanking = useStation((s) => s.thanking);
  return thanking ? <div className="bubble thanks" role="status"><strong>Shukriya, Naweerah jee!</strong><span>Thank you, Naweerah!</span></div> : null;
}

/** What she says, and the same thing in plain English. */
export default function Words() {
  const face = useStation(currentFace);
  const notice = useStation((s) => s.notice);
  const practice = useStation((s) => !s.preview && pumping(s) && Boolean(s.status?.practice));
  const mood = MOODS[face];
  // Her face follows the soil cut-off on the Arduino, so an advisor may still want water while she is happy
  const keen = useStation((s) => !s.preview && s.connected && Boolean(s.status?.online && s.status.advice) ? s.mode : null);
  const plain = keen && (face === "happy" || face === "wink") ? `I feel fine, but the ${keen === "rice" ? "decision tree" : "fuzzy logic"} would give some water.` : mood.plain;
  return <div className="bubble" key={notice ?? face} role="status">
    {!notice && <strong>{mood.says}</strong>}
    <span>{notice ?? (practice ? "Practice run. No pump is connected yet, so no water flows." : plain)}</span>
  </div>;
}
