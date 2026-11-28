import type { Rng } from "../core/rng";
import { isUndead, monsterGroup, type MonsterDef } from "../data/tables";
import { monsterShots, RULES, wolfBelow } from "./balance";
import { applyHit, meleeDamage, monsterById, monsterDamage, rangedDamage, spellDamageToMonster, type DamageType } from "./combat";
import { anyoneLeft, baseValue, canAct, isRifted, itemBonus } from "./character";
import type { ConditionEvent } from "./conditions";
import { ACTION_MINUTES, addXp, advanceTime } from "./party";
import { generateItem } from "./items";
import type { Condition, Item, Party, TimedEffect } from "./types";

/** Radius (in tiles) within which monsters notice and attack the party (MONSTER_ACTION_RADIUS of the old game). */
export const MONSTER_ACTION_RADIUS = 7;
/**
 * How far the party shoots, in tiles along the longer axis (the old game: one less than the action radius, 28th playtest: one more). It must never exceed the
 * action radius, which is measured the same way: a monster that can be shot at is awake, and the party can shoot back at every monster that shoots at it.
 */
export const SHOT_RANGE = MONSTER_ACTION_RADIUS;
/** Share of a Clumsy monster's attacks that do not take place. */
const CLUMSY_MISS = 0.25;
const PATH_STEP_LIMIT = 30;
/** The search that goes round other monsters needs more room than the old game's 30 steps: a detour round a crowd is longer than the straight way. */
const MOVE_STEP_LIMIT = 80;

/** What the combat engine needs to know about the map under it. */
export interface GridView {
  /** Cell can be entered by land monsters (no wall, no chest, no closed door). */
  walkable(x: number, y: number): boolean;
  water(x: number, y: number): boolean;
  /** Blocks line of sight and ranged attacks. */
  opaque(x: number, y: number): boolean;
  /** An item that stops a shot without being a wall (gate, barrel, statue): the old game kept monsters from shooting past it. */
  obstacle?(x: number, y: number): boolean;
  /**
   * A wall piece stands on the border of two neighbouring cells although both can be stood in (the slab of a campaign brittle wall,
   * whose cell the party may enter): nobody reaches across it, neither with a blade nor with a shot.
   */
  wallBetween?(x0: number, y0: number, x1: number, y1: number): boolean;
  /** The walls of the map have round corners (the spaceship): an exact diagonal shot passes a corner of which only one of the two flanking tiles is a wall. Elsewhere one is enough to stop it. */
  roundCorners?: boolean;
  /**
   * A closed door that a monster which has noticed the party opens on its way (the sliding doors of the spaceship, not its airlocks). `walkable` and `opaque` still treat it as
   * shut: a monster behind it knows nothing of the party until it has noticed it by another way, and only then the door is no obstacle (user, 6. 11. 2026).
   */
  opensDoor?(x: number, y: number): boolean;
}

export interface MonsterInstance {
  uid: string;
  defId: number;
  x: number;
  y: number;
  hp: number;
  /** Dimensional Phasing: monster turns left. The monster neither moves nor attacks, and nothing can hurt it. */
  phased?: number;
  /** Set for good once Dimensional Phasing has shifted this monster: it goes into the other dimension once only (robots never). */
  wasPhased?: boolean;
  /** Immobilize: monster turns left in which the monster cannot move (it can still strike). */
  immobile?: number;
  /** Set for good once Immobilize has been cast on this monster: it works once on each. */
  wasImmobilized?: boolean;
  /** Clumsy: some of the monster's attacks fail, until it dies. */
  clumsy?: boolean;
  /** Toxic Cloud: one entry for each cast that still works on the monster (they stack): the monster turns left and what the poison does each of them. */
  poison?: { turns: number; damage: number }[];
  /** Acid Spray: how many times it has eaten into the monster's armor (`monsterArmor`). */
  armorCuts?: number;
  /** Disintegrate: the armor points it has taken away so far (`monsterArmor`), ten for each hit that left the monster alive. */
  armorLost?: number;
  /** Gravity drew the monster to the party this turn: it spent the turn on that and does not strike until the next one. */
  pulled?: boolean;
  /** The share (in percent) of the sheet's XP this monster gives; 100 when unset. The monsters of a Monster Hut give more or less by world size. */
  xpPercent?: number;
  /**
   * Set for good the first time the monster is awake: it has a way to the party within the action radius (a shut door gives none, so a monster behind one stays asleep). From then
   * on it opens the doors in its way (`GridView.opensDoor`).
   */
  alerted?: boolean;
}

/** The XP the party gets for this monster. */
export function monsterXp(m: MonsterInstance, def: MonsterDef, factor = 1): number {
  const xp = Math.floor((def.xp * (m.xpPercent ?? 100)) / 100);
  // bug_fix_59: the experience factor of the world (`actions/rewardScale.ts`); a monster that gave any gives at least 1
  return factor === 1 || xp <= 0 ? xp : Math.max(1, Math.floor(xp * factor));
}

export interface Encounter {
  monsters: MonsterInstance[];
  battleMode: boolean;
  /** Character indices in the order they act this round (fastest first). */
  sequence: number[];
  attacker: number | null;
  /** The experience factor of the world (`RewardScale.xp`, set by the game; absent: 1). */
  xpScale?: number;
}

export type CombatEvent =
  | { type: "monster_move"; uid: string; from: [number, number]; to: [number, number] }
  /** The monster spends its step on opening the door on the next tile of its way (`GridView.opensDoor`); the game opens it, the monster walks through on its next step. */
  | { type: "monster_open_door"; uid: string; at: [number, number] }
  /** Gravity: the monster is drawn to the party at once (a quick slide, no walking). */
  | { type: "monster_pull"; uid: string; from: [number, number]; to: [number, number] }
  | { type: "monster_attack"; uid: string; target: number; damage: number; ranged: boolean; damageType: DamageType; conditions: Condition[]; drained?: number; aged?: number; agedToDeath?: boolean }
  /** A Troll or a Vampire heals a share of its health at the end of a monster turn. */
  | { type: "monster_regen"; uid: string; amount: number }
  | { type: "party_attack"; attacker: number | null; kind: "melee" | "ranged" | "magic"; uid: string; defId: number; damage: number; shots?: number; /** The element of an area spell's hit on this monster (Elemental Storm: one for each). */ element?: string; /** The hit is Toxic Cloud's poison working at the end of a monster turn. */ poison?: boolean }
  /** Toxic Cloud has reached this monster (`stacks`: the casts that work on it now). */
  | { type: "monster_poisoned"; uid: string; defId: number; stacks: number }
  /** Acid Spray has eaten into this monster's armor: what is left of it. */
  | { type: "monster_armor"; uid: string; defId: number; armor: number; cause?: "disintegrate" }
  /** The Wolf mascot finishes off a monster the party has wounded below `WOLF_EXECUTE_BELOW` of its health. */
  | { type: "wolf_kill"; uid: string; defId: number }
  | { type: "monster_dead"; uid: string; defId: number; x: number; y: number; xp: number; loot: { gold: number; item: Item | null } }
  | { type: "denied"; reason: "no_ranged_weapon" | "out_of_range" | "no_target" | "cannot_act" }
  /** The action took its minutes and these spells ran out meanwhile. */
  | { type: "effects_ended"; effects: TimedEffect[] }
  /** The action took its minutes and these conditions ran out (poison killing, drink turning into weakness). */
  | { type: "conditions_ended"; conditions: ConditionEvent[] }
  | { type: "defeat" };

export function createEncounter(): Encounter {
  return { monsters: [], battleMode: false, sequence: [], attacker: null };
}

export function createMonster(uid: string, defId: number, x: number, y: number): MonsterInstance {
  return { uid, defId, x, y, hp: monsterById(defId).health };
}

const DIRS: [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

// ---------------------------------------------------------------- pathfinding

interface HeapItem {
  priority: number;
  dist: number;
  x: number;
  y: number;
}

class MinHeap {
  private items: HeapItem[] = [];
  get size(): number {
    return this.items.length;
  }
  private less(a: HeapItem, b: HeapItem): boolean {
    // Of two nodes with the same priority the one that has come farther goes first (the old game's tuple order took the nearer one, so that on an open
    // field every node of the rectangle to the goal was searched before the goal itself: a monster seven tiles off on the diagonal found no way
    // within the step limit and stood still while the party shot at it); then by position, so that the order stays fixed
    return a.priority !== b.priority ? a.priority < b.priority : a.dist !== b.dist ? a.dist > b.dist : a.x !== b.x ? a.x < b.x : a.y < b.y;
  }
  push(item: HeapItem): void {
    const a = this.items;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(a[i]!, a[p]!)) break;
      [a[i], a[p]] = [a[p]!, a[i]!];
      i = p;
    }
  }
  pop(): HeapItem {
    const a = this.items;
    const top = a[0]!;
    const last = a.pop()!;
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && this.less(a[l]!, a[m]!)) m = l;
        if (r < a.length && this.less(a[r]!, a[m]!)) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m]!, a[i]!];
        i = m;
      }
    }
    return top;
  }
}

