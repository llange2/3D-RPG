import { LAYER, rngFor } from "../core/rng";
import { MONSTERS, monsterIdsOf } from "../data/tables";
import { biomeAllows } from "./biomeRules";
import { caravansOf } from "./caravans";
import { wrapDist2 } from "./islands";
import { overworldMascotSpots } from "./mascots";
import { SAFE_RADIUS, inSafeZone, nearTownExit, safeSpots } from "./safezone";
import { DECO, GROUND, wrapDelta, type Biome, type WorldSize } from "./types";
import type { World } from "./world";

/** Map items of the old game: the Monster Hut and the one that replaces it once it is burnt down. */
export const HUT_ITEM = 101;
export const BURNT_HUT_ITEM = 102;
/** The models of the two, for the preload. */
export const HUT_MODELS: readonly string[] = [`ci_${HUT_ITEM}`, `ci_${BURNT_HUT_ITEM}`];

/** Monsters of one hut, all within this many tiles of it, on the island it stands on. */
export const HUT_RADIUS = 5;
/**
 * How many monsters a hut holds, by world size: the world is only so big, and a small world is not meant to hold as many monsters as a huge one.
 * Every hut stands once on every size. The XP of one such monster is scaled the other way round (`hutXpPercent`), so that a hut gives the same
 * XP in total on every size.
 */
const MONSTERS_PER_HUT: Record<WorldSize, number> = { small: 4, default: 6, large: 8, huge: 10 };
/** The size whose XP are the ones of the sheet. */
const XP_SIZE: WorldSize = "default";

/** The number of monsters in a hut of a world of this size. */
export function hutMonsters(size: WorldSize): number {
  return MONSTERS_PER_HUT[size];
}

/** The share of the sheet's XP (in percent) that one monster of a hut gives: 150 on small, 100 on default, 75 on large and 60 on huge worlds. */
export function hutXpPercent(size: WorldSize): number {
  return Math.round((100 * MONSTERS_PER_HUT[XP_SIZE]) / MONSTERS_PER_HUT[size]);
}
/** No hut stands nearer to Starthaven than this, in any pass; its monsters keep out of the safe zone round the town (`SAFE_RADIUS`) like the wild ones. */
const LEAST_START = SAFE_RADIUS + 2;
/**
 * How a hut is placed, the strict way first: a hut needs room for `share` of its monsters (in percent), keeps `apart` tiles from every other hut and
 * `start` tiles from Starthaven. The strictest pass keeps the monsters of two huts a good way apart (two radii and then some), so that the party meets
 * one hut's monsters at a time and no horde from two huts runs it down in the open. A small island cannot hold twenty-one huts that far apart, and every monster of the
 * sheet has its hut, so the rules loosen pass by pass, for the hut that does not fit, until it does.
 */
const PASSES: readonly { share: number; apart: number; start: number }[] = [
  { share: 100, apart: 24, start: 9 },
  { share: 100, apart: 20, start: 9 },
  { share: 90, apart: 17, start: 8 },
  { share: 80, apart: 14, start: 8 },
  { share: 70, apart: 12, start: 7 },
  { share: 60, apart: 10, start: 7 },
  { share: 50, apart: 8, start: 6 },
  { share: 40, apart: 7, start: 6 },
  { share: 30, apart: 6, start: 5 },
  { share: 25, apart: 5, start: 5 },
  { share: 1, apart: 4, start: 5 },
  { share: 1, apart: 3, start: LEAST_START },
  { share: 1, apart: 2, start: LEAST_START },
];
/** Spots tried on each island for a level. */
const SAMPLES = 4000;

/** Where one monster of a hut stands. */
export interface HutSlot {
  x: number;
  y: number;
}

/** A Monster Hut on the overworld: whose home it is, where it stands and where its monsters stand. */
export interface HutSpot {
  /** `<monster id>.<copy>`; the key of the saved state (`hut:<id>@burnt`) and of its monsters (`h:<id>:<slot>:<generation>`). */
  id: string;
  monster: number;
  copy: number;
  x: number;
  y: number;
  island: number;
  slots: HutSlot[];
}

/** The state key of a slot. */
export const slotKey = (hutId: string, slot: number): string => `${hutId}:${slot}`;

const cache = new WeakMap<World, { huts: HutSpot[]; byId: Map<string, HutSpot> }>();

function near(world: World, ax: number, ay: number, bx: number, by: number, within: number): boolean {
  return wrapDist2(ax, ay, bx, by, world.width, world.height) < within * within;
}

