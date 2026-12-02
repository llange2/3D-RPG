/**
 * What the animated monsters of the old game hold in their hands: `anim_weapon` (right hand) and `anim_shield` (left hand) of MONSTER_DATA, the
 * skeletons, goblins, castle guards, trolls, ogres and the rest. The models are static ones of the registry (`wpn_*`).
 */
import packEquipmentFile from "./pack-equipment.json";

/** The old model files by the key of the static registry. */
const MODEL_OF_FILE: Record<string, string> = {
  "Sword 1.glb": "wpn_sword1",
  "Sword 2.glb": "wpn_sword2",
  "Sword 3.glb": "wpn_sword3",
  "Shield 1.glb": "wpn_shield1",
  "Shield 2.glb": "wpn_shield2",
  "Shield 3.glb": "wpn_shield3",
  "Axe.glb": "wpn_axe",
  "Battle Hammer.glb": "wpn_hammer",
};

/**
 * The Archer's bow (the user's `Bow.glb`, 52nd playtest, point 6): not an old item, so it is not in `MODEL_OF_FILE`. It is in the left hand of the monsters in `BOW_MONSTERS` for as long as
 * their shooting clip runs, and nowhere else (the old game drew no bow, the Archer mimed one).
 */
export const BOW_MODEL = "wpn_bow";
/** The monsters that shoot with a bow: the Archer (1), the only model with the clip `Archery_Shot_1`. */
export const BOW_MONSTERS: ReadonlySet<number> = new Set([1]);

/**
 * The Evil Ranger's staff (the user's `Wooden_Stick.glb`, bug_fix_79): his new model has a weapon the old table never gave him (`anim_weapon` is empty), so the model is named here.
 * Monsters of this table hold it in the right hand in place of `anim_weapon`.
 */
export const STICK_MODEL = "wpn_stick";
export const STICK_MONSTERS: ReadonlySet<number> = new Set([24]);

/**
 * The Hollow Scarecrow's scythe (monster 96 of Fantastic Islands, the user's `Scythe.glb`, 27. 11. 2026): the model exists in that version's pack only, a monster of Classic never asks for it.
 * Held in the right hand like the staff.
 */
export const SCYTHE_MODEL = "wpn_scythe";
export const SCYTHE_MONSTERS: ReadonlySet<number> = new Set([96]);

/**
 * The attack clips of the monster models, in the order the renderer looks for them (`render/monsters.ts`; a model without one never plays an attack). `mage_soell_cast_2` is spelt as the file spells it (the Evil
 * Wizard's own clip). bug_fix_91: `mage_soell_cast_1` (Frost Sorcerer, 1.3.6), `mage_soell_cast_7` (Ash Cultist, Lich), `mage_soell_cast_8` (Hellhound) and `Thrust_Slash` (Venom Homunculus) are the shots of Fantastic Islands' files; without them in the list those
 * monsters never played an attack.
 */
export const ATTACK_NAMES: readonly string[] = [
  "Charged_Upward_Slash",
  "Left_Slash",
  "Axe_Spin_Attack",
  "Archery_Shot_1",
  "mage_soell_cast_1",
  "mage_soell_cast_2",
  "mage_soell_cast_3",
  "mage_soell_cast_4",
  "mage_soell_cast_7",
  "mage_soell_cast_8",
  "Thrust_Slash",
  "Charged_Spell_Cast_1",
  "Sweeping_Kick",
];

/** One weapon of Fantastic Islands' own list (`pack-equipment.json`, which the grip editor writes when the user uploads, deletes or renames an item). */
export interface PackEquipmentItem {
  /** The file in `tools/assets/sources-packs/fantastic/models`. */
  source: string;
  /** An `ItemKind` of `equipment-sockets.ts` (written by hand, the auto position needs it). */
  kind: string;
  /** Grows the model about its origin by this factor (the first files came half as long as the old items). */
  scale?: number;
  /** Grows or shrinks the model so that its longest side is this long (the old items are 1.9): for files whose size is not known beforehand; `scale` is ignored then. */
  length?: number;
  /** Turns the file before it is sized, in degrees (a wand that was modelled lying at 45 degrees). */
  rotateX?: number;
  rotateY?: number;
  rotateZ?: number;
}

export const PACK_EQUIPMENT: Readonly<Record<string, PackEquipmentItem>> = (packEquipmentFile as unknown as { items: Record<string, PackEquipmentItem> }).items;

/**
 * The weapons that only Fantastic Islands' pack has (1.3.4: the Lich's skull staff, the Guardian's sapphire sword, the Devil's dagger; 1.3.7: the dark sword, held by no monster yet, it is there for the grip editor and the showcase): a monster names one in its registry entry (`weapon`),
 * never in the old table, and Classic's registry has no such model. The list is `pack-equipment.json`: the grip editor adds, renames and removes items there (and builds their models).
 */
export const PACK_WEAPON_MODELS: readonly string[] = Object.keys(PACK_EQUIPMENT);

export const EQUIPMENT_MODELS: readonly string[] = [...Object.values(MODEL_OF_FILE), BOW_MODEL, STICK_MODEL, SCYTHE_MODEL, ...PACK_WEAPON_MODELS];

/**
 * What the debug showcase shows in its equipment room (1.3.5): every weapon and shield a monster can hold in the version being played. Fantastic Islands' pack has weapons that Classic's registry
 * does not know (`SCYTHE_MODEL`, `PACK_WEAPON_MODELS`), so a Classic showcase leaves them out.
 */
export function showcaseEquipment(ruleset: "classic" | "fantastic"): readonly string[] {
  return ruleset === "fantastic" ? EQUIPMENT_MODELS : EQUIPMENT_MODELS.filter((k) => k !== SCYTHE_MODEL && !PACK_WEAPON_MODELS.includes(k));
}

/** The registry key of an old equipment path (`resources/objects/Sword 2.glb`), or null for none or an unknown model. */
export function equipmentModel(path: string | undefined | null): string | null {
  if (!path) return null;
  return MODEL_OF_FILE[path.slice(path.lastIndexOf("/") + 1)] ?? null;
}
