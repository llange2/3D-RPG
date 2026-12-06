import type { Rng } from "../core/rng";
import { CELL, FACING_DELTA, type Facing, type InteriorMap } from "./types";

/** How many doors that lead nowhere a town of Fantastic Islands has (1.3.10): two to four. */
const DUMMY_DOORS = [2, 4] as const;
const SIDES: Facing[] = ["N", "E", "S", "W"];
const opposite = (f: Facing): Facing => (f === "N" ? "S" : f === "S" ? "N" : f === "E" ? "W" : "E");
/** Two such doors, and a dummy door and a shop's door, are at least this far apart (cells, manhattan), like the shops (`SHOP_GAP` in `town.ts`). */
const GAP = 2;
/** Nothing that is always used (a seller, a chest, a fountain) is this close to a dummy door: it would hide the door (cells, manhattan). Decoration is only kept off the door's own cell: the rules leave it out there. */
const CLEAR = 2;

/**
 * The doors that lead nowhere of Fantastic Islands' towns (1.3.10, the user's rule: 2 to 4 per town, never in the way, as the shops are). Each stands where a shop could: on a dead end of the
 * streets (the wall behind it carries the door) or, where the streets have too few, in a niche dug into a house wall. Stepping on the cell shows a funny line (`rules.ts`, pool `dummy_door`).
 *
 * It runs after the town is made and draws from a stream of its own (`rng`), so the town itself, and Classic's towns, stay as they are.
 */
export function addDummyDoors(map: InteriorMap, rng: Rng): InteriorMap {
  if (map.kind !== "town") return map;
  const { width, height } = map;
  const cells = Uint8Array.from(map.cells);
  const at = (x: number, y: number): number => y * width + x;
  const isFloor = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < width && y < height && cells[at(x, y)] === CELL.FLOOR;
  const openSides = (x: number, y: number): Facing[] => SIDES.filter((f) => isFloor(x + FACING_DELTA[f].dx, y + FACING_DELTA[f].dy));
  const sites = map.sites ?? [];

  // the streets the party walks without a gate in the way (a pocket behind a gate holds the chests and their guards: no door there)
  const shut = new Set(sites.filter((s) => s.kind === "cage").map((s) => at(s.x, s.y)));
  const reached = new Uint8Array(width * height);
  {
    const stack = [at(map.spawn.x, map.spawn.y)];
    reached[stack[0]!] = 1;
    while (stack.length > 0) {
      const i = stack.pop()!;
      const x = i % width;
      const y = (i - x) / width;
      for (const f of SIDES) {
        const nx = x + FACING_DELTA[f].dx;
        const ny = y + FACING_DELTA[f].dy;
        if (!isFloor(nx, ny) || reached[at(nx, ny)] || shut.has(at(nx, ny))) continue;
        reached[at(nx, ny)] = 1;
        stack.push(at(nx, ny));
      }
    }
  }

  const doors: { x: number; y: number; facing: Facing }[] = [];
  // a niche's wall behind it may be the town's outer rim (solid): it becomes house wall, like the niche of a shop

  const shops = map.lots.map((l) => l.door);
  const taken = (x: number, y: number): boolean => {
    if ([map.spawn, map.exit].some((c) => Math.max(Math.abs(c.x - x), Math.abs(c.y - y)) <= 2)) return true;
    if ([...shops, ...doors].some((d) => Math.abs(d.x - x) + Math.abs(d.y - y) < GAP)) return true;
    // a wall that gives way, beside the cell: the party stands there to bump it
    if (sites.some((s) => s.kind === "brittle" && Math.max(Math.abs(s.x - x), Math.abs(s.y - y)) <= 1)) return true;
    if (sites.some((s) => (s.kind === "decor" || s.kind === "loose" ? s.x === x && s.y === y : Math.abs(s.x - x) + Math.abs(s.y - y) < CLEAR))) return true;
    return (map.pillars ?? []).some((p) => Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) <= 1);
  };

  // the street cell in front of a niche: the party stands there to step in, so nothing that is always used may stand on it and no door is there
  const blocked = (x: number, y: number): boolean => [...shops, ...doors].some((d) => d.x === x && d.y === y) || sites.some((s) => s.x === x && s.y === y && s.kind !== "decor" && s.kind !== "loose");

  const wanted = rng.range(DUMMY_DOORS[0], DUMMY_DOORS[1]);
  // dead ends first
  const dead: [number, number][] = [];
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) if (isFloor(x, y) && reached[at(x, y)] && openSides(x, y).length === 1) dead.push([x, y]);
  for (const [x, y] of rng.shuffle(dead)) {
    if (doors.length >= wanted) break;
    if (taken(x, y)) continue;
    doors.push({ x, y, facing: openSides(x, y)[0]! });
  }
  // then niches: a house wall cell with one street cell beside it and wall on its other three sides (one cell deep), which nothing uses
  if (doors.length < DUMMY_DOORS[0]) {
    const walls: [number, number][] = [];
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        if (map.cells[at(x, y)] !== CELL.BUILDING) continue;
        const open = openSides(x, y);
        if (open.length !== 1) continue;
        const street = { x: x + FACING_DELTA[open[0]!].dx, y: y + FACING_DELTA[open[0]!].dy };
        if (!reached[at(street.x, street.y)] || taken(x, y) || blocked(street.x, street.y)) continue;
        const back = FACING_DELTA[opposite(open[0]!)];
        const flank = back.dx === 0 ? [[-1, 0], [1, 0]] : [[0, -1], [0, 1]];
        if (isFloor(x + back.dx, y + back.dy) || flank.some(([fx, fy]) => isFloor(x + fx!, y + fy!))) continue;
        walls.push([x, y]);
      }
    }
    for (const [x, y] of rng.shuffle(walls)) {
      if (doors.length >= wanted) break;
      const open = openSides(x, y);
      if (cells[at(x, y)] !== CELL.BUILDING || open.length !== 1 || taken(x, y)) continue;
      const back = FACING_DELTA[opposite(open[0]!)];
      if (cells[at(x + back.dx, y + back.dy)] === CELL.SOLID) cells[at(x + back.dx, y + back.dy)] = CELL.BUILDING;
      cells[at(x, y)] = CELL.FLOOR;
      doors.push({ x, y, facing: open[0]! });
    }
  }
  return doors.length === 0 ? map : { ...map, cells, dummyDoors: doors };
}