/**
 * Path from a monster to a tile next to the player, limited to a box around the player and to 30 expansions,
 * exactly like way_to_player of the old game. Returns the cells to walk (without the start), or null.
 */
export function wayToPlayer(
  view: GridView,
  def: MonsterDef,
  mx: number,
  my: number,
  px: number,
  py: number,
  radius = MONSTER_ACTION_RADIUS,
  /** Tiles that another monster stands on: no way leads through them, and none of them is a goal. Without it monsters queue up behind the first one. */
  taken?: (x: number, y: number) => boolean,
  stepLimit = PATH_STEP_LIMIT,
): [number, number][] | null {
  const water = def.terrain === "water";
  const blocked = (x: number, y: number) => (water ? !view.water(x, y) : def.terrain === "both" ? !view.walkable(x, y) && !view.water(x, y) : !view.walkable(x, y)) || (taken?.(x, y) ?? false);
  // a tile on the far side of a wall piece is next to the party on the map only
  const reachable = DIRS.filter(([dx, dy]) => !view.wallBetween?.(px, py, px + dx, py + dy) && !taken?.(px + dx, py + dy));
  if (reachable.length === 0) return null;
  const goals = new Set<string>(reachable.map(([dx, dy]) => `${px + dx},${py + dy}`));
  const goalList = reachable.map(([dx, dy]) => [px + dx, py + dy] as [number, number]);
  const heuristic = (x: number, y: number) => Math.min(...goalList.map(([gx, gy]) => Math.abs(x - gx) + Math.abs(y - gy)));

  const visited = new Set<string>();
  const cameFrom = new Map<string, string>();
  const heap = new MinHeap();
  heap.push({ priority: 0, dist: 0, x: mx, y: my });
  let steps = 0;
  while (heap.size > 0 && steps < stepLimit) {
    steps++;
    const { dist, x, y } = heap.pop();
    const key = `${x},${y}`;
    if (visited.has(key)) continue;
    visited.add(key);
    if (Math.abs(x - px) > radius || Math.abs(y - py) > radius) continue;
    if (goals.has(key)) {
      const path: [number, number][] = [];
      let cur: string | undefined = key;
      while (cur !== undefined && cameFrom.has(cur)) {
        const [cx, cy] = cur.split(",").map(Number) as [number, number];
        path.push([cx, cy]);
        cur = cameFrom.get(cur);
      }
      return path.reverse();
    }
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      const nkey = `${nx},${ny}`;
      if (visited.has(nkey) || blocked(nx, ny)) continue;
      if (Math.abs(nx - px) > radius || Math.abs(ny - py) > radius) continue;
      // 53rd playtest, point 14: a support beam or a wall piece on the edge shuts the step for a monster as it shuts it for the party
      if (view.wallBetween?.(x, y, nx, ny)) continue;
      heap.push({ priority: dist + 1 + heuristic(nx, ny), dist: dist + 1, x: nx, y: ny });
      if (!cameFrom.has(nkey)) cameFrom.set(nkey, key);
    }
  }
  return null;
}

/** A fraction `[numerator, denominator]` with a positive denominator, so that two of them compare without rounding. */
type Frac = readonly [number, number];
const FRAC_ZERO: Frac = [0, 1];
const FRAC_ONE: Frac = [1, 1];
const FRAC_FAR: Frac = [1000, 1];
const fracLess = (a: Frac, b: Frac): boolean => a[0] * b[1] < b[0] * a[1];
const fracMax = (a: Frac, b: Frac): Frac => (fracLess(a, b) ? b : a);
const fracMin = (a: Frac, b: Frac): Frac => (fracLess(a, b) ? a : b);

/**
 * The part of the segment (as fractions of its length) that lies strictly inside the column of the tile `offset` tiles away
 * from the start, when the segment moves `delta` tiles along that axis. Null if it never does.
 */
function insideTile(offset: number, delta: number): [Frac, Frac] | null {
  if (delta === 0) return offset === 0 ? [[-FRAC_FAR[0], 1], FRAC_FAR] : null;
  // the tile spans offset-1/2 .. offset+1/2, so the segment is in it between t = (offset-1/2)/delta and (offset+1/2)/delta
  const a: Frac = delta > 0 ? [2 * offset - 1, 2 * delta] : [-(2 * offset + 1), -2 * delta];
  const b: Frac = delta > 0 ? [2 * offset + 1, 2 * delta] : [-(2 * offset - 1), -2 * delta];
  return [a, b];
}

/**
 * Can a shot fly from tile (x0,y0) to tile (x1,y1)? It travels the straight line between the tile centres and is stopped
 * by every blocking tile that line cuts into, corners included (a Bresenham walk let shots slip through the corner of a
 * wall). Passing exactly through the point where two blocking tiles touch diagonally stops it as well, since they leave
 * no gap; on a slanted line (not 45 degrees) already one blocking tile at that point stops it (53rd playtest, point 26). The two end tiles never block. The arithmetic is exact (integers only), so the answer does not depend on rounding.
 */
export function lineOfSight(view: GridView, enc: Encounter | null, x0: number, y0: number, x1: number, y1: number, monstersBlock = false): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  if (dx === 0 && dy === 0) return true;
  // a wall piece on the border of the first or the last tile stops what leaves or enters through it: the segment leaves a tile
  // through the side its steeper axis points to, and a tie goes through the corner, where either side counts
  if (view.wallBetween) {
    const sx = Math.sign(dx);
    const sy = Math.sign(dy);
    if (Math.abs(dx) >= Math.abs(dy) && sx !== 0 && (view.wallBetween(x0, y0, x0 + sx, y0) || view.wallBetween(x1, y1, x1 - sx, y1))) return false;
    if (Math.abs(dy) >= Math.abs(dx) && sy !== 0 && (view.wallBetween(x0, y0, x0, y0 + sy) || view.wallBetween(x1, y1, x1, y1 - sy))) return false;
  }
  const blocks =(x: number, y: number): boolean => view.opaque(x, y) || (view.obstacle?.(x, y) ?? false) || (monstersBlock && !!enc?.monsters.some((m) => m.x === x && m.y === y));
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      if ((x === x0 && y === y0) || (x === x1 && y === y1)) continue;
      const across = insideTile(x - x0, dx);
      const down = insideTile(y - y0, dy);
      if (!across || !down) continue;
      const from = fracMax(across[0], down[0]);
      const to = fracMin(across[1], down[1]);
      // the open tile and the closed segment 0..1 overlap: the line cuts into this tile (asking the map costs more than the check)
      if (fracLess(from, to) && fracLess(from, FRAC_ONE) && fracLess(FRAC_ZERO, to) && blocks(x, y)) return false;
    }
  }
  // the segment crosses the corner (x+1/2, y+1/2) of four tiles when both coordinates reach their half-way mark at the same moment
  for (let x = minX; x < maxX; x++) {
    for (let y = minY; y < maxY; y++) {
      if ((2 * (x - x0) + 1) * dy !== (2 * (y - y0) + 1) * dx) continue;
      // going the same way on both axes it passes between (x,y) and (x+1,y+1), otherwise between (x+1,y) and (x,y+1)
      const same = dx * dy > 0;
      const first = blocks(same ? x + 1 : x, y);
      const second = blocks(same ? x : x + 1, y + 1);
      // 53rd playtest, point 26: on a slanted line (not an exact diagonal) one blocking tile at the corner is enough: the shot would graze the wall and, with a body of its own, did not get through
      // (Catacombs of Lunzea: an archer on 14/58 hit a party on 17/57 past the wall on 16/58).
      // 62nd playtest, point 7: so is it on an exact diagonal (a wall in front of the party and the monster beside it: the shot does not fly round the corner). Only where the corners are round
      // (`GridView.roundCorners`, the spaceship) both must block, as before: the rounded wall leaves the gap.
      if (Math.abs(dx) === Math.abs(dy) && view.roundCorners ? first && second : first || second) return false;
    }
  }
  return true;
}

// ---------------------------------------------------------------- monsters acting

interface Scanned {
  monster: MonsterInstance;
  path: [number, number][] | null;
  steps: number;
}

