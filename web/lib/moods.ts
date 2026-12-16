// One entry per OLED face. The names match firmware/naweerah/face.h exactly.
export const FACES = ["boot", "happy", "dry", "wet", "watering", "cooldown", "hot", "cold", "dark", "error", "offline", "stop", "wink"] as const;
export type Face = (typeof FACES)[number];

export type Mood = {
  says: string;                                   // catgirl talk, same as the OLED
  plain: string;                                  // always plain English too
  expression: Partial<Record<"happy" | "angry" | "sad" | "relaxed" | "blink" | "blinkRight" | "aa" | "oh" | "ou", number>>;
  pose: "idle" | "cheer" | "droop" | "pour" | "shiver" | "fan" | "sleep" | "pout" | "look" | "tea";
  ears: number;                                   // 1 = up, 0 = floppy
  blush: number;
  emote: string;
};

export const MOODS: Record<Face, Mood> = {
  boot:     { says: "Ohayou~ nya!", plain: "Waking up.", expression: { happy: 0.5, aa: 0.3 }, pose: "cheer", ears: 1, blush: 0.6, emote: "☀️" },
  happy:    { says: "Kimochi ii nya~", plain: "The soil is just right.", expression: { happy: 1 }, pose: "idle", ears: 1, blush: 0.9, emote: "💕" },
  dry:      { says: "Nodo kawaita nyaa...", plain: "The soil is dry. The plant needs water.", expression: { sad: 1 }, pose: "droop", ears: 0.1, blush: 0.5, emote: "💧" },
  wet:      { says: "Mizu oosugi nya!", plain: "The soil is too wet. No more water for now.", expression: { sad: 0.5, ou: 0.6 }, pose: "look", ears: 0.6, blush: 0.5, emote: "🌀" },
  watering: { says: "Mizu mizu~!", plain: "Watering the plant now.", expression: { happy: 1, aa: 0.35 }, pose: "pour", ears: 1, blush: 1, emote: "💦" },
  cooldown: { says: "Chotto matte nya", plain: "Resting so the water can soak in.", expression: { relaxed: 1 }, pose: "tea", ears: 0.8, blush: 0.6, emote: "🍵" },
  hot:      { says: "Atsui nya~", plain: "It is very hot out here.", expression: { sad: 0.4, aa: 0.5 }, pose: "fan", ears: 0.2, blush: 1, emote: "🥵" },
  cold:     { says: "Samui nya~", plain: "It is too cold for the plant.", expression: { sad: 0.5, blink: 0.75 }, pose: "shiver", ears: 0.2, blush: 0.9, emote: "❄️" },
  dark:     { says: "Oyasumi nya...", plain: "It is dark, so it is sleepy time.", expression: { relaxed: 0.4, blink: 1 }, pose: "sleep", ears: 0.5, blush: 0.6, emote: "💤" },
  error:    { says: "Nya!? Nani kore!?", plain: "Sensor error. Watering is blocked until it is fixed.", expression: { angry: 0.2, sad: 0.5, oh: 0.8 }, pose: "look", ears: 0.5, blush: 0, emote: "⚠️" },
  offline:  { says: "Moshi moshi? nya?", plain: "Offline. I cannot hear the plant station.", expression: { sad: 0.3, ou: 0.4 }, pose: "look", ears: 0.9, blush: 0.4, emote: "❓" },
  stop:     { says: "Hai! STOP nya!", plain: "Watering was stopped by hand.", expression: { angry: 0.8 }, pose: "pout", ears: 0.4, blush: 1, emote: "✋" },
  wink:     { says: "Ganbare nya~!", plain: "Everything is fine. Just saying hi!", expression: { happy: 0.5, blinkRight: 1 }, pose: "cheer", ears: 1, blush: 1, emote: "✨" },
};

export const isFace = (value: unknown): value is Face => FACES.includes(value as Face);
