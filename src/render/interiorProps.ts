import { headFacing, ringHeadPresent, runeActive } from "../actions/quests";
import { WALL_HUNG_ITEMS } from "../actions/rules";
import { LANTERN_ITEM, lanternOriginY } from "../data/item-tuning";
import { DECO_MODELS, DECO_PLATE, DECO_SCALE } from "../data/wall-deco";
import { BROKEN_CRYSTAL_ITEM, CONSOLE_ITEM, CONSOLE_SCALE, CRATE_ITEM, ENGINE_CRYSTAL_FLAG, LIFE_FLAG, POWER_CRYSTAL_ITEM, STAIRCASE_ITEM, TEMPORAL_ITEM, TEMPORAL_SCALE, TORCHLIGHT_ITEM, WALL_CRYSTAL_ITEM } from "../data/quest-table";
import { CRYSTAL_BURY, CRYSTAL_SCALE, WALL_HOLDER_MID } from "./crystalLook";
import type { ActionInstance, MapContent } from "../actions/types";
import type { StaticModelInfo } from "./assets";
import { isGlbItem, itemModelKey, itemProp } from "./itemProps";
import { CELL_SIZE, TOWER_STOREY } from "./interiorMesher";
import type { PropInstance } from "./terrainMesher";

/**
 * The objects of a themed cave or dungeon are old map items (docs/OBJECTS.md says where each may stand): a chest is item 1, 74, 72 or 96, a shrine a
 * crystal, altar or well, and the style of the place adds barrels, bones, banners and the like. The chests, altars and wells have
 * models of their own in the interior view (`obj_*`); every other item is drawn from its old model (`ci_<id>`) in the pose of the
 * item table, the way the campaign draws it.
 */

/** The altar (item 35) is 60 % of the size the wells have (31st playtest, point 6); a prop rests its lowest point on the floor whatever its scale. */
export const ALTAR_SCALE = 0.9;

/**
 * The wall reliefs hang with their middle 2.0 above the floor (the moose king's carving), and their back lies 0.03 inside the wall. They lay 0.1 inside it (a hand's breadth), which put
 * the plate behind the figure (its front lies 0.13 to 0.16 in front of the back, times the scale) a hair behind the wall's face: the wall's stones showed through the frame (48th playtest, "see
 * through the wall", `.ignore/screen.png`).
 */
const DECO_LIFT = 2.0 - 0.95 * DECO_SCALE;
const DECO_BURY = 0.03;
/** How far the plane of a relief's backing plate stands in front of the wall's face: a hair, so that plate and wall do not fight for the same pixels (53rd playtest, point 4). */
const DECO_FLUSH = 0.01;
/** The share of its depth (backing plate to the front-most point) that a relief is sunk into the wall (54th playtest, point 3). */
export const DECO_SINK_SHARE = 1 / 3;
/**
 * Reliefs that are not sunk into the wall at all (56th playtest, point 5, Tower of Ithia 10/17): the lion is a head that rises only 0.15 from its plate, a third of that depth buried it in the wall
 * up to its snout; its plate stands flush like those of the other reliefs.
 */
const DECO_SINK_SHARE_OF: Readonly<Record<string, number>> = { obj_deco_lion: 0 };
/** Half the width of a cell (`CELL_SIZE` 3): where the wall stands. */
const WALL_AT = 1.5;

/**
 * The torch on the wall (item 334, `obj_torchlight`, the user's `Torchlight.glb` of 22. 11. 2026): 0.22 x 0.95 x 0.26 around its middle, with the clamp of its bracket at the lowest z (-0.13) and the
 * flame on top (its middle 0.3, its tip 0.48 over the middle of the file, 0.03 in front of it). It is drawn 1.3 times the file's size, its middle 2.1 above the floor, the clamp lying 0.03 inside the wall.
 */
export const TORCH_SCALE = 1.3;
export const TORCH_MID = 2.1;
const TORCH_BACK = 0.13;
const TORCH_FLAME_AT = 0.03;
/** Height of the flame's middle and of its tip over the floor, for the light and the smoke (`ITEM_LAMPS`). */
export const TORCH_FLAME_Y = TORCH_MID + 0.3 * TORCH_SCALE;
export const TORCH_TIP_Y = TORCH_MID + 0.46 * TORCH_SCALE;
/** How far from the middle of its cell the torch's middle lies, towards the wall it hangs on. */
const TORCH_PUSH = WALL_AT + DECO_BURY - TORCH_BACK * TORCH_SCALE;