/**
 * The Monster Huts of the world, one for each monster of the sheet that has an outside XP in entity 9 (once, on every size of world). A hut
 * stands on an island of its monster's treasure level, and where on it depends on the monster: the monsters of a level are ranked by XP, and the
 * hut of the weakest stands where the level is lowest (nearest the town the level begins at), the hut of the strongest where it is highest (nearest
 * the town of the next level). The spots are ranked the same way, so that the huts spread evenly over the island. A pure function of the world seed.
 */
export function hutsOf(world: World): HutSpot[] {
  return hutIndex(world).huts;
}

export function hutIndex(world: World): { huts: HutSpot[]; byId: Map<string, HutSpot> } {
  const known = cache.get(world);
  if (known) return known;
  const huts = makeHuts(world);
  const made = { huts, byId: new Map(huts.map((h) => [h.id, h])) };
  cache.set(world, made);
  return made;
}

function makeHuts(world: World): HutSpot[] {
  // the town the game begins in: nothing stands within `SAFE_RADIUS` of it, and the huts of levels 1 and 2 are laid out outwards from it
  const start = world.anchorOf(0, 0);
  const wanted = hutMonsters(world.size);
  const fantastic = world.ruleset === "fantastic";
  // what already stands on open ground and must keep its ways: the mascots, the wagons of the talent traders
  const blockers: { x: number; y: number }[] = [...overworldMascotSpots(world)];
  for (const p of world.allPois()) if (p.kind === "town") blockers.push(...caravansOf(world, p));
  const out: HutSpot[] = [];
  for (let level = 1; level <= 5; level++) {
    const spawners = monsterIdsOf(world.ruleset).filter((id) => MONSTERS[id]!.outside === "hut" && MONSTERS[id]!.treasure_level === level).sort((a, b) => MONSTERS[a]!.xp - MONSTERS[b]!.xp || a - b);
    if (spawners.length === 0) continue;
    const rng = rngFor(world.rootSeed, LAYER.SPAWN, "hutsites", level);
    // spots on the islands of the level, ordered by their distance from Starthaven: the weakest hut of a level is the nearest to it, the next weakest the
    // second nearest, and so on, so the monsters grow harder from the town outwards (26th playtest: in every level, not only on the start island)
    const spots: { x: number; y: number; island: number; biome: Biome; reach: number; fromStart: number }[] = [];
    const seen = new Set<number>();
    for (const isl of world.islands) {
      if (!isl.tiers.includes(level)) continue;
      for (let n = 0; n < SAMPLES; n++) {
        const x = world.wrapX(isl.x + rng.range(isl.box.x0, isl.box.x1));
        const y = world.wrapY(isl.y + rng.range(isl.box.y0, isl.box.y1));
        const key = y * world.width + x;
        if (seen.has(key) || world.islandAt(x, y) !== isl || world.tierAt(x, y) !== level) continue;
        seen.add(key);
        const t = world.tile(x, y);
        if (t.ground !== GROUND.LAND || t.deco !== DECO.NONE || t.poiId !== null) continue;
        const fromStart = wrapDist2(x, y, start.x, start.y, world.width, world.height);
        if (fromStart < LEAST_START * LEAST_START || safeSpots(world).some((p) => wrapDist2(x, y, p.x, p.y, world.width, world.height) < LEAST_START * LEAST_START)) continue;
        const reach = wrapDist2(x, y, start.x, start.y, world.width, world.height);
        spots.push({ x, y, island: isl.index, biome: isl.biome, reach, fromStart });
      }
    }
    spots.sort((a, b) => a.reach - b.reach || a.y - b.y || a.x - b.x);
    if (spots.length === 0) continue;
    // room for a hut's monsters, as far as the ground alone allows (a spot that has too little never gets a hut, whatever the others stand)
    const room = new Map<number, number>();
    const roomAt = (i: number, id: string): number => {
      let n = room.get(i);
      if (n === undefined) {
        const spot = spots[i]!;
        n = slotsAround(world, id, spot.x, spot.y, spot.island, start, [], wanted).length;
        room.set(i, n);
      }
      return n;
    };
    // The huts go from the weakest monster to the strongest, each on the spot nearest to the town that the rules of the pass allow and not nearer
    // than the hut before it: the nearest hut to the town is the weakest monster's, the second nearest the next one's, and so on. The rules loosen
    // for the whole level together (a hut that did not fit would otherwise jump the order), until every hut of the level has its place.
    for (let p = 0; p < PASSES.length; p++) {
      const pass = PASSES[p]!;
      const last = p === PASSES.length - 1;
      const needed = Math.max(1, Math.ceil((wanted * pass.share) / 100));
      const placed: HutSpot[] = [];
      let from = 0;
      let fits = true;
      for (const monster of spawners) {
        // the copy number stays in the id: the saves of earlier versions know the huts by it
        const copy = 0;
        const id = `${monster}.${copy}`;
        let found = false;
        for (let i = from; i < spots.length; i++) {
          const spot = spots[i]!;
          if (spot.fromStart < pass.start * pass.start || roomAt(i, id) < needed) continue;
          // Fantastic Islands: a cold monster's hut does not stand in the desert or on lava, a fire monster's not in the snow (`biomeRules.ts`); the loosest pass is the last word and leaves the ban
          if (fantastic && !last && !biomeAllows(MONSTERS[monster]!, spot.biome)) continue;
          const { x, y } = spot;
          const all = [...out, ...placed];
          if (all.some((h) => near(world, x, y, h.x, h.y, pass.apart))) continue;
          if (blockers.some((b) => b.x === x && b.y === y)) continue;
          if (world.poiAtEntrance(x, y) !== null || world.nearPyramid(x, y) || !world.leavesPassage(x, y) || !world.keepsRingOpen(x, y, [...blockers, ...all]) || !world.isOpenGround(x, y)) continue;
          const slots = slotsAround(world, id, x, y, spot.island, start, all, wanted);
          if (slots.length < needed) continue;
          placed.push({ id, monster, copy, x, y, island: spot.island, slots });
          from = i + 1;
          found = true;
          break;
        }
        if (!found) {
          fits = false;
          // the loosest rules are the last word: a hut that does not fit even then is left out, the others keep their places
          if (!last) break;
        }
      }
      if (fits || last) {
        out.push(...placed);
        break;
      }
    }
  }
  return out;
}

