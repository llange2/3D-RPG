import { packBrings } from "../assets/pack";
import { hash2 } from "../core/noise";
import { CELL, FACING_DELTA, type Facing, type InteriorMap } from "../interiors/types";

/**
 * The half-timbered wall of Fantastic Islands' towns (1.3.10, the user's files `.ignore/Town_Walls`). Every face of a wall that looks into a street is a block: a frame
 * (a log on the right, a beam above and below, so that blocks side by side show one log between them), an infill in it and, for a window or a door, the single element on a plain infill.
 * Classic's towns have none of this: the pack brings the pieces and the pictures, and the view looks for them (`townWallActive`).
 *
 * Which block a face is follows the user's rules, decided here from the map alone (no random numbers, the same for every visit):
 *  - the gate: the exit of the town (the castle's gate stands on its cell, the wall behind it is a plain block);
 *  - the doors: the entrances of the shops and the dummy doors (`InteriorMap.dummyDoors`), each on a plain block;
 *  - the windows: only beside a door (the two walls beside the door's cell), one kind per door, either the single window on a plain block or the block with two windows;
 *  - every other block: half plain, half one of the three cracked ones.
 */
export type TownBlock = "standard" | "cracked_1" | "cracked_2" | "cracked_3" | "windows2" | "window" | "door" | "gate";

/** The 3D pieces of each block, all standing in the frame's coordinates (the frame first). The gate (the castle's gate stands in front of it) is a plain block. */
export const TOWN_PIECES: Readonly<Record<TownBlock, readonly string[]>> = {
  standard: ["tw_frame", "tw_standard"],
  cracked_1: ["tw_frame", "tw_cracked_1"],
  cracked_2: ["tw_frame", "tw_cracked_2"],
  cracked_3: ["tw_frame", "tw_cracked_3"],
  windows2: ["tw_frame", "tw_windows2"],
  window: ["tw_frame", "tw_standard", "tw_window"],
  // 1.3.14: a door is the plaster with the user's door frame in it (the leaf stands behind it, in the opening); the way out stays the castle's gate in front of a plain block, sized like the door (`InteriorView.pushCastleGate`)
  door: ["tw_frame", "tw_doorframe", "tw_door"],
  gate: ["tw_frame", "tw_standard"],
};

/** The picture of a block's flat wall (`tex/tw_<kind>.webp`): the gate's wall is a plain block. */
export const flatKindOf = (block: TownBlock): Exclude<TownBlock, "gate"> => (block === "gate" ? "standard" : block);

/** The inner edge of the frame's log (frame units): the opening of a block reaches from the frame's left end to here, and a single element stands in the middle of it. */
export const LOG_INNER_X = 0.324;
/**
 * The frame's width as one cell, the distance from the middle of one log to the middle of the next (frame units; the file's own width before 1.3.12 trimmed the beams' left ends into the log),
 * and the middle of the log on the frame's right. 1.3.12: a block stands with the middle of its log on the cell's corner (the flat picture has its two half logs there): the beam of the block
 * that follows, round the corner too, begins in that log and is covered by it. Before, the logs stood 0.19 inside the corner (the frame's middle on the cell's middle), the beams met the logs
 * on their rim, and the door and the gate, which stand in the middle of the opening between two logs, were not in the middle of the cell.
 */
export const FRAME_PERIOD = 0.867676;
export const LOG_CENTER_X = 0.37794;
/** How deep (share of the wall's height) the blocks of a town's half-timbered wall stand in the floor, so that the uneven floor leaves no gap under the bottom beam (1.3.10). */
export const TOWN_SINK = 0.03;
/** How far the infills of a block sit behind the middle plane of its frame (world units): seen from the side, they have to vanish behind the log. */
export const INFILL_BACK = 0.07;
/**
 * 1.3.14 (a trial, the user: "if it does not help, we take it back"): the infills are this much deeper than their files (the depth grows round the infill's middle, which stays `INFILL_BACK` behind the frame's
 * middle plane), so that the plaster, and above all the cracked and the broken blocks with their rim and rubble, stand out of the wall. 1 restores the depth of 1.3.13.
 */
export const INFILL_DEPTH = 1.3;
/** The middle of the opening between two logs (frame units): the single elements stand here, and it lies on the cell's middle. */
export const OPENING_CENTER_X = LOG_CENTER_X - FRAME_PERIOD / 2;
/** The height of the opening of the frame (frame units, `FIT.y1` of `cut-town-walls.ts`): its upper beam begins here. */
export const OPENING_TOP = 0.41;
/**
 * The door leaf in the opening of the door frame (1.3.14, replaces the leaf on a plain block; the castle's gate as the way out has the same size and foot): its size in frame units (the opening of `Town_Wall_Doorframe` is 0.31 wide between its posts and
 * 0.58 high from the lower beam to the lintel; the leaf is wider and higher, the plaster hides the rest of it and the arch of its top), its foot `DOOR_FOOT` (the upper edge of the lower beam, a hair under it:
 * the beam is seen in full, nothing of the leaf stands in front of it), its depth a share of the file's (the leaf is a thin board in the wall, not a slab) and its front on the middle of the infill.
 */