/** In another dimension (Dimensional Phasing): out of the fight. */
export function isPhased(m: MonsterInstance): boolean {
  return (m.phased ?? 0) > 0;
}

/** The map as one monster sees it: a monster that has noticed the party walks through the doors it can open. */
function viewOf(view: GridView, m: MonsterInstance): GridView {
  const opens = view.opensDoor;
  return m.alerted && opens ? { ...view, walkable: (x, y) => view.walkable(x, y) || opens(x, y) } : view;
}

function scan(view: GridView, enc: Encounter, px: number, py: number, radius: number): Scanned[] {
  const found: Scanned[] = [];
  for (const monster of enc.monsters) {
    if (monster.hp <= 0 || isPhased(monster)) continue;
    // the square the party shoots into and the search box of `wayToPlayer` (a circle left monsters asleep in the corners that the party could already hit)
    if (Math.max(Math.abs(monster.x - px), Math.abs(monster.y - py)) > radius) continue;
    // the search that moves the monster: whoever has a way to go is awake (the shorter search of the old game missed ways that were there)
    let path = wayToPlayer(view, monsterById(monster.defId), monster.x, monster.y, px, py, radius, undefined, MOVE_STEP_LIMIT);
    // the first way found wakes it for good; before that a shut door is a wall to it, afterwards a door it can open is not
    if (path) monster.alerted = true;
    else if (monster.alerted) path = wayToPlayer(viewOf(view, monster), monsterById(monster.defId), monster.x, monster.y, px, py, radius, undefined, MOVE_STEP_LIMIT);
    found.push({ monster, path, steps: path ? path.length : 9999 });
  }
  return found.sort((a, b) => a.steps - b.steps);
}

/**
 * Wakes the monsters that have a way to the party within the radius, without anybody taking a turn (`scan` sets `alerted` for good, and an awake monster opens the sliding doors
 * in its way). The party opens a door of the spaceship: the monsters behind it come for the party from that moment, not only after they have had a turn of their own. Returns
 * the monsters that woke up now.
 */
export function alertMonsters(view: GridView, enc: Encounter, px: number, py: number, radius = MONSTER_ACTION_RADIUS): MonsterInstance[] {
  const before = new Set(enc.monsters.filter((m) => m.alerted).map((m) => m.uid));
  scan(view, enc, px, py, radius);
  return enc.monsters.filter((m) => m.alerted && !before.has(m.uid));
}

/**
 * The monsters that would come for a camping party: within the action radius and with a way to it (`distance_in_steps < 9999`
 * of the old rest function). Monsters behind a wall or across water that they cannot cross do not count.
 */
export function monstersReaching(view: GridView, enc: Encounter, px: number, py: number, radius = MONSTER_ACTION_RADIUS): MonsterInstance[] {
  return scan(view, enc, px, py, radius)
    .filter((s) => s.path !== null)
    .map((s) => s.monster);
}

/** Next to each other on the map and not parted by a wall piece. */
export function isAdjacent(x: number, y: number, px: number, py: number, view?: GridView): boolean {
  const next = (Math.abs(x - px) === 1 && y === py) || (Math.abs(y - py) === 1 && x === px);
  return next && !view?.wallBetween?.(x, y, px, py);
}

/** Candidates a monster may attack: everybody who is not dead or knocked out (sleepers included). */
function targets(party: Party): number[] {
  return party.characters.map((c, i) => (isRifted(c) || c.conditions.some((x) => x === "Dead" || x === "Rotten" || x === "Unconscious" || x === "Petrified") ? -1 : i)).filter((i) => i >= 0);
}

/** Acid Spray: every hit takes this share of the monster's own armor away, and the armor never goes below nothing. */
export const ACID_SPRAY_ARMOR_SHARE = 0.1;

/** Disintegrate: the armor points every hit takes away from the monster (SPELLS.md, "Updated"; cumulative, the armor never goes below 0). */
export const DISINTEGRATE_ARMOR_LOSS = 10;

/**
 * The armor a monster has now: its table value less what Acid Spray has eaten (10 % of the table value for each hit, rounded to whole points) and what Disintegrate has taken
 * (10 points for each hit); both add up, and the armor never goes below nothing.
 */
export function monsterArmor(m: Pick<MonsterInstance, "defId" | "armorCuts" | "armorLost">): number {
  const armor = monsterById(m.defId).armor;
  return Math.max(0, armor - Math.round(armor * ACID_SPRAY_ARMOR_SHARE * (m.armorCuts ?? 0)) - (m.armorLost ?? 0));
}

/** The monster's table entry with the armor it has now: what blows and arrows are worked out against. */
function armoredDef(m: MonsterInstance): MonsterDef {
  const def = monsterById(m.defId);
  const armor = monsterArmor(m);
  return armor === def.armor ? def : { ...def, armor };
}

/** Toxic Cloud: the radius round the party (a circle, in tiles), how many monster turns each cast poisons for, and how hard it hurts each turn. */
export const TOXIC_RADIUS = 5;
export const TOXIC_TURNS = 3;

/**
 * What a monster turn counts down: Dimensional Phasing, Immobilize and the Dimensional Rift last a number of monster turns, and Toxic Cloud's poison hurts every poisoned monster once for each
 * cast that is still working (bug_fix_79: they stack, each lasts exactly three monster turns). A monster in another dimension takes nothing, and its poison waits.
 */
function endMonsterTurn(party: Party, enc: Encounter, events: CombatEvent[], rng: Rng): void {
  for (const m of [...enc.monsters]) {
    if (m.poison && m.hp > 0 && !isPhased(m)) {
      const def = monsterById(m.defId);
      const damage = m.poison.reduce((sum, p) => sum + spellDamageToMonster(def, p.damage, "acid"), 0);
      m.poison = m.poison.map((p) => ({ ...p, turns: p.turns - 1 })).filter((p) => p.turns > 0);
      if (m.poison.length === 0) delete m.poison;
      m.hp -= damage;
      events.push({ type: "party_attack", attacker: null, kind: "magic", uid: m.uid, defId: m.defId, damage, element: "acid", poison: true });
      killIfDead(party, enc, m, rng, events);
      if (m.hp <= 0) continue;
    }
    const regen = monsterById(m.defId).regen;
    if (regen > 0 && m.hp > 0) {
      const def = monsterById(m.defId);
      const healed = Math.min(def.health - m.hp, Math.max(1, Math.round(def.health * regen)));
      if (healed > 0) {
        m.hp += healed;
        events.push({ type: "monster_regen", uid: m.uid, amount: healed });
      }
    }
    if (m.pulled) m.pulled = undefined;
    if (m.phased) m.phased = m.phased > 1 ? m.phased - 1 : undefined;
    if (m.immobile) m.immobile = m.immobile > 1 ? m.immobile - 1 : undefined;
  }
  for (const c of party.characters) {
    const mods = c.mods;
    if (mods?.rift) {
      mods.rift -= 1;
      if (mods.rift <= 0) delete mods.rift;
    }
  }
}

/** Moving ends a Dimensional Rift ("if the party moves the spell is cancelled"). Returns who came back. */
export function cancelRifts(party: Party): number[] {
  const back: number[] = [];
  party.characters.forEach((c, i) => {
    if (c.mods?.rift) {
      delete c.mods.rift;
      back.push(i);
    }
  });
  return back;
}

/** How far beyond the action radius a monster that backs off from a party it cannot reach may get (user, 12. 11. 2026). */
export const FLEE_EXTRA = 3;
/** Tiles the search for a way out may expand: enough to get round a crowd in a narrow place. */
const FLEE_STEP_LIMIT = 120;

/**
 * User, 12. 11. 2026: a party that attacks from the water (a raft, a swim) cannot be reached by a land monster, and a monster without a ranged attack stood there and took it.
 * Now it backs off instead: it walks away from the party, one step a turn, up to `radius + FLEE_EXTRA` tiles from it (`FLEE_EXTRA`). Only a monster the party has hurt does (the
 * party "attacks" it: health below the maximum, which covers arrows, spells and the Wolf alike), only a pure land monster (`terrain` land) with no ranged attack (a shooter stays and
 * shoots), and only while it has no way to the party (at a shore the monsters come for the party as before).
 *
 * bug_fix_55, point 2: the same the other way round. A party on land that attacks a pure water monster (`terrain` water) cannot be reached by it either, and the monster backs off
 * through the water, away from the shore, by the same rules.
 *
 * The monsters must not block each other (a shooter standing in a bottleneck): the farthest monster moves first and clears the way for those behind it, and a monster that would
 * step onto a tile held by a monster that stays (a shooter, a healthy monster without a way) trades places with it instead of waiting behind it. Whoever cannot get any farther stays.
 */
