import type { GripSlot, Hand } from "./monster-grips";

/**
 * What the grip editor's auto position knows about an item (`wpn_*` of the registry): its kind and where it is gripped. Items are centred on their origin with the long axis along y, the tip or head at +y
 * (read off the models' profiles with `tools/dev/item-profile.ts`: the sword's guard and handle lie at -y, the head of an axe, a hammer and a staff at +y).
 */
export type ItemKind = "blade" | "staff" | "axe" | "hammer" | "scythe" | "bow" | "shield";

export interface Socket {
  kind: ItemKind;
  /** The point of the item that lies in the palm, in item units (the item's own size is 1.9 long). */
  grip: readonly [number, number, number];
}

export const SOCKETS: Readonly<Record<string, Socket>> = {
  // `GRIP_Y` of `render/equipment.ts` holds the same figures for the old fit: -0.78 puts the fist between the pommel and the cross guard
  wpn_sword1: { kind: "blade", grip: [0, -0.78, 0] },
  wpn_sword2: { kind: "blade", grip: [0, -0.78, 0] },
  wpn_sword3: { kind: "blade", grip: [0, -0.78, 0] },
  // the sapphire sword and the dagger have a long plain hilt below a wide guard (at 0.3 and 0.4): the fist lies on the middle of the hilt
  wpn_saphire_sword: { kind: "blade", grip: [0, -0.4, 0] },
  wpn_devil_dagger: { kind: "blade", grip: [0, -0.3, 0] },
  // the dark sword (1.3.7): a long thin handle (-0.95 to 0.25) with the pommel at -y, the winged guard at 0.25 to 0.5 and a short blade above it; the fist lies on the handle just below the guard
  wpn_dark_sword: { kind: "blade", grip: [0, -0.1, 0] },
  // the staffs stand in the fist with their middle in the palm (`MIXAMO_GRIP` of `render/equipment.ts`)
  wpn_stick: { kind: "staff", grip: [0, 0, 0] },
  wpn_skull_staff: { kind: "staff", grip: [0, 0, 0] },
  wpn_axe: { kind: "axe", grip: [0, -0.95, 0] },
  wpn_hammer: { kind: "hammer", grip: [0, -0.85, 0] },
  // the shaft lies 0.28 to the side of the origin (the blade reaches 0.49 to the other side)
  wpn_scythe: { kind: "scythe", grip: [0.28, 0, 0] },
  wpn_bow: { kind: "bow", grip: [0, 0, 0] },
  // a shield is strapped on at its middle
  wpn_shield1: { kind: "shield", grip: [0, 0, 0] },
  wpn_shield2: { kind: "shield", grip: [0, 0, 0] },
  wpn_shield3: { kind: "shield", grip: [0, 0, 0] },
};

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