export const DOOR_LEAF = { width: 0.37, height: 0.71 };
export const DOOR_FOOT = -0.4;
export const DOOR_DEPTH = 0.35;
/** The window's width in frame units (its file is 1.0 wide with the shutters open, the opening 0.76): it keeps the proportions of its file in all three directions, depth included. */
export const WINDOW_FIT = 0.7;
/** The window's depth as a share of the depth its proportions give (1.3.12: the single windows were too deep, 50 %). */
export const WINDOW_DEPTH = 0.5;
/** Where the window's glass lies in its file (z of the big sheet, the head's front is on z = 0, the shutters stand in front of it). */
export const WINDOW_GLASS_Z = -0.1375;
/**
 * The window's file has its body behind its origin and the shutters in front: the origin stands this far (world units) in front of the wall so that the glass lies `WINDOW_GLASS_GAP` in front of the
 * plain infill (its front lies 0.013 behind the wall's plane: `INFILL_BACK` less half its depth): the infill must not hide the glass, which it did while the window was deep (the glass lay 0.02 behind
 * the plaster). With the depth halved the glass lies at `WINDOW_FORWARD + WINDOW_GLASS_Z * WINDOW_FIT / 0.9995 * (cell / FRAME_PERIOD) * WINDOW_DEPTH` (`release1312.test.ts` checks it).
 */
export const WINDOW_FORWARD = 0.2;
export const WINDOW_GLASS_GAP = 0.025;

/** The pieces of a wall that gave way (1.3.11, the user's `broken_unprocessed.glb`): a frame, in "Full 3D", and the plaster with the hole. */
export const TOWN_BROKEN: readonly string[] = ["tw_frame", "tw_broken"];

/** Does the active version bring the town wall (the pack's pictures are there)? Only a town of a generated world has it. */
export const townWallActive = (map: InteriorMap): boolean => map.kind === "town" && !map.styles && packBrings("tex/tw_standard.webp");

/** The pieces that a map's blocks need, to load them with the other models of the place. */
export function townPieceKeys(map: InteriorMap): string[] {
  const keys = new Set<string>();
  for (const block of new Set(townBlocks(map).values())) for (const k of TOWN_PIECES[block]) keys.add(k);
  return [...keys];
}

const OPPOSITE: Record<Facing, Facing> = { N: "S", S: "N", E: "W", W: "E" };
const FACINGS: Facing[] = ["N", "E", "S", "W"];
/** Share (percent) of the walls beside a door that carry a window. */
const WINDOW_SHARE = 70;
/** Share (percent) of the other blocks that are plain (the rest are cracked). */
const PLAIN_SHARE = 50;

/** The key of a face: the floor cell it looks into and the direction of the wall. */
export const faceKey = (x: number, y: number, dir: Facing): string => `${x},${y},${dir}`;

/** The blocks by map; a wall that gave way changes the cells of the same map object, so the cells are part of the key. */
const cache = new WeakMap<InteriorMap, { cells: string; blocks: Map<string, TownBlock> }>();

/** The block of every wall face of a town, by `faceKey`. */
export function townBlocks(map: InteriorMap): Map<string, TownBlock> {
  const cells = map.cells.join("");
  const known = cache.get(map);
  if (known && known.cells === cells) return known.blocks;
  const out = new Map<string, TownBlock>();
  const w = map.width;
  const isFloor = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < map.width && y < map.height && map.cells[y * w + x] === CELL.FLOOR;
  // the doors first: the faces that carry them are taken
  const doors: { x: number; y: number; back: Facing }[] = [
    ...map.lots.map((l) => ({ x: l.door.x, y: l.door.y, back: OPPOSITE[l.door.facing] })),
    ...(map.dummyDoors ?? []).map((d) => ({ x: d.x, y: d.y, back: OPPOSITE[d.facing] })),
  ];
  for (const d of doors) out.set(faceKey(d.x, d.y, d.back), "door");
  // the gate: the face behind the exit cell, in the direction the party walks out
  const gx = Math.sign(map.exit.x - map.spawn.x);
  const gy = Math.sign(map.exit.y - map.spawn.y);
  const gate = FACINGS.find((f) => FACING_DELTA[f].dx === gx && FACING_DELTA[f].dy === gy);
  if (gate && !out.has(faceKey(map.exit.x, map.exit.y, gate))) out.set(faceKey(map.exit.x, map.exit.y, gate), "gate");
  // the windows: the walls beside a door's cell; the kind is the door's
  for (const d of doors) {
    const kind: TownBlock = hash2(0x7a71, d.x, d.y) & 1 ? "window" : "windows2";
    const beside: Facing[] = d.back === "N" || d.back === "S" ? ["E", "W"] : ["N", "S"];
    for (const side of beside) {
      const key = faceKey(d.x, d.y, side);
      if (isFloor(d.x + FACING_DELTA[side].dx, d.y + FACING_DELTA[side].dy) || out.has(key)) continue;
      if (hash2(0x7a72, d.x * 4 + FACINGS.indexOf(side), d.y) % 100 < WINDOW_SHARE) out.set(key, kind);
    }
  }
  // everything else: plain or cracked
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (!isFloor(x, y)) continue;
      for (const dir of FACINGS) {
        const key = faceKey(x, y, dir);
        if (out.has(key) || isFloor(x + FACING_DELTA[dir].dx, y + FACING_DELTA[dir].dy)) continue;
        const h = hash2(0x7a73, x * 4 + FACINGS.indexOf(dir), y);
        out.set(key, h % 100 < PLAIN_SHARE ? "standard" : (`cracked_${1 + ((h >>> 8) % 3)}` as TownBlock));
      }
    }
  }
  cache.set(map, { cells, blocks: out });
  return out;
}