function fleeFromWater(view: GridView, enc: Encounter, px: number, py: number, radius: number): CombatEvent[] {
  const events: CombatEvent[] = [];
  const partyInWater = view.water(px, py);
  const limit = radius + FLEE_EXTRA;
  const away = (x: number, y: number) => Math.max(Math.abs(x - px), Math.abs(y - py));
  const wounded = (m: MonsterInstance) => {
    const def = monsterById(m.defId);
    // the monster the party cannot be reached by: a land monster when the party is in the water, a water monster when it is not
    const stranded = partyInWater ? def.terrain !== "water" && def.terrain !== "both" : def.terrain === "water";
    return m.hp > 0 && m.hp < def.health && stranded && !def.ranged && !m.immobile && !isPhased(m) && away(m.x, m.y) <= limit;
  };
  const fleeing = enc.monsters
    .filter(wounded)
    .filter((m) => wayToPlayer(viewOf(view, m), monsterById(m.defId), m.x, m.y, px, py, radius, undefined, MOVE_STEP_LIMIT) === null)
    // the farthest first (equal distance by uid, so the order does not depend on the list)
    .sort((a, b) => away(b.x, b.y) - away(a.x, a.y) || (a.uid < b.uid ? -1 : 1));
  const fleeingUids = new Set(fleeing.map((m) => m.uid));
  // the score of a tile: the distance to the party along the longer axis (the radius is measured so), then the straight distance
  const score = (x: number, y: number) => away(x, y) * 10000 + (x - px) ** 2 + (y - py) ** 2;

  for (const m of fleeing) {
    const at = (x: number, y: number) => enc.monsters.find((o) => o !== m && o.hp > 0 && o.x === x && o.y === y);
    // a monster that stays and can be moved: it makes room by trading places
    const swappable = (o: MonsterInstance) => !fleeingUids.has(o.uid) && !o.immobile && !isPhased(o);
    const inWater = monsterById(m.defId).terrain === "water";
    const open = (x: number, y: number) => (x !== px || y !== py) && (inWater ? view.water(x, y) : view.walkable(x, y));

    // breadth-first over the walkable tiles within the limit; remembers the first step of the way to each tile
    const start = `${m.x},${m.y}`;
    const firstStep = new Map<string, [number, number]>();
    const seen = new Set<string>([start]);
    const queue: [number, number][] = [[m.x, m.y]];
    let best: { key: string; score: number } | null = null;
    const here = score(m.x, m.y);
    for (let head = 0, expanded = 0; head < queue.length && expanded < FLEE_STEP_LIMIT; head++, expanded++) {
      const [x, y] = queue[head]!;
      const key = `${x},${y}`;
      if (key !== start) {
        // a goal is a free tile (a tile held by a monster that stays is only passed, by trading places on the first step)
        if (!at(x, y)) {
          const s = score(x, y);
          if (s > here && (!best || s > best.score)) best = { key, score: s };
        }
      }
      for (const [dx, dy] of DIRS) {
        const nx = x + dx;
        const ny = y + dy;
        const nkey = `${nx},${ny}`;
        if (seen.has(nkey) || away(nx, ny) > limit || !open(nx, ny)) continue;
        if (view.wallBetween?.(x, y, nx, ny)) continue;
        const holder = at(nx, ny);
        if (holder && !swappable(holder)) continue;
        seen.add(nkey);
        firstStep.set(nkey, key === start ? [nx, ny] : firstStep.get(key)!);
        queue.push([nx, ny]);
      }
    }
    if (!best) continue;
    const step = firstStep.get(best.key);
    if (!step) continue;
    const [sx, sy] = step;
    const holder = at(sx, sy);
    if (holder) {
      events.push({ type: "monster_move", uid: holder.uid, from: [sx, sy], to: [m.x, m.y] });
      holder.x = m.x;
      holder.y = m.y;
    }
    events.push({ type: "monster_move", uid: m.uid, from: [m.x, m.y], to: [sx, sy] });
    m.x = sx;
    m.y = sy;
  }
  return events;
}

/**
 * Monsters that regenerate (`regen` > 0: Troll, Vampire, Vampire King, Elder Treant, Treant King) are whole again once the party is out of their sight (user, 25. 11. 2026, `docs/REGELN_SPIEL.md`):
 * those that stand beyond `radius` from the party (`MONSTER_ACTION_RADIUS`: the party has walked away, or a teleport, a jump or a portal set it down elsewhere), or all of them when the party has
 * slept (`everybody`: a night in camp or in a Super Shelter). Monsters that do not regenerate keep their wounds. A monster at the party's side (`enc.battleMode`) is within the radius and only heals
 * with every step (`endMonsterTurn`). Returns how many were healed.
 */
export function restoreRegenerators(enc: Encounter, px: number, py: number, radius = MONSTER_ACTION_RADIUS, everybody = false): number {
  let healed = 0;
  for (const m of enc.monsters) {
    if (m.hp <= 0) continue;
    const def = monsterById(m.defId);
    if (def.regen <= 0 || m.hp >= def.health) continue;
    if (!everybody && Math.max(Math.abs(m.x - px), Math.abs(m.y - py)) <= radius) continue;
    m.hp = def.health;
    healed++;
  }
  return healed;
}

/**
 * All monsters near the player act: first everybody moves one step along its path, then everybody attacks
 * (melee when adjacent, ranged when it has a ranged attack and a clear line). Port of monster_action.
 */
export function monsterTurn(party: Party, view: GridView, enc: Encounter, px: number, py: number, rng: Rng, radius = MONSTER_ACTION_RADIUS, peaceful = false): CombatEvent[] {
  const events: CombatEvent[] = [];
  const occupied = (x: number, y: number) => enc.monsters.some((m) => m.hp > 0 && m.x === x && m.y === y);

  // 1. movement: the nearest monster first, each one round the monsters that stand in the way (a monster that is next to the party holds a side
  // of it, the others look for a free side instead of waiting in a row behind it)
  for (const s of scan(view, enc, px, py, radius)) {
    const m = s.monster;
    // no way at all, or already next to the party (the way is empty)
    if (m.immobile || !s.path || s.path.length === 0) continue;
    const other = (x: number, y: number) => enc.monsters.some((o) => o !== m && o.hp > 0 && o.x === x && o.y === y);
    let first = wayToPlayer(viewOf(view, m), monsterById(m.defId), m.x, m.y, px, py, radius, other, MOVE_STEP_LIMIT)?.[0];
    if (!first) {
      // 51st playtest, point 8: the way round the other monsters is shut. A monster with a ranged attack stays where it is (it can shoot from there); one without it closes up
      // along the way that leads through the others, as far as the tiles in front of it are free (`occupied` below stops it at the monster ahead)
      if (monsterById(m.defId).ranged) continue;
      first = s.path[0];
      if (!first) continue;
    }
    const [nx, ny] = first;
    if ((nx === px && ny === py) || occupied(nx, ny)) continue;
    // a shut door on the way: the monster spends this step on opening it (the game opens it and lets it walk through on the next one)
    if (!view.walkable(nx, ny) && view.opensDoor?.(nx, ny)) {
      events.push({ type: "monster_open_door", uid: m.uid, at: [nx, ny] });
      continue;
    }
    events.push({ type: "monster_move", uid: m.uid, from: [m.x, m.y], to: [nx, ny] });
    m.x = nx;
    m.y = ny;
  }

  // 1b. a party that attacks from the water (or a water monster attacked from land): the wounded monsters without a way to it back off
  events.push(...fleeFromWater(view, enc, px, py, radius));

  // 57th playtest, point 3: the monsters round a Super Shelter come up to the party but do not strike, and no turn of a spell effect runs out
  if (peaceful) return events;

  // 2. attacks
  for (const s of scan(view, enc, px, py, radius)) {
    if (s.monster.pulled) continue;
    const def = monsterById(s.monster.defId);
    const ranged = !isAdjacent(s.monster.x, s.monster.y, px, py, view);
    if (ranged) {
      if (!def.ranged) continue;
      // MONSTER_CAN_RANGE_ATTACK_THROUGH_OTHERS is true in the old game: other monsters do not block a shot
      if (!lineOfSight(view, enc, s.monster.x, s.monster.y, px, py, false)) continue;
    }
    // the number of attacks in a row counts in full in melee only; BALANCE v4: from afar half of them, at most two (`monsterShots`);
    // LEGACY (balance v4): a shot from afar was one a turn
    const attacks = ranged ? monsterShots(def.no_of_attacks) : def.no_of_attacks;
    const distance = Math.max(Math.abs(s.monster.x - px), Math.abs(s.monster.y - py));
    for (let n = 0; n < attacks; n++) {
      let candidates = targets(party);
      if (candidates.length === 0) break;
      // Clumsy: one attack in four does not take place (a tenth until 22. 11. 2026)
      if (s.monster.clumsy && rng.float() < CLUMSY_MISS) continue;
      if (def.preferred_enemy) {
        const matching = candidates.filter((i) => party.characters[i]!.classType.includes(def.preferred_enemy!));
        if (matching.length > 0) candidates = matching;
      }
      // Hits All: one blow lands on every hero who can be hit, each with its own roll
      const victims = def.hits_all ? candidates : [candidates[rng.int(candidates.length)]!];
      for (const target of victims) {
        const damage = monsterDamage(party, def, party.characters[target]!, ranged, distance, rng);
        // (a shot carries the special attack too: the Terminator only ever shoots, and "causes_status_eradication" never came to pass)
        const hit = applyHit(party, target, damage, def, rng);
        events.push({
          type: "monster_attack",
          uid: s.monster.uid,
          target,
          damage: hit.damage,
          ranged,
          damageType: def.attack_type.toLowerCase() as DamageType,
          conditions: hit.conditions,
          ...(hit.drained ? { drained: hit.drained } : {}),
          ...(hit.aged ? { aged: hit.aged } : {}),
          ...(hit.agedToDeath ? { agedToDeath: true } : {}),
        });
        if (hit.defeated) {
          events.push({ type: "defeat" });
          endMonsterTurn(party, enc, events, rng);
          return events;
        }
      }
    }
  }
  endMonsterTurn(party, enc, events, rng);
  return events;
}