/** Where the flame of a torch stands on the floor plan (world x and z): in front of the wall it hangs on, at the bearing its action gives. The cell's middle for an action without one. */
export function torchFlameSpot(a: Pick<ActionInstance, "params">, cx: number, cz: number): { x: number; z: number } {
  if (typeof a.params.bearing !== "number") return { x: cx, z: cz };
  const rot = (a.params.bearing * Math.PI) / 180;
  const toward = TORCH_PUSH - TORCH_FLAME_AT * TORCH_SCALE;
  return { x: cx - Math.sin(rot) * toward, z: cz - Math.cos(rot) * toward };
}

/** Old item id -> the interior view's own model and its scale, for the objects it has had since before the themes. */
export const OWN_MODELS: Record<number, { model: string; scale: number; scale3?: [number, number, number]; lift?: number }> = {
  1: { model: "obj_chest", scale: 0.85 },
  74: { model: "obj_chest_iron", scale: 0.85 },
  72: { model: "obj_chest_noble", scale: 0.85 },
  96: { model: "obj_chest_sapphire", scale: 0.85 },
  35: { model: "obj_altar", scale: ALTAR_SCALE },
  37: { model: "obj_well_red", scale: 1.5 },
  88: { model: "obj_well_yellow", scale: 1.5 },
  // the user's models of the spaceship (quest document 1.5). The prop renderer rests a model's lowest point on the floor whatever the file's origin is, so none needs a `lift`
  // (the first version lifted them by half their height and they hovered)
  // (the crates are 20 % bigger than the first version's 1.6)
  [CRATE_ITEM]: { model: "obj_futuristic_box", scale: 1.92 },
  // the broken crystal is as big as the intact one it turns into (item 67, 0.87 x 2.0 x 0.86 in the original set; the file is 0.43 x 0.95 x 0.43), and it rests on the floor the same way
  [BROKEN_CRYSTAL_ITEM]: { model: "obj_power_crystal_broken", scale: 2.03, scale3: [2.03, 2.1, 2.0] },
  [CONSOLE_ITEM]: { model: "obj_spaceship_console", scale: CONSOLE_SCALE },
  [TEMPORAL_ITEM]: { model: "obj_temporal_field_generator", scale: TEMPORAL_SCALE },
  // the wooden stairs of a tower (quest document 1.7, 49th playtest): the file (the user's second version of 8. 11. 2026, 50th playtest) is 0.97 x 1.26 x 1.9; `stairsScale` stretches them over a whole cell and one storey of the tower
  [STAIRCASE_ITEM]: { model: "obj_wooden_stairs", scale: 1 },
  // the wall holder of quest_8 (quest document 1.10): it hangs on the wall like a relief with its middle at the height of the crystals' light; the crystal in its mouth is drawn apart (`InteriorView.setCrystals`)
  [WALL_CRYSTAL_ITEM]: { model: "obj_wall_crystal_holder", scale: CRYSTAL_SCALE, lift: WALL_HOLDER_MID - 0.95 * CRYSTAL_SCALE },
  // the torch of the castles and the caves hangs on the wall like a relief (the lowest point of the file lies 0.48 under its middle)
  [TORCHLIGHT_ITEM]: { model: "obj_torchlight", scale: TORCH_SCALE, lift: TORCH_MID - 0.48 * TORCH_SCALE },
  // the wall reliefs of the dungeons (45th playtest, point 4): the files are 1.3 x 1.9 around their middle, as big as the moose king's carving (scale 1.2); the middle hangs at the height of the
  // moose's (2.0), so the lowest point is 2.0 - 0.95 * 1.2 above the floor
  ...Object.fromEntries(Object.entries(DECO_MODELS).map(([item, model]) => [item, { model, scale: DECO_SCALE, lift: DECO_LIFT }])),
};

/**
 * Old items that hang on a wall (the banners and the moose king's carving): the model's cloth or plaque lies a cell's wall distance behind its origin,
 * so it is turned like the old game's, not like the standing GLB objects. The carving floated in the room with its back to it (30th playtest, point 3).
 */
export const WALL_HUNG: ReadonlySet<number> = new Set(WALL_HUNG_ITEMS);

/** Old items whose model has its working side (the lectern's sloping top) where the others have their back: turned by this many degrees on top of the rule above. The oven (46, 1.3.17, the user): the table's yaw of 45 stands it askew in a generated place, so it is turned 45 degrees back, against the clock. */
// (13, the storage equipment, was in this list since the 36th playtest, point 10; the sacks then stood behind the crate, toward the wall, in the Vault of Itha 23/59: 53rd playtest, point 21, turned back by half a circle)
const FRONT_TURN: Readonly<Record<number, number>> = { 119: 180, 46: -45 };

