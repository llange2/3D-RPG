import { showcaseEquipment } from "../data/equipment";
import { INTERIOR_THEMES } from "../data/interior-themes";
import { COTTAGE_HEIGHT_FACTOR, COTTAGE_SCALE, tunedItemModels } from "../data/item-tuning";
import { personaItems, personaName } from "../data/personas";
import { TEMPORAL_SCALE } from "../data/quest-table";
import { DECO_MODELS, DECO_SCALE } from "../data/wall-deco";
import { CRYSTAL_SCALE, FLOOR_HOLDER_SCALE } from "../render/crystalLook";
import { MAP_ITEMS, MONSTERS, monsterIdsOf } from "../data/tables";
import type { Ruleset } from "../core/ruleset";
import { Builder } from "./builder";
import type { InteriorMap, ShowcaseLayout } from "./types";

/**
 * The debug showcase (Esc > Debug > Teleport to Level, the first entry): an entrance hall with portals (1.3.2; before, one hall held everything and lines of light and a torch lit it).
 * Portal 1, the leftmost, leads to the equipment the monsters hold (1.3.5: weapons and shields), portal 2 to the objects, the next ones to the monsters ten at a time in the order of their names
 * (each of them once: standing, and attacking while the party stands in front of it, 1.4.0), the last to the people. The cell in front of every portal names what lies behind it (the line at the bottom left). Everything stands on a cell of its own, none of it with a function.
 *
 * THE RULE: everything that is new in the game is shown here. A new monster is a row of the monster table and a new person a row of `PERSONAS`; a new old
 * item is a row of `item-models.json` with a model; they come in by themselves (`tests/unit/showcase.test.ts` checks it). A model that no item stands for
 * (an `obj_*` model of the interior view) has to be added to `SHOWCASE_EXTRAS` by hand. A light that belongs to an object or a monster (`render/lamps.ts`) shows with it.
 */

export const SHOWCASE_ID = "showcase";
export const SHOWCASE_NAME = "Showcase: all monsters and objects";

/**
 * Models that no old item stands for: the fountain of a town and its statue (the interior view's), the cottage that takes the place of a third of the caravans and the pirate ship
 * (the overworld's, the user's own models; they are loaded for the showcase only: `OVERWORLD_EXTRAS`).
 */
/** The small decoration of the open country (22. 11. 2026, the user's models): the blades of grass, the blue mushroom, the red and the yellow flower. */
export const DECORATION_EXTRAS = ["obj_grass_blades", "obj_mushroom_blue", "obj_flower_red", "obj_flower_yellow"] as const;
export const OVERWORLD_EXTRAS = ["obj_cottage", "obj_pirate_ship", "poi_castle_ruin", ...DECORATION_EXTRAS] as const;
/** The user's spaceship models of quest_7 (loaded for the showcase until the spaceship's own loading names them): the crate, the broken power crystal and the console. */
export const SPACESHIP_EXTRAS = ["obj_futuristic_box", "obj_power_crystal_broken", "obj_spaceship_console", "obj_temporal_field_generator"] as const;
/** The user's models of the tower (quest document 1.7): the spiral staircase inside, and the building the tower is on the overworld (the Fort door the stairs down use is item 100, shown as an item). */
export const TOWER_EXTRAS = ["obj_wooden_stairs", "poi_tower"] as const;
/** The user's models of quest_8, the crystal paths (quest document 1.10): the crystal, the holder it stands in on the floor and the wall holder (a source or a target). */
export const CRYSTAL_EXTRAS = ["obj_crystal", "obj_crystal_holder", "obj_wall_crystal_holder"] as const;
/** `lift`: how far a model's lowest point stands above the floor (none of these needs it: the prop renderer rests the lowest point on the floor). */
export const SHOWCASE_EXTRAS: readonly { model: string; scale: number; height?: number; lift?: number }[] = [
  { model: "obj_fountain", scale: 1.3 },
  { model: "obj_statue", scale: 1.15 },
  { model: "obj_cottage", scale: COTTAGE_SCALE, height: COTTAGE_HEIGHT_FACTOR },
  { model: "obj_pirate_ship", scale: 2.4 },
  // the ruin of a castle that lost the race for the orbs (bug_fix_64, point 4), as large as the castle's own entry
  { model: "poi_castle_ruin", scale: 1.5 },
  // the small decoration of the open country, at the scales `propSpec` draws it in
  { model: "obj_grass_blades", scale: 1.3 },
  { model: "obj_mushroom_blue", scale: 0.75 },
  { model: "obj_flower_red", scale: 1.05 },
  { model: "obj_flower_yellow", scale: 1.05 },
  // the spaceship of quest_7 (quest document 1.5): the crate of the storage bay, the broken power crystal (the intact one is item 67) and the console of the bridge
  { model: "obj_futuristic_box", scale: 1.6 },
  { model: "obj_power_crystal_broken", scale: 2.03, height: 1.03 },
  { model: "obj_spaceship_console", scale: 3 },
  // the temporal field generator of the bridge's generator room (quest document 1.9)
  { model: "obj_temporal_field_generator", scale: TEMPORAL_SCALE },
  // the tower (quest document 1.7): the staircase as it stands in the tower, and the building small enough for a cell
  { model: "obj_wooden_stairs", scale: 1.6 },
  { model: "poi_tower", scale: 1.5 },
  // the crystal paths of quest_8 (quest document 1.10), at the scale the places show them in (`render/crystalLook.ts`)
  { model: "obj_crystal", scale: CRYSTAL_SCALE },
  { model: "obj_crystal_holder", scale: FLOOR_HOLDER_SCALE },
  { model: "obj_wall_crystal_holder", scale: CRYSTAL_SCALE },
  // the wall reliefs of the dungeons (45th playtest, point 4): they stand upright on their cell here, nothing hangs
  ...Object.values(DECO_MODELS).map((model) => ({ model, scale: DECO_SCALE })),
];

