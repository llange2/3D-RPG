import { activePackId, type PackId } from "../assets/pack";

/**
 * The people of the hand-built maps (campaign items 48 to 60, 82, 90 and 106 to 108). The old game stood a rigged, animated
 * model on each of them (`entities.py add_item`, `UrsinaActor`) and only fell back to the static `personas/*.obj` without
 * Ursina actors. Pure data: the asset pipeline and the game both read it.
 */
export interface Persona {
  /** File under `old_code/resources/objects/personas/animated`, without `.glb`. */
  file: string;
  /** The clip they loop (`anim_name`): they chat, bow, squat or just stand. */
  idle: string;
  /** Size as the old game set it (`scale=`). */
  scale: number;
}

export const PERSONAS: Record<number, Persona> = {
  48: { file: "Cartographer", idle: "Stand_and_Chat", scale: 1.3 },
  49: { file: "Job Offerer", idle: "Stand_and_Chat", scale: 1.3 },
  50: { file: "Guild Apprentice", idle: "Idle_13", scale: 1.2 },
  51: { file: "Sailor", idle: "Stand_and_Chat", scale: 1.3 },
  52: { file: "Lord", idle: "Stand_and_Chat", scale: 1.3 },
  53: { file: "Monk", idle: "Stand_and_Chat", scale: 1.3 },
  54: { file: "Weapon Master", idle: "Lower_Weapon_Look_Raise", scale: 1.3 },
  55: { file: "Body Builder", idle: "air_squat", scale: 1.3 },
  56: { file: "Mountaineer", idle: "Stand_and_Chat", scale: 1.3 },
  57: { file: "Explorer", idle: "Gentlemans_Bow", scale: 1.3 },
  58: { file: "Good King", idle: "Stand_and_Chat", scale: 1.3 },
  59: { file: "Neutral King", idle: "Stand_and_Chat", scale: 1.3 },
  60: { file: "Evil King", idle: "Stand_and_Chat", scale: 1.3 },
  82: { file: "Skull Miser", idle: "Stand_and_Chat", scale: 1.3 },
  90: { file: "Seth Squirm", idle: "Idle_13", scale: 1.5 },
  106: { file: "Generic 1", idle: "Idle_11", scale: 1.2 },
  107: { file: "Generic 2", idle: "Idle_11", scale: 1.2 },
  108: { file: "Generic 3", idle: "Idle_11", scale: 1.2 },
  // the quartermaster of the town of level 3 (55th playtest, point 14): the user's own model, `tools/assets/sources/models/Quartermaster.glb` (`new:` = that folder)
  311: { file: "new:Quartermaster", idle: "Stand_and_Chat", scale: 1.3 },
};

/**
 * The Persona of a person of Fantastic Islands (1.3.17, the user's files `0xx_*.glb`, built into the pack from `tools/assets/sources-packs/fantastic/models`): a Mixamo rig that is 1.9 high at scale 1,
 * with its own idle clip. `name` is how the game calls the person there (the objects, the showcase and every text, `personaName`); it is the old name where nothing changed.
 */
export interface FantasticPersona extends Persona {
  name: string;
}

/** The people of Fantastic Islands that Classic does not have: two more villagers like Generic 1 to 3 (`000_Generic_4/5.glb`, ids chosen here: 312 and 313 are free item numbers, 311 is the quartermaster). */
export const GENERIC_4_PERSONA = 312;
export const GENERIC_5_PERSONA = 313;

/**
 * The people of Fantastic Islands: a new model for each person of Classic's table that the user delivered a file for, and the two new villagers. A person that is not here is Classic's (`personaOf`):
 * the Cartographer, the Lord, the Monk, the Explorer, the Neutral King and the quartermaster keep their models. `scale` is Classic's times 0.9: the new figures are 1.9 high at scale 1 (the quartermaster's is 1.7), so they stand as tall as the people of the old maps (1.3 -> 1.16, 1.2 -> 1.07).
 * The names changed for 49 (Job Offerer -> Worker), 50 (Guild Apprentice -> Apprentice), 56 (Mountaineer -> Cave Explorer), 82 (Skull Miser -> Collector) and 90 (Seth Squirm -> Scholar).
 */
