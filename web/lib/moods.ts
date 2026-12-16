// One entry per OLED face. Names and words match firmware/naweerah/face.h, and the
// words are exactly what her voice says. python/tests checks that they stay the same.
export const FACES = ["boot", "happy", "dry", "wet", "watering", "cooldown", "hot", "cold", "dark", "error", "offline", "stop", "wink"] as const;
export type Face = (typeof FACES)[number];

// Parts of the model's face. Eyes, brows and mouth move separately, so she can smile with open eyes.
export const MORPHS = ["BRW_Angry", "BRW_Fun", "BRW_Joy", "BRW_Sorrow", "BRW_Surprised", "EYE_Angry", "EYE_Close", "EYE_Close_R", "EYE_Joy", "EYE_Joy_R",
  "EYE_Sorrow", "EYE_Surprised", "EYE_Extra", "MTH_Up", "MTH_Down", "MTH_Angry", "MTH_Fun", "MTH_Joy", "MTH_Sorrow", "MTH_Surprised", "MTH_A", "MTH_U", "MTH_O", "HA_Fung1_Up"] as const;
export type Morph = (typeof MORPHS)[number];

export type Mood = {
  says: string;                                   // what her voice says, same as the OLED
  plain: string;                                  // always plain English too
  look: Partial<Record<Morph, number>>;
  pose: "idle" | "cheer" | "droop" | "pour" | "shiver" | "fan" | "sleep" | "pout" | "look" | "tea";
  ears: number;                                   // 1 = up, 0 = floppy
  blush: number;
};

export const MOODS: Record<Face, Mood> = {
  boot:     { says: "Ohayou gozaimasu!", plain: "Good morning! Waking up.", look: { BRW_Fun: 1, MTH_Joy: 0.8, HA_Fung1_Up: 1 }, pose: "cheer", ears: 1, blush: 0.6 },
  happy:    { says: "Ureshii na~", plain: "I'm happy. The soil is just right.", look: { BRW_Fun: 1, MTH_Fun: 1, HA_Fung1_Up: 1 }, pose: "idle", ears: 1, blush: 0.8 },
  dry:      { says: "Mou ugokenai ya...", plain: "So thirsty. The soil is dry.", look: { BRW_Sorrow: 1, EYE_Sorrow: 0.6, MTH_Sorrow: 0.7 }, pose: "droop", ears: 0.1, blush: 0.5 },
  wet:      { says: "Fura fura~...", plain: "Dizzy! The soil is too wet.", look: { BRW_Sorrow: 0.8, EYE_Surprised: 0.4, MTH_U: 0.7 }, pose: "look", ears: 0.6, blush: 0.5 },
  watering: { says: "Ima tasukeru kara ne!", plain: "Here comes help! Watering now.", look: { BRW_Joy: 0.8, MTH_Joy: 1, HA_Fung1_Up: 1 }, pose: "pour", ears: 1, blush: 1 },
  cooldown: { says: "Mattete ne!", plain: "Wait for me. The water is soaking in.", look: { BRW_Fun: 0.6, MTH_Up: 0.8 }, pose: "tea", ears: 0.9, blush: 0.6 },
  hot:      { says: "Chotto yabai kamo...", plain: "This might be bad. It is very hot.", look: { BRW_Sorrow: 0.9, EYE_Sorrow: 0.5, MTH_A: 0.55 }, pose: "fan", ears: 0.2, blush: 1 },
  cold:     { says: "Chotto kitsui ya...", plain: "This is a bit rough. It is too cold.", look: { BRW_Sorrow: 1, EYE_Extra: 1, MTH_Sorrow: 0.5 }, pose: "shiver", ears: 0.2, blush: 0.9 },
  dark:     { says: "Ato onegai ne...", plain: "I leave the rest to you. It is dark, sleepy time.", look: { BRW_Fun: 0.4, EYE_Close: 1, MTH_U: 0.2 }, pose: "sleep", ears: 0.5, blush: 0.6 },
  error:    { says: "Mazui yo~!", plain: "Uh-oh, sensor error. Watering is blocked until it is fixed.", look: { BRW_Surprised: 1, EYE_Surprised: 0.9, MTH_Surprised: 0.9 }, pose: "look", ears: 0.4, blush: 0 },
  offline:  { says: "Maigo nano nya?", plain: "Are you lost? I cannot hear the plant station.", look: { BRW_Sorrow: 0.6, EYE_Surprised: 0.3, MTH_O: 0.35 }, pose: "look", ears: 0.9, blush: 0.4 },
  stop:     { says: "Ryoukai desu!", plain: "Understood! Stopped by hand.", look: { BRW_Angry: 0.8, EYE_Angry: 0.4, MTH_Angry: 0.5 }, pose: "pout", ears: 0.4, blush: 1 },
  wink:     { says: "Ganbarou ne!", plain: "Let's do our best! Everything is fine.", look: { BRW_Joy: 1, EYE_Joy_R: 1, MTH_Joy: 0.9, HA_Fung1_Up: 1 }, pose: "cheer", ears: 1, blush: 1 },
};

export const isFace = (value: unknown): value is Face => FACES.includes(value as Face);