/** The places of a hut's monsters: ground of the hut's island within `HUT_RADIUS` tiles of it, open to walk, at least two tiles from each other. */
function slotsAround(world: World, id: string, hx: number, hy: number, island: number, start: { x: number; y: number }, others: readonly HutSpot[], count: number): HutSlot[] {
  const rng = rngFor(world.rootSeed, LAYER.SPAWN, "hutslots", id);
  const cells: [number, number][] = [];
  for (let oy = -HUT_RADIUS; oy <= HUT_RADIUS; oy++) for (let ox = -HUT_RADIUS; ox <= HUT_RADIUS; ox++) if (ox !== 0 || oy !== 0) cells.push([hx + ox, hy + oy]);
  rng.shuffle(cells);
  const out: HutSlot[] = [];
  const taken = new Set<number>(others.flatMap((h) => h.slots.map((s) => world.wrapY(s.y) * world.width + world.wrapX(s.x))));
  for (const [cx, cy] of cells) {
    if (out.length >= count) break;
    const x = world.wrapX(cx);
    const y = world.wrapY(cy);
    if (taken.has(y * world.width + x)) continue;
    // the hut's own ring: nothing stands right next to it
    if (Math.max(Math.abs(cx - hx), Math.abs(cy - hy)) < 2) continue;
    if (world.islandAt(x, y)?.index !== island) continue;
    const t = world.tile(x, y);
    if (t.ground !== GROUND.LAND || t.deco !== DECO.NONE || t.poiId !== null) continue;
    if (inSafeZone(world, x, y) || nearTownExit(world, x, y)) continue;
    if (out.some((s) => Math.max(Math.abs(s.x - cx), Math.abs(s.y - cy)) < 2)) continue;
    if (world.poiAtEntrance(x, y) !== null || !world.isOpenGround(x, y)) continue;
    out.push({ x: cx, y: cy });
  }
  return out;
}

/** The distance in tiles (straight line, round the globe) from a spot to a hut slot, for "out of sight" tests. */
export function slotDistance(world: World, x: number, y: number, slot: HutSlot): number {
  return Math.max(Math.abs(wrapDelta(x, slot.x, world.width)), Math.abs(wrapDelta(y, slot.y, world.height)));
}

/** The gold of burning a hut down: 13 times the gold of its monster, rounded up to the next thousand. */
export function hutGold(monster: number): number {
  return Math.ceil((13 * MONSTERS[monster]!.gold) / 1000) * 1000;
}

/** Items in the pile of a burnt hut. */
export const HUT_ITEMS = 7;