/** The stone coffins (old items 127 and 128) and the turns they get on top of the wall rule: 90 or 135 degrees, clockwise or against it. */
const SARCOPHAGI: ReadonlySet<number> = new Set([127, 128]);
const SARCOPHAGUS_TURNS: readonly number[] = [90, 135, -90, -135];

/** The kinds of action whose `item` param is an old item they stand on their cell as (a statue, a gong, a lever, a head, a rune on the floor, a machine statue of Seth Squirm: it showed nothing before the 56th playtest). */
const SHOWS_ITEM: ReadonlySet<string> = new Set(["crystal", "shrine", "decor", "riddle", "gong", "lever", "head", "lore", "teleporter", "talent", "portal", "rune", "qportal", "chalice", "tube", "stairs", "machine"]);

/** The old item an action shows on its cell, or null (plain chests and shrines of a place without a theme, and every other kind of action). */
export function shownItem(a: Pick<ActionInstance, "kind" | "params">): number | null {
  const id = a.kind === "treasure" ? a.params.chest : SHOWS_ITEM.has(a.kind) ? a.params.item : undefined;
  return typeof id === "number" ? id : null;
}

/** Where the middle of a lever's base plate lies in the model (x, model units in the engine: `ci_39.glb` has the plate from -0.38 to 1.0 with the handle towards -x, and Babylon mirrors a glTF in x, so the middle lies at -0.31 here; the first fix had the sign of the file and the base jumped further, 56th playtest follow-up). */
const LEVER_BASE_X: Readonly<Record<number, number>> = { 39: -0.31 };

/** Has this lever been pulled? An airlock lever stays pulled for good (`<airlock>@<side>`), every other one flips with each pull (its uid). */
export function leverPulled(a: Pick<ActionInstance, "uid" | "params">, opened: ReadonlySet<string>): boolean {
  return typeof a.params.airlock === "string" ? opened.has(`${a.params.airlock}@${String(a.params.side)}`) : opened.has(a.uid);
}

/**
 * 1.3.15, Fantastic Islands: item 29 (the head statue; 1.3.15 had item 99, the support beam, by mistake) is a statue head of the user's in four variants, the registry holds `ci_29` (A) and `obj_statue_head_b` to `_d`. A place shows ONE of them, picked from its key,
 * so that its heads stand alike; Classic has only its own head (`ci_29`), which is then the only choice. The same goes for a statue of a quest that is item 29.
 */
export const HEAD_VARIANTS: readonly string[] = ["ci_29", "obj_statue_head_b", "obj_statue_head_c", "obj_statue_head_d"];

/** The model of item 29 for the place an action belongs to (the key of its uid, up to the `#`). */
export function headModelOf(uid: string, staticInfo: Record<string, StaticModelInfo>): string {
  const have = HEAD_VARIANTS.filter((k) => staticInfo[k] !== undefined);
  if (have.length <= 1) return HEAD_VARIANTS[0]!;
  const place = uid.slice(0, uid.indexOf("#") < 0 ? uid.length : uid.indexOf("#"));
  let h = 5381;
  for (let i = 0; i < place.length; i++) h = (Math.imul(h, 33) + place.charCodeAt(i)) >>> 0;
  return have[h % have.length]!;
}

/** Static model keys that a map's themed objects need besides the interior view's own models. */
export function themeModelKeys(content: MapContent): string[] {
  const keys = new Set<string>();
  for (const a of content.actions) {
    const item = shownItem(a);
    if (item === null) continue;
    const key = OWN_MODELS[item]?.model ?? itemModelKey(item);
    if (key) keys.add(key);
    // (all four statue heads: the version that has only the beam finds the others missing and leaves them out)
    if (item === 29) for (const k of HEAD_VARIANTS) keys.add(k);
    // a broken crystal that is mended is the intact one
    if (item === BROKEN_CRYSTAL_ITEM) {
      const whole = itemModelKey(POWER_CRYSTAL_ITEM);
      if (whole) keys.add(whole);
    }
  }
  // quest_8: the crystal in a wall holder's mouth and the crystals and holders the party sets down are drawn apart from the wall holder (`InteriorView.setCrystals`)
  if (content.actions.some((a) => a.kind === "crystal")) {
    keys.add("obj_crystal");
    keys.add("obj_crystal_holder");
  }
  return [...keys];
}