// ---------------------------------------------------------------- party acting

export function updateBattleMode(enc: Encounter, px: number, py: number, view?: GridView): void {
  const adjacent = enc.monsters.some((m) => m.hp > 0 && !isPhased(m) && isAdjacent(m.x, m.y, px, py, view));
  if (!adjacent) {
    enc.battleMode = false;
    enc.sequence = [];
    enc.attacker = null;
  } else if (!enc.battleMode) {
    enc.battleMode = true;
  }
}

function rollLoot(rng: Rng, def: MonsterDef): { gold: number; item: Item | null } {
  const item = rng.float() < def.treasure_level * 0.1 ? generateItem(rng, def.treasure_level) : null;
  return { gold: def.gold, item };
}

/**
 * The Wolf in the party kills every monster that drops below this share of its health.
 * BALANCE v4: 10 % (it was 90 %, which made every fight a walk-over); the value comes from `wolfBelow()` in balance.ts, this constant is
 * the v4 value for texts and tests. LEGACY (balance v4): 0.9.
 */
export const WOLF_EXECUTE_BELOW = RULES.v4.wolfBelow;

function killIfDead(party: Party, enc: Encounter, m: MonsterInstance, rng: Rng, events: CombatEvent[]): void {
  const def = monsterById(m.defId);
  if (m.hp > 0 && party.mascot === "Wolf" && m.hp < def.health * wolfBelow()) {
    m.hp = 0;
    events.push({ type: "wolf_kill", uid: m.uid, defId: m.defId });
  }
  if (m.hp > 0) return;
  enc.monsters = enc.monsters.filter((x) => x.uid !== m.uid);
  const xp = monsterXp(m, def, enc.xpScale);
  addXp(party, xp);
  events.push({ type: "monster_dead", uid: m.uid, defId: m.defId, x: m.x, y: m.y, xp, loot: rollLoot(rng, def) });
}

/**
 * Whose turn it is in battle mode. The battle sequence is rebuilt at the start of every round (fastest character first), and
 * a character who fell since the last action hands the turn to the next one who can still act. Null outside battle mode.
 */
function beginTurn(party: Party, enc: Encounter): number | null {
  if (!enc.battleMode) return null;
  if (enc.sequence.length === 0) enc.sequence = speedOrder(party);
  let attackerIndex = enc.attacker ?? enc.sequence[0] ?? null;
  if (attackerIndex !== null && !canAct(party.characters[attackerIndex]!)) {
    // the next one in the round's order who can still act, else the fastest of anybody
    const at = enc.sequence.indexOf(attackerIndex);
    const next = enc.sequence.slice(at + 1).find((i) => canAct(party.characters[i]!)) ?? party.characters.findIndex((c) => canAct(c));
    attackerIndex = next < 0 ? null : next;
  }
  enc.attacker = attackerIndex;
  return attackerIndex;
}

/** The characters who can act, fastest first (equal speed keeps the party order). */
function speedOrder(party: Party): number[] {
  return party.characters
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => canAct(c))
    .sort((a, b) => baseValue(b.c, "spd") - baseValue(a.c, "spd") || a.i - b.i)
    .map(({ i }) => i);
}

/** Whose turn it is for the display: in battle mode the character who acts next, otherwise nobody. */
export function battleActor(party: Party, enc: Encounter): number | null {
  return beginTurn(party, enc);
}

export type PartyAttackKind = "melee" | "ranged" | "magic";

export interface PartyAttack {
  kind: PartyAttackKind;
  targetUid: string;
  /** Spells: damage and element already rolled by the caster. */
  magic?: { damage: number; type: string };
}

/** An action of the party takes ACTION_MINUTES; spells that run out meanwhile are reported so the log can say so. */
function spendAction(party: Party, events: CombatEvent[]): void {
  const { expired, conditions } = advanceTime(party, ACTION_MINUTES);
  if (expired.length > 0) events.push({ type: "effects_ended", effects: expired });
  if (conditions.length > 0) events.push({ type: "conditions_ended", conditions });
  // poison can take the last hero who could still act
  if (conditions.some((c) => c.outcome === "died") && !anyoneLeft(party.characters)) events.push({ type: "defeat" });
}

/** Moves to the next character in the round; after the last one the monsters act. */
function advanceRound(party: Party, view: GridView, enc: Encounter, px: number, py: number, rng: Rng, events: CombatEvent[]): void {
  const active = party.characters.map((c, i) => (canAct(c) ? i : -1)).filter((i) => i >= 0);
  if (enc.attacker === null) {
    enc.attacker = enc.sequence[0] ?? null;
  } else {
    const at = enc.sequence.indexOf(enc.attacker);
    let next = at + 1;
    let found = false;
    while (next < enc.sequence.length) {
      if (active.includes(enc.sequence[next]!)) {
        enc.attacker = enc.sequence[next]!;
        found = true;
        break;
      }
      next++;
    }
    if (!found) {
      // everybody has had their turn: the monsters answer, then a new round starts with the speed order of whoever is left
      enc.sequence = [];
      events.push(...monsterTurn(party, view, enc, px, py, rng));
      enc.sequence = speedOrder(party);
      enc.attacker = enc.sequence[0] ?? null;
    }
  }
  // the monsters may have just put the current attacker out of action, so look at the party again
  const stillActive = party.characters.map((c, i) => (canAct(c) ? i : -1)).filter((i) => i >= 0);
  if (enc.battleMode && (enc.attacker === null || !stillActive.includes(enc.attacker))) enc.attacker = stillActive[0] ?? null;
}

/**
 * The monster the party aims at when none stands on the line it faces: the nearest one in a cone of up to 45 degrees to either side of `(fx, fy)`
 * (the unit step of the facing) within the monsters' own action radius and in clear sight. The monsters shoot along diagonals; this gives the
 * party the same, but only as a second choice (the caller looks along the facing first). Monsters block each other's view, so a monster behind
 * another one is never chosen.
 */
export function nearestInCone(view: GridView, enc: Encounter, px: number, py: number, fx: number, fy: number): MonsterInstance | null {
  return seenInCone(view, enc, px, py, fx, fy)[0] ?? null;
}

/**
 * How many steps a monster needs to stand next to the party (the length of its way, 0 beside the party, 9999 without a way). Unlike `scan` it wakes nobody: it is only asked, for aiming.
 */
export function stepsToParty(view: GridView, m: MonsterInstance, px: number, py: number, radius = MONSTER_ACTION_RADIUS): number {
  const def = monsterById(m.defId);
  const path = wayToPlayer(view, def, m.x, m.y, px, py, radius, undefined, MOVE_STEP_LIMIT) ?? (m.alerted ? wayToPlayer(viewOf(view, m), def, m.x, m.y, px, py, radius, undefined, MOVE_STEP_LIMIT) : null);
  return path ? path.length : 9999;
}