export const FANTASTIC_PERSONAS: Readonly<Record<number, FantasticPersona>> = {
  49: { file: "new:Worker", name: "Worker", idle: "Idle_02", scale: 1.16 },
  // (the apprentice casts a spell: a few glints of magic rise from his hand, `Game.handGlints`)
  50: { file: "new:Apprentice", name: "Apprentice", idle: "mage_soell_cast_5", scale: 1.07 },
  51: { file: "new:Sailor", name: "Sailor", idle: "Stand_and_Chat", scale: 1.16 },
  54: { file: "new:Weapon_Master", name: "Weapon Master", idle: "Idle_4", scale: 1.16 },
  55: { file: "new:Body_Builder", name: "Body Builder", idle: "Idle_4", scale: 1.16 },
  56: { file: "new:Cave_Explorer", name: "Cave Explorer", idle: "Stand_and_Chat", scale: 1.16 },
  58: { file: "new:Good_King", name: "Good King", idle: "Idle_4", scale: 1.16 },
  60: { file: "new:Evil_King", name: "Evil King", idle: "Idle_4", scale: 1.16 },
  82: { file: "new:Collector", name: "Collector", idle: "Idle_4", scale: 1.16 },
  90: { file: "new:Scholar", name: "Scholar", idle: "Stand_and_Chat", scale: 1.16 },
  106: { file: "new:Generic_1", name: "Generic 1", idle: "Idle_8", scale: 1.07 },
  107: { file: "new:Generic_2", name: "Generic 2", idle: "Idle_15", scale: 1.07 },
  108: { file: "new:Generic_3", name: "Generic 3", idle: "Idle", scale: 1.07 },
  [GENERIC_4_PERSONA]: { file: "new:Generic_4", name: "Generic 4", idle: "Idle_9", scale: 1.07 },
  [GENERIC_5_PERSONA]: { file: "new:Generic_5", name: "Generic 5", idle: "Idle_9", scale: 1.07 },
};

/** The villagers that stand in the streets of Fantastic Islands' towns: Classic's three and the two new ones. */
export const FANTASTIC_VILLAGERS: readonly number[] = [106, 107, 108, GENERIC_4_PERSONA, GENERIC_5_PERSONA];

/** The person of an item number in a version (`pack` is the version being played), or undefined. */
export function personaOf(item: number, pack: PackId = activePackId()): Persona | undefined {
  return (pack === "fantastic" ? FANTASTIC_PERSONAS[item] : undefined) ?? PERSONAS[item];
}

/** The item numbers of all the people of a version, ascending (the showcase shows each of them). */
export function personaItems(pack: PackId = activePackId()): number[] {
  return [...new Set([...Object.keys(PERSONAS), ...(pack === "fantastic" ? Object.keys(FANTASTIC_PERSONAS) : [])].map(Number))].sort((a, b) => a - b);
}

/** The names Classic calls the people of old maps by where Fantastic Islands changed them (`personaName`, the texts that name a person). */
const CLASSIC_NAMES: Readonly<Record<number, string>> = { 49: "Job Offerer", 50: "Guild Apprentice", 56: "Mountaineer", 82: "Skull Miser", 90: "Seth Squirm" };

/** What the game calls a person in the version being played: the new name in Fantastic Islands, Classic's old one (the file's name) elsewhere. */
export function personaName(item: number, pack: PackId = activePackId()): string {
  const fantastic = pack === "fantastic" ? FANTASTIC_PERSONAS[item] : undefined;
  return fantastic?.name ?? CLASSIC_NAMES[item] ?? PERSONAS[item]?.file ?? `Person ${item}`;
}

/**
 * Names of persons in a text of the old game (the campaign's quest list says "Skull Miser" where Fantastic Islands has the Collector) in the words of the version: the display of a text that the
 * tables hold, so that a person has one name everywhere. Classic's text stays as it is.
 */
export function personaText(text: string, pack: PackId = activePackId()): string {
  if (pack !== "fantastic") return text;
  let out = text;
  for (const item of [82, 90, 49, 50, 56]) out = out.split(CLASSIC_NAMES[item]!).join(personaName(item, pack));
  return out;
}

/** Personas share the monster registry (same rig, same renderer); their ids start here so they cannot clash with the 91 monsters. */
export const PERSONA_BASE = 1000;

export const personaModelId = (item: number): number => PERSONA_BASE + item;

/**
 * What the old game added to a cell's rotation for each clip so that the actor faces the way the cell says (`g.ANIMATION`; the
 * clips of the personas are the ones listed). Ursina and Babylon import glTF mirrored in different axes, which turns a model by
 * 180 degrees: `personaYaw` accounts for it.
 */
const ANIMATION_YAW: Record<string, number> = {
  air_squat: 180,
  Gentlemans_Bow: 180,
  Idle_11: 180,
  Idle_13: 135,
  Lower_Weapon_Look_Raise: 180,
  Stand_and_Chat: 135,
};

/** Yaw in degrees of a persona on a cell with rotation `cellRotation` (0 = north, 90 = east), for Babylon. */
export function personaYaw(item: number, cellRotation: number): number {
  const clip = personaOf(item)?.idle ?? "";
  return (((cellRotation + (ANIMATION_YAW[clip] ?? 180) + 180) % 360) + 360) % 360;
}
