import type { Season } from "./station";

// Islamabad's year. Must match season_of() in python/simulate_year.py.
export const SEASONS: { id: Season; name: string; months: string; icon: string }[] = [
  { id: "winter", name: "Winter", months: "Dec to Feb", icon: "❄️" },
  { id: "spring", name: "Spring", months: "Mar to Apr", icon: "🌸" },
  { id: "summer", name: "Summer", months: "May to Jun", icon: "🌻" },
  { id: "monsoon", name: "Monsoon", months: "Jul to Sep", icon: "🌧️" },
  { id: "autumn", name: "Autumn", months: "Oct to Nov", icon: "🍂" },
];

export function seasonOfMonth(m: number): Season {
  if (m === 12 || m <= 2) return "winter";
  if (m <= 4) return "spring";
  if (m <= 6) return "summer";
  return m <= 9 ? "monsoon" : "autumn";
}

export const nowSeason = (): Season => seasonOfMonth(new Date().getMonth() + 1);