/**
 * Options > Controls > "Range attack targets: closest" (55th playtest, point 15): among all the party can see in the cone (the facing line is its middle), the monster that needs the fewest
 * STEPS to reach the party, not the one with the shortest line: a monster ahead behind a wall of rock is farther away than a diagonal one with a free way. Equal steps go to the nearer one on the
 * map, then to the one more in front.
 */
export function closestInCone(view: GridView, enc: Encounter, px: number, py: number, fx: number, fy: number): MonsterInstance | null {
  let best: MonsterInstance | null = null;
  let bestSteps = Infinity;
  // `seenInCone` is in the order near to far (a tie goes to the one in front), and only a smaller number of steps replaces the first
  for (const m of seenInCone(view, enc, px, py, fx, fy)) {
    const steps = stepsToParty(view, m, px, py);
    if (steps < bestSteps) {
      best = m;
      bestSteps = steps;
    }
  }
  return best;
}

/**
 * The monster with the fewest hit points among all the party can see in that cone (the facing line is its middle): Options > Controls > "Range attack targets: weakest".
 * Equal hit points go to the nearer one, then to the one more in front.
 */
export function weakestInCone(view: GridView, enc: Encounter, px: number, py: number, fx: number, fy: number): MonsterInstance | null {
  // `seenInCone` is in the order near to far, and `min` keeps the first of equals
  let best: MonsterInstance | null = null;
  for (const m of seenInCone(view, enc, px, py, fx, fy)) if (!best || m.hp < best.hp) best = m;
  return best;
}

/** Every monster in the cone in clear sight, nearest first (a tie goes to the one closer to the line the party faces). */
function seenInCone(view: GridView, enc: Encounter, px: number, py: number, fx: number, fy: number): MonsterInstance[] {
  const candidates: { m: MonsterInstance; dist: number; side: number }[] = [];
  for (const m of enc.monsters) {
    if (m.hp <= 0 || isPhased(m)) continue;
    const dx = m.x - px;
    const dy = m.y - py;
    // along = how far ahead of the party, across = how far to the side: across <= along is the 45 degree limit
    const along = dx * fx + dy * fy;
    const across = Math.abs(dx * fy - dy * fx);
    if (along <= 0 || across > along || Math.max(Math.abs(dx), Math.abs(dy)) > MONSTER_ACTION_RADIUS) continue;
    candidates.push({ m, dist: dx * dx + dy * dy, side: across });
  }
  candidates.sort((a, b) => a.dist - b.dist || a.side - b.side);
  return candidates.filter((c) => lineOfSight(view, enc, px, py, c.m.x, c.m.y, true)).map((c) => c.m);
}

/**
 * One party action against a monster. In free roam everybody with a ranged weapon fires and the monsters answer;
 * in battle mode the characters act one after another in speed order and the monsters answer after the last one.
 * Port of attack_monster.
 */
export function partyAttack(party: Party, view: GridView, enc: Encounter, px: number, py: number, rng: Rng, attack: PartyAttack): CombatEvent[] {
  const events: CombatEvent[] = [];
  const target = enc.monsters.find((m) => m.uid === attack.targetUid && m.hp > 0 && !isPhased(m));
  if (!target) return [{ type: "denied", reason: "no_target" }];
  // arrows and spells need a clear line like the monsters' shots do: walls and closed gates stop them (melee has no distance)
  if (attack.kind !== "melee" && !lineOfSight(view, enc, px, py, target.x, target.y)) return [{ type: "denied", reason: "no_target" }];
  // (Acid Spray has eaten into its armor: blows and arrows are worked out against what is left)
  const def = armoredDef(target);
  const distance = Math.max(Math.abs(target.x - px), Math.abs(target.y - py));

  const attackerIndex = beginTurn(party, enc);

  let damage = 0;
  let shots = 1;
  if (attack.kind === "ranged") {
    if (distance > SHOT_RANGE) return [{ type: "denied", reason: "out_of_range" }];
    if (!enc.battleMode) {
      let arrows = 0;
      for (const c of party.characters) {
        if (canAct(c) && itemBonus(c, "ranged_dam_max") > 0) {
          damage += rangedDamage(c, def, distance, rng);
          arrows++;
        }
      }
      if (arrows === 0) return [{ type: "denied", reason: "no_ranged_weapon" }];
      shots = arrows;
    } else {
      const shooter = party.characters[attackerIndex ?? firstActive(party)]!;
      if (itemBonus(shooter, "ranged_dam_max") <= 0) return [{ type: "denied", reason: "no_ranged_weapon" }];
      damage = rangedDamage(shooter, def, distance, rng);
    }
  } else if (attack.kind === "melee") {
    const attacker = party.characters[attackerIndex ?? firstActive(party)]!;
    if (!canAct(attacker)) return [{ type: "denied", reason: "cannot_act" }];
    damage = meleeDamage(attacker, def, rng);
  } else if (attack.magic) {
    damage = spellDamageToMonster(def, attack.magic.damage, attack.magic.type);
  }

  target.hp -= damage;
  events.push({ type: "party_attack", attacker: attackerIndex, kind: attack.kind, uid: target.uid, defId: target.defId, damage, shots });
  killIfDead(party, enc, target, rng, events);

  if (!enc.battleMode) events.push(...monsterTurn(party, view, enc, px, py, rng));
  else advanceRound(party, view, enc, px, py, rng, events);
  spendAction(party, events);
  return events;
}

/**
 * A spell that does not hit a monster (healing, light, protection, jumping) still costs a round, as in the old game: whoever is
 * near gets to move and strike. In battle mode the caster uses up their turn like an attacker; out of battle the monsters
 * simply act once. Without this the party could heal itself in full while the monsters stood by.
 */
export function spellRound(party: Party, view: GridView, enc: Encounter, px: number, py: number, rng: Rng): CombatEvent[] {
  const events: CombatEvent[] = [];
  beginTurn(party, enc);
  if (!enc.battleMode) events.push(...monsterTurn(party, view, enc, px, py, rng));
  else advanceRound(party, view, enc, px, py, rng, events);
  spendAction(party, events);
  return events;
}

function firstActive(party: Party): number {
  const i = party.characters.findIndex((c) => canAct(c));
  return i < 0 ? 0 : i;
}

/** What every spell that works on monsters ends with: the caster's turn is over, the monsters answer, the clock moves. */
function finishSpell(party: Party, view: GridView, enc: Encounter, px: number, py: number, rng: Rng, events: CombatEvent[]): void {
  beginTurn(party, enc);
  if (!enc.battleMode) events.push(...monsterTurn(party, view, enc, px, py, rng));
  else advanceRound(party, view, enc, px, py, rng, events);
  spendAction(party, events);
}

/** The monsters a beam hits: everyone on the line from the party through `target`, up to the action radius, but not through a wall or a gate. */
function monstersOnLine(view: GridView, enc: Encounter, px: number, py: number, target: MonsterInstance): MonsterInstance[] {
  const dx = Math.abs(target.x - px);
  const dy = Math.abs(target.y - py);
  const sx = px < target.x ? 1 : -1;
  const sy = py < target.y ? 1 : -1;
  let err = dx - dy;
  let cx = px;
  let cy = py;
  const hit: MonsterInstance[] = [];
  for (let step = 0; step < MONSTER_ACTION_RADIUS; step++) {
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      cx += sx;
    }
    if (e2 < dx) {
      err += dx;
      cy += sy;
    }
    if (view.opaque(cx, cy) || view.obstacle?.(cx, cy)) break;
    const m = enc.monsters.find((x) => x.hp > 0 && x.x === cx && x.y === cy);
    if (m && !isPhased(m)) hit.push(m);
  }
  return hit;
}

/**
 * Penetrating spell: hits every monster on the line from the party through the target, up to the action radius.
 * `undead`: null = all, true = undead only, false = living only.
 */
export function spellInLine(party: Party, view: GridView, enc: Encounter, px: number, py: number, rng: Rng, targetUid: string, magic: { damage: number; type: string }, undead: boolean | null): CombatEvent[] {
  const target = enc.monsters.find((m) => m.uid === targetUid && !isPhased(m));
  if (!target) return [{ type: "denied", reason: "no_target" }];
  if (!lineOfSight(view, enc, px, py, target.x, target.y)) return [{ type: "denied", reason: "no_target" }];
  const events: CombatEvent[] = [];
  for (const m of monstersOnLine(view, enc, px, py, target)) {
    if (undead !== null && isUndead(m.defId) !== undead) continue;
    const damage = spellDamageToMonster(monsterById(m.defId), magic.damage, magic.type);
    m.hp -= damage;
    events.push({ type: "party_attack", attacker: null, kind: "magic", uid: m.uid, defId: m.defId, damage });
    killIfDead(party, enc, m, rng, events);
  }
  finishSpell(party, view, enc, px, py, rng, events);
  return events;
}