/**
 * Models that only Fantastic Islands has and no item stands for (1.3.15): the statue heads B to D (item 29 shows A; they are drawn with the table's scale of item 29, 1.3, folded into the file). The lids of the chests are
 * part of the chests (the chest items show them shut).
 */
export const PACK_SHOWCASE_EXTRAS: readonly { model: string; scale: number; height?: number }[] = ["b", "c", "d"].map((v) => ({ model: `obj_statue_head_${v}`, scale: 1.3 }));

/** How big a weapon or shield of the equipment room stands (the models are about 1.9 high: 0.8 makes a sword the height of a man's chest). */
export const EQUIPMENT_SCALE = 0.8;

/** Places, huge buildings and the like get a wide slot of their own (the pyramid is the largest). */
const LANDMARKS: ReadonlySet<number> = new Set([41, 42, 43, 44, 45, 47, 100, 101, 102]);
/** Items that are no object of the world: the people (they stand in the persons' row), the test model and the shots of the old game's effects. */
const NOT_OBJECTS = (id: number, persona: boolean): boolean => persona || id === 129 || id >= 9000;

const COLUMNS = 12;
/** Cells between two things in a row (a cell is 3 units: the light of one reaches the next), and between two rows. */
const PITCH = 2;
const WIDE = 6;

/** The old items shown as objects: every item that has a model, except people and effects. */
export function showcaseItems(): { ordinary: number[]; landmarks: number[] } {
  const ids = Object.entries(tunedItemModels<{ scale3: [number, number, number]; source: string | null; persona: boolean }>())
    .filter(([id, m]) => m.source && !NOT_OBJECTS(Number(id), m.persona))
    .map(([id]) => Number(id))
    .sort((a, b) => a - b);
  return { ordinary: ids.filter((i) => !LANDMARKS.has(i)), landmarks: ids.filter((i) => LANDMARKS.has(i)) };
}

/** A grid of slots, `columns` to a row, `pitch` cells apart, from row `y`. Returns the cells and the row where the next section may start. */
function slots(count: number, y: number, pitch: number, columns: number, x0: number): { cells: { x: number; y: number }[]; next: number } {
  const cells: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) cells.push({ x: x0 + pitch * (i % columns), y: y + pitch * Math.floor(i / columns) });
  return { cells, next: y + pitch * Math.ceil(count / columns) + pitch };
}

/**
 * What stands on a cell of the showcase, as a line with the kind, the number and the name ("Monster 12: Goblin (attacking)"), or null for an empty cell. The game says it when the party
 * steps on the cell or bumps into the object, so that nothing has to be looked up in the tables to name what one sees. The cell in front of a portal says what lies behind it.
 */
export function showcaseLabelAt(layout: ShowcaseLayout, x: number, y: number): string | null {
  const here = (c: { x: number; y: number }): boolean => c.x === x && c.y === y;
  const note = layout.notes.find(here);
  if (note) return note.text;
  const monster = layout.monsters.find(here);
  if (monster) return `Monster ${monster.defId}: ${MONSTERS[monster.defId]?.name ?? "?"}`;
  const facing = layout.monsters.find((m) => m.x === x && m.y + 1 === y);
  if (facing) return `Monster ${facing.defId}: ${MONSTERS[facing.defId]?.name ?? "?"} (attacks while the party stands here)`;
  const persona = layout.personas.find(here);
  if (persona) return `Person ${persona.persona}: ${personaName(persona.persona)}`;
  const item = layout.items.find(here);
  if (item) return `Object ${item.item}: ${MAP_ITEMS[item.item]?.name ?? "?"}`;
  const extra = layout.extras.find(here);
  if (extra) return `Model: ${extra.model}`;
  return null;
}

/** How many monsters a room holds (one row; a monster stands in its Alert clip and attacks while the party stands on the cell in front of it). */
export const MONSTERS_PER_ROOM = 10;

/** The monsters of a version in the order of the rooms: by the name the version shows (`MONSTERS[id].name`), ties by number. */
export function showcaseMonsterOrder(ruleset: Ruleset = "classic"): number[] {
  const key = (id: number): string => MONSTERS[id]!.name.toLowerCase();
  return [...monsterIdsOf(ruleset)].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : a - b));
}