/**
 * The scale that stretches the wooden stairs (rising towards -z in the file, centred on the origin) over one cell and one storey: the width and the length of the cell, the height of a
 * tower's wall. Without the register's bounds (a test without assets) the file's size is taken from the measure of the file.
 */
export function stairsScale(bounds: readonly number[] | undefined): [number, number, number] {
  const b = bounds ?? [-0.488, -0.63, -0.952, 0.483, 0.625, 0.95];
  return [CELL_SIZE / (b[3]! - b[0]!), TOWER_STOREY / (b[4]! - b[1]!), CELL_SIZE / (b[5]! - b[2]!)];
}

/**
 * How far a relief is sunk into a wall that carries 3D wall pieces ("Full 3D" in a dungeon, bug_fix_59, point 1): a third of its depth (plate to the front-most point, 54th playtest, point 3),
 * so that its figure does not stand too far out of the stones. A flat wall has no stones to hide the plate in: there the relief hangs with its plate flush (`InteriorView.buildObjects` takes
 * the sink off again), or the plate and the frame of the plaque vanished in the wall and only the figure was left (the barbarian of the towers, whose wall is flat in every environment).
 */
export function decoSink(item: number, staticInfo: Record<string, StaticModelInfo>): number {
  const own = OWN_MODELS[item];
  if (!own || !(item in DECO_MODELS)) return 0;
  const back = (staticInfo[own.model]?.bounds?.[2] ?? -0.2) * own.scale;
  const plate = DECO_PLATE[own.model];
  const front = (staticInfo[own.model]?.bounds?.[5] ?? 0.2) * own.scale;
  return Math.max(0, (front - (plate !== undefined ? plate * own.scale : back)) * (DECO_SINK_SHARE_OF[own.model] ?? DECO_SINK_SHARE));
}

/** How far the middle of a wall holder of quest_8 lies from the middle of its cell, towards the wall: its back plane on the wall, less `out` where the wall's face stands in front of the cell's edge. */
export function wallHolderDistance(staticInfo: Record<string, StaticModelInfo>, out = 0): number {
  const back = (staticInfo["obj_wall_crystal_holder"]?.bounds?.[2] ?? -0.33) * CRYSTAL_SCALE;
  return WALL_AT + CRYSTAL_BURY + back - out;
}