/** Spells with a rule of their own for whom they hit and how hard. */
export type SpecialSpell = "star_burst" | "fantastic_freeze" | "holy_word" | "mass_distortion" | "finger_of_death" | "meteor_shower" | "elemental_storm" | "prismatic_light" | "dragon_breath" | "turn_undead" | "pain" | "fireball" | "toxic_cloud" | "acid_spray" | "dancing_sword" | "disintegrate";

/** The elements Elemental Storm throws: three hits at the monster, one of each (bug_fix_83; before, every monster of the action radius got one of them at random). */
export const ELEMENTAL_STORM_ELEMENTS: readonly string[] = ["fire", "ice", "acid"];
/** The damage types of Prismatic Light (the spell sheet's list); every monster gets one of them at random, and its beam shines in that colour. */
export const PRISMATIC_ELEMENTS: readonly string[] = ["acid", "ice", "fire", "magic"];
/** Star Burst: everything within this many tiles of the party (a circle, not a square). */
export const STAR_BURST_RADIUS = 3;
/** Fantastic Freeze (bug_fix_81): everything in the square of this many tiles round the party (2 gives the 5 x 5 field with the party in the middle), through walls like the cloud. */
export const FANTASTIC_FREEZE_RADIUS = 2;

/** The spells that need no target: they work from the party outwards (`areaSpell`). */
export type AreaSpell = "meteor_shower" | "holy_word" | "prismatic_light" | "star_burst" | "dragon_breath" | "toxic_cloud" | "acid_spray" | "dancing_sword" | "fantastic_freeze" | "mass_distortion";

/**
 * Meteor Shower (fire) and Prismatic Light (a random one of four damage types for each monster): they need no target, they
 * hit every monster within the action radius, wall or no wall (the storm comes from the sky, the 6. 11. 2026 playtest). Holy Word (bug_fix_83) hits every undead monster the party could see in every direction.
 * Elemental Storm used to be one of them; it hits one monster three times now (`specialSpell`). Prismatic Light is the exception: "hits all monsters in view"
 * (the second 8. 11. 2026 request), the monsters `inView` says the party sees; the beams end at them and do not go through a wall. Star Burst (48th playtest, point 2) goes off at the party and hits every monster within `STAR_BURST_RADIUS` tiles, also without a clear line.
 * Dragon Breath ("Hits all monsters", 8. 11. 2026) reaches every monster of the action radius like the storm, with the one element the cast rolled (`magic.type`).
 * Fantastic Freeze (bug_fix_81) hits the 5 x 5 field round the party, Mass Distortion (bug_fix_81) every monster in view: each rolls for itself and loses half its hit points (not the level 5 ones).
 * `magic.damage` is what the spell rolled, the resistance of each monster takes its share.
 */
export function areaSpell(party: Party, view: GridView, enc: Encounter, px: number, py: number, rng: Rng, kind: AreaSpell, magic: { damage: number; type: string }, inView?: (m: MonsterInstance) => boolean): CombatEvent[] {
  const events: CombatEvent[] = [];
  const caught = enc.monsters.filter((m) => {
    if (m.hp <= 0 || isPhased(m)) return false;
    if (kind === "star_burst") return (m.x - px) ** 2 + (m.y - py) ** 2 <= STAR_BURST_RADIUS ** 2;
    // Toxic Cloud spreads from the party through every wall: it reaches monsters that are not in sight (bug_fix_79)
    if (kind === "toxic_cloud") return (m.x - px) ** 2 + (m.y - py) ** 2 <= TOXIC_RADIUS ** 2;
    if (kind === "fantastic_freeze") return Math.max(Math.abs(m.x - px), Math.abs(m.y - py)) <= FANTASTIC_FREEZE_RADIUS;
    if (kind === "holy_word" && !isUndead(m.defId)) return false;
    // Prismatic Light, Acid Spray and Dancing Sword hit what the party sees ahead (their beams do not pass a wall, so a monster behind one is spared), Meteor Shower and Elemental Storm
    // what it could see in every direction (`inView` says which it is; bug_fix_79)
    if (kind !== "dragon_breath" && inView && !inView(m)) return false;
    return Math.max(Math.abs(m.x - px), Math.abs(m.y - py)) <= MONSTER_ACTION_RADIUS;
  });
  for (const m of caught) {
    if (kind === "toxic_cloud") {
      (m.poison ??= []).push({ turns: TOXIC_TURNS, damage: magic.damage });
      events.push({ type: "monster_poisoned", uid: m.uid, defId: m.defId, stacks: m.poison.length });
      continue;
    }
    if (kind === "mass_distortion") {
      if (monsterById(m.defId).treasure_level >= 5 || !(rng.float() < MASS_DISTORTION_CHANCE)) continue;
      const damage = Math.max(1, Math.floor(m.hp / 2));
      m.hp -= damage;
      events.push({ type: "party_attack", attacker: null, kind: "magic", uid: m.uid, defId: m.defId, damage, element: "magic" });
      killIfDead(party, enc, m, rng, events);
      continue;
    }
    if (kind === "holy_word") {
      // whatever the undead resists: a share of the big ones, 150 points of the rest
      const max = monsterById(m.defId).health;
      const damage = max > HOLY_WORD_BIG ? Math.floor(max * HOLY_WORD_SHARE) : HOLY_WORD_DAMAGE;
      m.hp -= damage;
      events.push({ type: "party_attack", attacker: null, kind: "magic", uid: m.uid, defId: m.defId, damage, element: "magic" });
      killIfDead(party, enc, m, rng, events);
      continue;
    }
    const element =
      kind === "meteor_shower" ? "fire"
      : kind === "prismatic_light" ? PRISMATIC_ELEMENTS[rng.int(PRISMATIC_ELEMENTS.length)]!
      : kind === "dancing_sword" ? "physical"
      : kind === "acid_spray" ? "acid"
      : magic.type;
    const damage = spellDamageToMonster(monsterById(m.defId), magic.damage, element);
    m.hp -= damage;
    events.push({ type: "party_attack", attacker: null, kind: "magic", uid: m.uid, defId: m.defId, damage, element });
    killIfDead(party, enc, m, rng, events);
    if (kind === "acid_spray" && m.hp > 0) {
      // every hit takes a tenth of the armor the monster started with (`monsterArmor`)
      m.armorCuts = (m.armorCuts ?? 0) + 1;
      events.push({ type: "monster_armor", uid: m.uid, defId: m.defId, armor: monsterArmor(m) });
    }
  }
  finishSpell(party, view, enc, px, py, rng, events);
  return events;
}
/** Pain only hurts these groups of the monster sheet (beasts, humanoids and the humanoid monsters). */
export const PAIN_GROUPS: readonly string[] = ["beast", "humanoid", "monster_humanoid"];
export const isPainable = (defId: number): boolean => PAIN_GROUPS.includes(monsterGroup(defId));
/** Holy Word: undead with more health than this lose a share of it instead of a fixed amount. */
export const HOLY_WORD_BIG = 600;
export const HOLY_WORD_DAMAGE = 150;
export const HOLY_WORD_SHARE = 0.25;
/** Mass Distortion: the chance for each monster in view to lose half its health. */
export const MASS_DISTORTION_CHANCE = 0.2;
/** Finger of Death: the chance to kill, and the highest treasure level it works on. */
export const FINGER_CHANCE = 0.5;
export const FINGER_MAX_LEVEL = 2;
/** Turn Undead: what the undead monster in front of the party loses, whatever it resists (the user, 8. 11. 2026: weaker undead are destroyed by it). */
export const TURN_UNDEAD_DAMAGE = 100;

/**
 * Star Burst, Holy Word, Mass Distortion and Finger of Death (the spell sheet's own rules). Like the beams they need a clear line to the
 * target; `magic` carries the damage Star Burst rolled.
 */
