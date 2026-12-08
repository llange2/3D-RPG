import file from "./monster-grips.json";

/**
 * How a monster of Fantastic Islands holds its weapon and shield, as the grip editor (`grip-editor.html`, `src/editor/`) writes it. The editor saves into `monster-grips.json`; the renderer reads it
 * before every other source (`info.grips` of the registry, `MIXAMO_GRIP`, the old fit), for both kinds of skeleton. A monster without an entry holds what it always held, the way it always held it.
 */
export interface GripSlot {
  /** The registry key of the item (`wpn_*`); without it the monster's own item (`kit` of `render/monsters.ts`). */
  item?: string;
  /** The item's turn in the hand joint's frame, a unit quaternion (x, y, z, w). */
  rotation: readonly [number, number, number, number];
  /** Where the item's middle lies in the joint's frame, in centimetres. */
  position: readonly [number, number, number];
  /** The item's size in centimetres: 40 is the old fit's size (the joint's own units: x 1 for the old skeletons, x 0.01 for the Mixamo rigs, which count in metres). */
  size: number;
  /** A grip the user accepted as an example: the auto position learns from these. */
  reference?: boolean;
}

export type Hand = "right" | "left";

/** `null` is a hand that holds nothing; an absent hand holds what it always held. */
export type HandGrips = Partial<Record<Hand, GripSlot | null>>;

/**
 * What the editor saves for one monster: the hands and (1.3.7) `scale`, the size the monster is drawn at, in place of the table's (`info.scale` of the registry with the size factors of `render/monsters.ts`).
 * Absent means the table's size. The items sit in the hand joints and grow with the monster, so a grip stays right when the size changes.
 */
export type MonsterGrips = HandGrips & {
  scale?: number;
  /**
   * 1.3.8: how far the body stands above (positive) or in (negative) the floor it stands on, in units of the monster at scale 1 (so it follows a change of `scale`). Relative to the floor of the place,
   * not to the world's zero: the renderer adds it to the height the game gives the monster (the flat ground, the 3D ground's plateau, the water's surface), so it holds in every ground mode.
   */
  lift?: number;
  /**
   * 1.3.8: how far the monster is drawn behind the place of its cell, along the line from the party to it, in world units (the editor's "pushed back" in the party view). Absent means the table's
   * (`BACK_OFF` of `render/monsters.ts`, which has the Crypt Rat and the Cinder Beetle); 0 is "on the cell", even for one the table pushes back.
   */
  back?: number;
  /**
   * 1.3.17: how far the body is turned about its vertical axis away from facing the party, in degrees (as `holder.rotation.y` of Babylon: the same sign in the editor and in the game). For a model whose
   * front is not +z, or that looks better a little aside. Absent means it faces the party.
   */
  turn?: number;
};

export interface MonsterGripFile {
  version: 1;
  monsters: Record<string, MonsterGrips>;
}

/** The unit of a joint in centimetres: the Mixamo rigs count in metres, the old skeletons in centimetres. */
export const jointUnit = (mixamo: boolean): number => (mixamo ? 0.01 : 1);

let current: MonsterGripFile = file as unknown as MonsterGripFile;

/** The grips in use. The editor replaces them while it works (`setMonsterGrips`), the game reads the file as it was built. */
export function monsterGrips(): MonsterGripFile {
  return current;
}

export function setMonsterGrips(next: MonsterGripFile): void {
  current = next;
}

/** The saved grip of a hand: undefined when nothing is saved (the monster holds what it always did), null when the hand is empty. */
export function savedGrip(defId: number, hand: Hand): GripSlot | null | undefined {
  return current.monsters[String(defId)]?.[hand];
}

/** The size the editor saved for a monster: undefined when it is drawn at the table's size. */
export function savedScale(defId: number): number | undefined {
  return current.monsters[String(defId)]?.scale;
}

/** The height over its floor the editor saved for a monster (units at scale 1, see `MonsterGrips.lift`): undefined when it stands as the renderer puts it. */
export function savedLift(defId: number): number | undefined {
  return current.monsters[String(defId)]?.lift;
}

/** How far behind its cell the editor drew a monster (see `MonsterGrips.back`): undefined when the table's number holds. */
export function savedBack(defId: number): number | undefined {
  return current.monsters[String(defId)]?.back;
}

/** How far the editor turned a monster away from the party (see `MonsterGrips.turn`), in degrees: undefined when it faces the party. */
export function savedTurn(defId: number): number | undefined {
  return current.monsters[String(defId)]?.turn;
}

/** The file's text: two-space indent, the number lists of a slot on one line, ids ascending (the editor and the seed script write it, so a diff shows only what changed). */
export function formatGripFile(f: MonsterGripFile): string {
  const sorted: MonsterGripFile = { version: 1, monsters: Object.fromEntries(Object.entries(f.monsters).sort((a, b) => Number(a[0]) - Number(b[0]))) };
  return JSON.stringify(sorted, null, 2).replace(/\[\s+(-?[\d.e+-]+(?:,\s+-?[\d.e+-]+)*)\s+\]/g, (_m, list: string) => `[${list.replace(/,\s+/g, ", ")}]`) + "\n";
}