/**
 * The showcase map: an entrance hall with a row of portals along its north wall (the first to the objects, then one to every ten monsters in the order of their names, the last to
 * the people), the cell in front of each portal naming what lies behind it, and the rooms south of the hall, each with a portal back. The party starts in the hall and looks north.
 */
export function generateShowcase(ruleset: Ruleset = "classic"): InteriorMap {
  const items = showcaseItems();
  const personas = personaItems(ruleset);
  // every monster of the version: Fantastic Islands shows the ones it adds too
  const order = showcaseMonsterOrder(ruleset);
  const groups: number[][] = [];
  for (let i = 0; i < order.length; i += MONSTERS_PER_ROOM) groups.push(order.slice(i, i + MONSTERS_PER_ROOM));
  // portal 0: the monsters' equipment, then the objects, the monsters, the last one: the people
  const portalCount = groups.length + 3;
  const roomWidth = PITCH * COLUMNS + 3;
  const width = Math.max(roomWidth, PITCH * portalCount + 3);

  const layout: ShowcaseLayout = { monsters: [], personas: [], items: [], extras: [], portals: [], notes: [] };
  const rooms: { x: number; y: number; w: number; h: number }[] = [];

  // the hall: portals on y = 2 from x = 2 on, the note in front of each on y = 3, the way back lands on y = 4
  const hall = { x: 1, y: 1, w: width - 2, h: 8 };
  rooms.push(hall);
  const mid = width >> 1;
  const exit = { x: mid, y: hall.y + hall.h - 1 };
  const spawn = { x: mid, y: exit.y - 1, facing: "N" as const };
  const portalAt = (i: number): number => 2 + PITCH * i;

  /** Opens a room below the last one (a wall row between them): `build` gets its top row and returns the row of the free cell the party arrives on (the portal back stands south of it). */
  let top = hall.y + hall.h + 1;
  const room = (index: number, w: number, text: string, build: (top: number) => number): void => {
    const arrival = build(top);
    const x = (1 + w) >> 1;
    const h = arrival + 2 - top;
    rooms.push({ x: 1, y: top, w, h });
    // the portal in the hall takes the party to the arrival cell of the room, the one in the room back to the cell below the note
    layout.portals.push({ x: portalAt(index), y: 2, tx: x, ty: arrival, facing: "N", bearing: 180 });
    layout.portals.push({ x, y: arrival + 1, tx: portalAt(index), ty: 4, facing: "N", bearing: 0 });
    layout.notes.push({ x: portalAt(index), y: 3, text });
    top += h + 1;
  };

  room(0, roomWidth - 2, "Portal 1: Monster equipment", (y0) => {
    // every weapon and shield a monster of the version holds, upright on a cell of its own (1.3.5)
    const gear = slots(showcaseEquipment(ruleset).length, y0 + 1, PITCH, COLUMNS, 2);
    layout.extras.push(...showcaseEquipment(ruleset).map((model, i) => ({ model, scale: EQUIPMENT_SCALE, ...gear.cells[i]! })));
    return gear.next;
  });
  room(1, roomWidth - 2, "Portal 2: Objects", (y0) => {
    const big = slots(items.landmarks.length, y0 + 1, WIDE, Math.floor(COLUMNS / (WIDE / PITCH)), 3);
    const extras = [...SHOWCASE_EXTRAS, ...(ruleset === "fantastic" ? PACK_SHOWCASE_EXTRAS : [])];
    const small = slots(items.ordinary.length + extras.length, big.next, PITCH, COLUMNS, 2);
    layout.items.push(...items.landmarks.map((item, i) => ({ item, ...big.cells[i]! })), ...items.ordinary.map((item, i) => ({ item, ...small.cells[i]! })));
    layout.extras.push(...extras.map((e, i) => ({ ...e, ...small.cells[items.ordinary.length + i]! })));
    return small.next;
  });
  groups.forEach((ids, g) => {
    const names = ids.map((id) => MONSTERS[id]!.name).join(", ");
    room(g + 2, PITCH * MONSTERS_PER_ROOM + 1, `Portal ${g + 3}: Monsters ${g + 1} of ${groups.length}: ${names}`, (y0) => {
      // the monsters of the room stand in one row (the Alert clip, 1.4.0: one view each, for the sake of the frame rate); the party walks along the row of cells in front of them, and the monster in front of which
      // it stands attacks as it does in the game, with all its effects
      ids.forEach((defId, i) => layout.monsters.push({ defId, x: 2 + PITCH * i, y: y0 + 1 }));
      return y0 + 4;
    });
  });
  room(groups.length + 2, roomWidth - 2, `Portal ${groups.length + 3}: People`, (y0) => {
    const people = slots(personas.length, y0 + 1, PITCH, COLUMNS, 2);
    layout.personas.push(...personas.map((persona, i) => ({ persona, ...people.cells[i]! })));
    return people.next;
  });

  const height = top + 1;
  const b = new Builder(width, height);
  for (const r of rooms) b.carveRoom([r]);
  const map = b.finish("dungeon", { key: `${SHOWCASE_ID}:0`, tier: 1, theme: INTERIOR_THEMES.dungeon! }, exit, spawn);
  return { ...map, showcase: layout };
}