/** The prop for a themed object, or null when the action shows nothing of the theme (then the view picks a chest or well by chance). `bearing` is degrees, 0 = north. */
export function themedProp(a: ActionInstance, x: number, z: number, bearing: number, staticInfo: Record<string, StaticModelInfo>, opened: ReadonlySet<string> = new Set(), content?: MapContent, ceiling?: number): PropInstance | null {
  let item = shownItem(a);
  if (item === null) return null;
  // the broken crystal of the engine room or of life support is the intact one once the party has mended it
  if (item === BROKEN_CRYSTAL_ITEM && opened.has(a.params.reactor === "life" ? LIFE_FLAG : ENGINE_CRYSTAL_FLAG)) item = POWER_CRYSTAL_ITEM;
  // a head of the ring is there while its lever says so; a head of the row looks the way it was turned
  // the statues of a castle stand in a corner of the keep and face the inside at an angle of 45 degrees
  if (typeof a.params.bearing === "number") bearing = a.params.bearing;
  // the runes of quest 3 appear with the last gong; the middle of the field of quest 1 stays bare
  if (a.kind === "rune") {
    if (a.params.need === "moan" || !content) return null;
    if (!runeActive(a, content, opened)) return null;
  }
  if (a.kind === "head") {
    if (a.params.mode === "ring" || a.params.mode === "moan") {
      if (!ringHeadPresent(a, opened)) return null;
    } else bearing = headFacing(a, opened) * 90;
  }
  // glTF items look the other way than OBJ ones (Ursina mirrors them): the bone pile showed its skull to the wall, 15th playtest. The hand-built maps
  // keep what they had (`itemProp` is shared); the objects here are turned to face the room, so they need the half circle
  // The banners (items 103 to 105) are the exception: the model is a flat cloth at z = -0.9 (1.35 units with its scale), which the old maps hang on the wall behind
  // the cell, emblem to the room. The half circle moved the cloth to the room side, 2.85 units from the wall and with its emblem to the wall (21st playtest, point 7).
  if (isGlbItem(item) && !OWN_MODELS[item] && !WALL_HUNG.has(item)) bearing += 180;
  bearing += FRONT_TURN[item] ?? 0;
  // a sarcophagus does not stand squared to the wall: it is turned a quarter or three eighths of a circle, one way or the other (36th playtest, point 14; the cell decides, so it stays put)
  if (SARCOPHAGI.has(item)) bearing += SARCOPHAGUS_TURNS[(a.x * 7 + a.y * 13) % SARCOPHAGUS_TURNS.length]!;
  // a pulled lever has turned half a circle, so that its handle lies on the other side (the campaign turns its levers the same way)
  const pulledLever = a.kind === "lever" && leverPulled(a, opened);
  if (pulledLever) bearing += 180;
  const own = OWN_MODELS[item];
  if (own && item === STAIRCASE_ITEM) {
    // the stairs fill their cell from the front edge to the back edge and rise a storey, whatever the file's size (the bounds are in the register)
    return { model: own.model, x, y: 0, z, rotY: (bearing * Math.PI) / 180, scale: 1, scaleXYZ: stairsScale(staticInfo[own.model]?.bounds) };
  }
  if (own && item === WALL_CRYSTAL_ITEM) {
    // like a relief: the file is centred on its middle with its back at the lowest z, so it is pushed back until that plane lies on the wall (the view moves it out of rock or wall pieces, `InteriorView.holderOut`)
    const rotY = (bearing * Math.PI) / 180;
    const push = wallHolderDistance(staticInfo);
    return { model: own.model, x: x - Math.sin(rotY) * push, y: own.lift ?? 0, z: z - Math.cos(rotY) * push, rotY, scale: own.scale };
  }
  if (own && item === TORCHLIGHT_ITEM) {
    // the clamp of the bracket (the lowest z of the file) lies in the wall: the middle is pushed back from the cell's middle until it does (the view moves it out of rock or wall pieces, `InteriorView.holderOut`)
    const rotY = (bearing * Math.PI) / 180;
    return { model: own.model, x: x - Math.sin(rotY) * TORCH_PUSH, y: own.lift ?? 0, z: z - Math.cos(rotY) * TORCH_PUSH, rotY, scale: own.scale };
  }
  if (own && item in DECO_MODELS) {
    // the files are centred on their middle: the relief is pushed back so that its back plane lies in the wall (the moose's carving has its origin in front of it)
    const back = (staticInfo[own.model]?.bounds?.[2] ?? -0.2) * own.scale;
    // 53rd playtest, point 4: the plane of the relief's backing plate lies `DECO_FLUSH` in front of the wall, whatever the model's depth (a relief whose plate is thick stood far out). In "Full 3D"
    // the view moves the relief out by the depth of the wall pieces afterwards (`buildObjects`). A model without a measured plate keeps the old rule.
    const plate = DECO_PLATE[own.model];
    // 54th playtest, point 3 (Undercroft of Siletha 31/60): the figure still looked too far out of the wall, so the relief sinks by a third of its depth (plate to the front-most point) into it
    const sink = decoSink(item, staticInfo);
    const push = (plate !== undefined ? WALL_AT - DECO_FLUSH + plate * own.scale : WALL_AT + DECO_BURY + back) + sink;
    const rotY = (bearing * Math.PI) / 180;
    return { model: own.model, x: x - Math.sin(rotY) * push, y: own.lift ?? 0, z: z - Math.cos(rotY) * push, rotY, scale: own.scale };
  }
  if (own) return { model: own.model, x, y: own.lift ?? 0, z, rotY: (bearing * Math.PI) / 180, scale: own.scale, ...(own.scale3 ? { scaleXYZ: own.scale3 } : {}) };
  // the lantern hangs from the ceiling of this place, whatever height it has (59th playtest, point 3)
  const prop = itemProp(item, bearing, x, z, staticInfo, item === LANTERN_ITEM && ceiling !== undefined ? lanternOriginY(ceiling) : undefined);
  if (prop && item === 29) prop.model = headModelOf(a.uid, staticInfo);
  // 56th playtest, point 3: the base plate of the lever lies off the model's origin (its middle is 0.31 towards the side the handle points away from), so the half circle moved it by twice that.
  // The turned lever moves back by the rotated offset, and the plate stays where it was while the handle swings over
  if (prop && pulledLever && LEVER_BASE_X[item] !== undefined) {
    const turn = prop.rotY - Math.PI; // the angle of the unpulled lever
    const offset = 2 * LEVER_BASE_X[item]! * (prop.scaleXYZ?.[0] ?? prop.scale);
    prop.x += offset * Math.cos(turn);
    prop.z -= offset * Math.sin(turn);
  }
  return prop;
}
