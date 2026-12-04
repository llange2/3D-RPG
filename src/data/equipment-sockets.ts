import type { GripSlot, Hand } from "./monster-grips";
import GEOMETRY from "./equipment-geometry.json";
import { PACK_EQUIPMENT } from "./equipment";

/**
 * What the grip editor's auto position knows about an item (`wpn_*` of the registry): its kind (written by hand here) and its standard axes and grip point (found in the model by `equipment-detect.ts`,
 * stored in `equipment-geometry.json` by `npm run detect:sockets`; `tests/unit/equipment-geometry.test.ts` says when the file is out of date).
 *
 * The models do not agree about their own axes: the blade of the Paladin's sword points to +y, that of the dark sword, the sapphire sword and the dagger to -y, and the guards lie along x or z. So a grip
 * is never copied from one item to another as it is; it is turned into the standard frame first (`tip` becomes +y, `width` +x) and back into the frame of the item that gets it.
 */
export type ItemKind = "blade" | "staff" | "axe" | "hammer" | "scythe" | "bow" | "shield" | "rifle";

export interface Socket {
  kind: ItemKind;
  /** The point of the item that lies in the palm, in item units (the item's own size is 1.9 long). */
  grip: readonly [number, number, number];
  /** The item's own axis that points to the tip of a blade or the head of the others. */
  tip: readonly [number, number, number];
  /** The item's own axis along the guard or the head (on the side of the head for an axe or a scythe). */
  width: readonly [number, number, number];
}

export const KINDS: Readonly<Record<string, ItemKind>> = {
  wpn_sword1: "blade",
  wpn_sword2: "blade",
  wpn_sword3: "blade",
  wpn_stick: "staff",
  wpn_axe: "axe",
  wpn_hammer: "hammer",
  wpn_scythe: "scythe",
  wpn_bow: "bow",
  // a shield is strapped on at its middle
  wpn_shield1: "shield",
  wpn_shield2: "shield",
  wpn_shield3: "shield",
  // the items of Fantastic Islands' own list (`pack-equipment.json`) bring their kind with them
  ...Object.fromEntries(Object.entries(PACK_EQUIPMENT).map(([key, item]) => [key, item.kind as ItemKind])),
};

type Found = { grip: [number, number, number]; tip: [number, number, number]; width: [number, number, number] };

/** Kind and measured axes of every item that has both (an item the tool has not seen yet has no socket, and a test says so). */
export const SOCKETS: Readonly<Record<string, Socket>> = Object.fromEntries(
  Object.entries(KINDS)
    .filter(([key]) => key in GEOMETRY)
    .map(([key, kind]) => [key, { kind, ...(GEOMETRY as unknown as Record<string, Found>)[key]! }]),
);

/**
 * The grips of the user's Mixamo figures that the auto position starts from where no reference example says otherwise: one accepted grip per kind of item and hand, copied from the figure named
 * (`src/data/monster-grips.json` as of 3. 12. 2026; the file changes, these stay). A grip of another item of the same kind is the same hand pose with the item's own grip point in the palm.
 */
export const BUILTIN_GRIPS: Readonly<Record<Hand, Partial<Record<ItemKind, { from: string; item: string; slot: GripSlot }>>>> = {
  right: {
    blade: { from: "Castle Guard (8)", item: "wpn_sword2", slot: { rotation: [0.7512, 0.6259, 0.1373, 0.1584], position: [28.94, 8.25, 11.11], size: 40 } },
    staff: { from: "Evil Ranger (24)", item: "wpn_stick", slot: { rotation: [0.8478, 0.3249, 0.4092, -0.0906], position: [0, 6, 0], size: 80 } },
    axe: { from: "Minotaur (45)", item: "wpn_axe", slot: { rotation: [0.7776, -0.0288, 0.4562, -0.4317], position: [18.27, -6.63, -21.74], size: 40 } },
    hammer: { from: "Mad Dwarf (39)", item: "wpn_hammer", slot: { rotation: [0.8478, 0.3249, 0.4092, -0.0906], position: [4.16, -6.88, 8.93], size: 64 } },
    scythe: { from: "Hollow Scarecrow (96)", item: "wpn_scythe", slot: { rotation: [0.2003, -0.0038, 0.9746, -0.0999], position: [12.81, 25.19, -14.46], size: 72 } },
  },
  left: {
    shield: { from: "Castle Guard (8)", item: "wpn_shield2", slot: { rotation: [0.9862, -0.0255, 0.0138, -0.1632], position: [-7.94, 7.38, 0.17], size: 40 } },
    bow: { from: "Archer (1)", item: "wpn_bow", slot: { rotation: [-0.5134, 0.2258, 0.7493, 0.3522], position: [4.48, 0.1, 18.51], size: 40 } },
  },
};