export function specialSpell(party: Party, view: GridView, enc: Encounter, px: number, py: number, rng: Rng, kind: SpecialSpell, targetUid: string, magic: { damage: number; type: string }): CombatEvent[] {
  const target = enc.monsters.find((m) => m.uid === targetUid && m.hp > 0 && !isPhased(m));
  if (!target || !lineOfSight(view, enc, px, py, target.x, target.y)) return [{ type: "denied", reason: "no_target" }];
  const events: CombatEvent[] = [];
  const strike = (m: MonsterInstance, damage: number): void => {
    m.hp -= damage;
    events.push({ type: "party_attack", attacker: null, kind: "magic", uid: m.uid, defId: m.defId, damage });
    killIfDead(party, enc, m, rng, events);
  };
  // what the monster's resistance leaves of a roll (Pain, Fireball)
  const resisted = (m: MonsterInstance, type: string): void => strike(m, spellDamageToMonster(monsterById(m.defId), magic.damage, type));
  switch (kind) {
    case "pain":
      // everything of the three groups on the line through the target (bug_fix_79); the others on it are passed over
      for (const m of monstersOnLine(view, enc, px, py, target)) if (isPainable(m.defId)) resisted(m, "physical");
      break;
    case "fireball":
      // the target and every monster next to it, diagonals too; the party stands in none of their tiles, so it is never hit (bug_fix_79)
      for (const m of [target, ...enc.monsters.filter((o) => o !== target && o.hp > 0 && !isPhased(o) && Math.max(Math.abs(o.x - target.x), Math.abs(o.y - target.y)) <= 1)]) resisted(m, "fire");
      break;
    case "elemental_storm":
      // bug_fix_83: one monster, three hits, one of each element, each as hard as the spell rolled (200) after the monster's resistance
      for (const element of ELEMENTAL_STORM_ELEMENTS) {
        if (target.hp <= 0) break;
        const damage = spellDamageToMonster(monsterById(target.defId), magic.damage, element);
        target.hp -= damage;
        events.push({ type: "party_attack", attacker: null, kind: "magic", uid: target.uid, defId: target.defId, damage, element });
        killIfDead(party, enc, target, rng, events);
      }
      break;
    case "disintegrate":
      // physical damage after the monster's resistance (armor does not count against a spell, as with Dancing Sword), then ten points of armor off for good if it still stands
      resisted(target, "physical");
      if (target.hp > 0) {
        target.armorLost = (target.armorLost ?? 0) + DISINTEGRATE_ARMOR_LOSS;
        events.push({ type: "monster_armor", uid: target.uid, defId: target.defId, armor: monsterArmor(target), cause: "disintegrate" });
      }
      break;
    case "turn_undead":
      // one undead monster, no resistance and no armour: 100 points, or more when the cast rolled more (the Orb); the sheet's "destroys" is a monster with 100 hit points or fewer
      if (isUndead(target.defId)) strike(target, Math.max(TURN_UNDEAD_DAMAGE, magic.damage));
      break;
    case "finger_of_death": {
      const def = monsterById(target.defId);
      strike(target, def.treasure_level <= FINGER_MAX_LEVEL && rng.float() < FINGER_CHANCE ? target.hp : 0);
      break;
    }
  }
  finishSpell(party, view, enc, px, py, rng, events);
  return events;
}

// ---------------------------------------------------------------- spells that change monsters

/** Dimensional Phasing: radius (tiles) and turns. */
export const PHASE_RADIUS = 4;
export const PHASE_TURNS = 5;
export const IMMOBILIZE_TURNS = 3;
export const GRAVITY_RADIUS = 4;

/** Told to the player when Dimensional Phasing meets a robot (the spell's own text stays as it is). */
export const PHASE_ROBOT_TEXT = "It seems impossible to shift these metal creatures into another dimension.";

/** Robots cannot be shifted into another dimension. */
export const isPhaseProof = (m: MonsterInstance): boolean => monsterGroup(m.defId) === "robot";

/** The monsters Dimensional Phasing reaches: alive, within the radius and not already gone. Robots are among them (the spell passes over them, `isPhaseProof`). */
export function phaseReach(enc: Encounter, px: number, py: number): MonsterInstance[] {
  return enc.monsters.filter((m) => m.hp > 0 && !isPhased(m) && (m.x - px) ** 2 + (m.y - py) ** 2 <= PHASE_RADIUS ** 2);
}

/** Told to the player when every monster in reach has been shifted once already. */
export const PHASE_USED_TEXT = "These monsters have been shifted into another dimension once already: nothing happens.";

/** The monsters Dimensional Phasing would shift now: in the radius, alive, no robot and never shifted before. */
export function phaseTargets(enc: Encounter, px: number, py: number): MonsterInstance[] {
  return phaseReach(enc, px, py).filter((m) => !isPhaseProof(m) && !m.wasPhased);
}

/**
 * Dimensional Phasing: every monster within the radius leaves the fight for `PHASE_TURNS` monster turns, except the robots and the monsters
 * that were in the other dimension once before (each monster goes only once, `wasPhased`, like Immobilize). Returns who was caught.
 */
export function phaseMonsters(enc: Encounter, px: number, py: number): MonsterInstance[] {
  const caught = phaseTargets(enc, px, py);
  for (const m of caught) {
    m.phased = PHASE_TURNS;
    m.wasPhased = true;
  }
  return caught;
}

/** Immobilize: three monster turns without moving, once per monster. False when this monster has been held before. */
export function immobilize(m: MonsterInstance): boolean {
  if (m.wasImmobilized) return false;
  m.wasImmobilized = true;
  m.immobile = IMMOBILIZE_TURNS;
  return true;
}

/** Clumsy: false when the monster is clumsy already (the effect does not stack). */
export function makeClumsy(m: MonsterInstance): boolean {
  if (m.clumsy) return false;
  m.clumsy = true;
  return true;
}

/**
 * Gravity: monsters within the radius are pulled along the way they would walk to the party, as far as it is free, but at once, not
 * step by step ("if there is a way"). The ones nearest to the party get the places next to it first.
 */
export function pullMonsters(view: GridView, enc: Encounter, px: number, py: number): CombatEvent[] {
  const events: CombatEvent[] = [];
  const near = enc.monsters
    .filter((m) => m.hp > 0 && !isPhased(m) && !isAdjacent(m.x, m.y, px, py, view) && (m.x - px) ** 2 + (m.y - py) ** 2 <= GRAVITY_RADIUS ** 2)
    .map((m) => ({ m, path: wayToPlayer(view, monsterById(m.defId), m.x, m.y, px, py, GRAVITY_RADIUS + 1) }))
    .filter((s): s is { m: MonsterInstance; path: [number, number][] } => s.path !== null && s.path.length > 0)
    .sort((a, b) => a.path.length - b.path.length);
  const occupied = (x: number, y: number) => (x === px && y === py) || enc.monsters.some((o) => o.hp > 0 && o.x === x && o.y === y);
  for (const { m, path } of near) {
    // the farthest cell of its way that is free, going back from the end
    const spot = [...path].reverse().find(([x, y]) => !occupied(x, y));
    if (!spot) continue;
    events.push({ type: "monster_pull", uid: m.uid, from: [m.x, m.y], to: [spot[0], spot[1]] });
    m.x = spot[0];
    m.y = spot[1];
    m.pulled = true;
  }
  return events;
}

export interface MonsterReport {
  uid: string;
  defId: number;
  name: string;
  hp: number;
  maxHp: number;
  armor: number;
  attacks: number;
  /** What one hit of the monster rolls before armor and resistance, and the kind of damage it deals (55th playtest, point 7). */
  damageMin: number;
  damageMax: number;
  damageType: string;
  abilities: string;
  /** How much of each kind of damage the monster shrugs off (0 = all of it hurts, 1 = nothing does). */
  resistances: { physical: number; fire: number; ice: number; acid: number; magic: number };
}

/**
 * Identify Monster: what the party learns about the monsters within the action radius. Every kind of monster is listed once, the nearest of it first (the report
 * of a pack of ten goblins is one line, 6. 11. 2026); its hit points are the one the report was made of.
 */
export function identifyMonsters(enc: Encounter, px: number, py: number): MonsterReport[] {
  const seen = new Set<number>();
  return enc.monsters
    .filter((m) => m.hp > 0 && Math.max(Math.abs(m.x - px), Math.abs(m.y - py)) <= MONSTER_ACTION_RADIUS)
    .sort((a, b) => (a.x - px) ** 2 + (a.y - py) ** 2 - ((b.x - px) ** 2 + (b.y - py) ** 2))
    .filter((m) => !seen.has(m.defId) && seen.add(m.defId))
    .map((m) => {
      const def = monsterById(m.defId);
      const resistances = { physical: def.res_physical, fire: def.res_fire, ice: def.res_ice, acid: def.res_acid, magic: def.res_magic };
      return { uid: m.uid, defId: m.defId, name: def.name, hp: m.hp, maxHp: def.health, armor: monsterArmor(m), attacks: def.no_of_attacks, damageMin: Math.min(def.damage_min, def.damage_max), damageMax: Math.max(def.damage_min, def.damage_max), damageType: def.attack_type.toLowerCase(), abilities: def.special_abilties ?? "", resistances };
    });
}
