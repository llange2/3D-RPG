import { describe, expect, it } from "vitest";
import { buildMapContent } from "../../src/actions";
import { readFileSync } from "node:fs";
import { showcaseEquipment } from "../../src/data/equipment";
import { PERSONAS } from "../../src/data/personas";
import { TORCHLIGHT_ITEM } from "../../src/data/quest-table";
import { DECO_MODELS } from "../../src/data/wall-deco";
import { MONSTERS, monsterIdsOf } from "../../src/data/tables";
import { generateInterior, SHOWCASE_ID, CELL, showcaseLabelAt } from "../../src/interiors";
import { CRYSTAL_EXTRAS, MONSTERS_PER_ROOM, OVERWORLD_EXTRAS, SHOWCASE_EXTRAS, SPACESHIP_EXTRAS, TOWER_EXTRAS, generateShowcase, showcaseItems, showcaseMonsterOrder } from "../../src/interiors/showcase";
import { INTERIOR_MODELS } from "../../src/render/interiorView";
import { ITEM_LAMPS, MONSTER_LAMPS } from "../../src/render/lamps";
import { World } from "../../src/world/world";

const world = new World("showcase", "small");
const poi = world.poiById(SHOWCASE_ID)!;
const map = generateInterior(world, poi);
const content = buildMapContent(world, poi, map);
const showcase = map.showcase!;

const ascending = (a: number, b: number): number => a - b;
const floorAt = (x: number, y: number): boolean => map.cells[y * map.width + x] === CELL.FLOOR;

/**
 * The debug showcase (Esc > Debug > Teleport to Level, first entry): an entrance hall with portals to the objects, the monsters (ten at a time, each twice) and the people, none of
 * it with a function. THE RULE (CLAUDE.md): whatever is new in the game is there. These tests fail when something is not.
 */
describe("the debug showcase", () => {
  it("is a place the world knows, a dark dungeon", () => {
    expect(poi.id).toBe(SHOWCASE_ID);
    expect(map.theme.id).toBe("dungeon");
    expect(map.theme.open).toBe(false);
  });

  it("shows every monster of the table twice (standing and attacking) and every person, each on a floor cell of its own", () => {
    const ids = Object.keys(MONSTERS).map(Number).sort(ascending);
    expect(showcase.monsters.filter((m) => !m.attack).map((m) => m.defId).sort(ascending)).toEqual(ids);
    expect(showcase.monsters.filter((m) => m.attack).map((m) => m.defId).sort(ascending)).toEqual(ids);
    expect(showcase.personas.map((p) => p.persona).sort(ascending)).toEqual(Object.keys(PERSONAS).map(Number).sort(ascending));
    const things = [...showcase.monsters, ...showcase.personas, ...showcase.items, ...showcase.extras, ...showcase.portals, ...showcase.notes];
    const cells = things.map((c) => `${c.x},${c.y}`);
    expect(new Set(cells).size).toBe(cells.length);
    for (const c of things) expect(floorAt(c.x, c.y), `${c.x},${c.y}`).toBe(true);
    // (neither the way out nor the cell the party starts on holds anything)
    expect(cells).not.toContain(`${map.exit.x},${map.exit.y}`);
    expect(cells).not.toContain(`${map.spawn.x},${map.spawn.y}`);
  });

  it("shows every old item that has a model as an object, and no item that is a person or an effect", () => {
    const { ordinary, landmarks } = showcaseItems();
    expect(showcase.items.map((i) => i.item).sort(ascending)).toEqual([...ordinary, ...landmarks].sort(ascending));
    // every light of the game that belongs to an item is there to be seen (the wall torch is no item of the old table and hangs on no wall here any more: its light is no part of the showcase)
    for (const id of Object.keys(ITEM_LAMPS).map(Number)) expect(showcase.items.some((i) => i.item === id) || id === TORCHLIGHT_ITEM, `item ${id} glows but is not in the showcase`).toBe(true);
  });

  it("has nothing that does something: plain decoration, the portals and the way out", () => {
    expect(content.spawns).toEqual([]);
    for (const a of content.actions) expect(["decor", "stairs", "transfer"], a.uid).toContain(a.kind);
    expect(content.actions.filter((a) => a.kind === "decor")).toHaveLength(showcase.items.length);
    expect(content.actions.filter((a) => a.kind === "stairs")).toHaveLength(showcase.portals.length);
  });

  it("holds every model of the interior view that no item stands for", () => {
    // the models of the interior view (`INTERIOR_MODELS`) are chests, shrines (items), signs (items), the traps' parts and the town's fountain and statue: only the last
    // two have no item. A new `obj_*` model has to be a `SHOWCASE_EXTRAS` entry or to be named here as one that an item already shows.
    const shownByItems = new Set(["obj_chest", "obj_chest_iron", "obj_chest_noble", "obj_chest_sapphire", "obj_well_red", "obj_well_yellow", "obj_altar", "blk_floor", "obj_spear_trap", "obj_pit", "obj_guillotine", "ci_87", "obj_lantern"]);
    const signs = INTERIOR_MODELS.filter((m) => m.startsWith("obj_sign_"));
    expect(signs).toHaveLength(7);
    const rest = INTERIOR_MODELS.filter((m) => !shownByItems.has(m) && !m.startsWith("obj_sign_"));
    // the cottage and the pirate ship belong to the overworld: the showcase loads them itself (`OVERWORLD_EXTRAS`)
    expect([...rest, ...OVERWORLD_EXTRAS, ...SPACESHIP_EXTRAS, ...TOWER_EXTRAS, ...CRYSTAL_EXTRAS, ...Object.values(DECO_MODELS)].sort()).toEqual(SHOWCASE_EXTRAS.map((e) => e.model).sort());
    expect(showcase.extras.map((e) => e.model).sort()).toEqual([...SHOWCASE_EXTRAS.map((e) => e.model), ...showcaseEquipment("classic")].sort());
  });

  it("has a room for the equipment of the monsters (1.3.5): every weapon and shield of the registries stands there, the pack's weapons only in Fantastic Islands", () => {
    const keysOf = (file: string): string[] => Object.keys(JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>).filter((k) => k.startsWith("wpn_"));
    const classic = keysOf("public/assets/models.static.original.json");
    const pack = keysOf("public/assets-packs/fantastic/models.static.original.json");
    expect([...showcaseEquipment("classic")].sort()).toEqual([...classic].sort());
    // (the pack may replace a model of Classic, as it does for sword 1: one room entry for it)
    expect([...showcaseEquipment("fantastic")].sort()).toEqual([...new Set([...classic, ...pack])].sort());
    const fantastic = generateShowcase("fantastic").showcase!;
    for (const key of showcaseEquipment("fantastic")) expect(fantastic.extras.some((e) => e.model === key), key).toBe(true);
    // (the room is the first one, behind the leftmost portal)
    const first = showcase.portals.find((p) => p.y === 2 && p.x === 2)!;
    expect(showcaseLabelAt(showcase, first.x, 3)).toMatch(/equipment/i);
    for (const key of showcaseEquipment("classic")) {
      const e = showcase.extras.find((x) => x.model === key)!;
      expect(Math.abs(e.y - first.ty), key).toBeLessThan(10);
    }
  });

  it("has no lines of light and no torch", () => {
    expect(Object.keys(showcase).sort()).toEqual(["extras", "items", "monsters", "notes", "personas", "portals"]);
  });

  describe("the portals", () => {
    const monsterPortals = (): number => Math.ceil(showcaseMonsterOrder().length / MONSTERS_PER_ROOM) + 3;

    it("are a row in the hall (the first to the equipment, the second to the objects, the next to the monsters, the last to the people), each with a way back", () => {
      const inHall = showcase.portals.filter((p) => p.y === 2);
      expect(inHall).toHaveLength(monsterPortals());
      expect(showcase.portals).toHaveLength(inHall.length * 2);
      expect(inHall.map((p) => p.x)).toEqual(inHall.map((_, i) => 2 + 2 * i));
      for (const p of showcase.portals) {
        expect(floorAt(p.tx, p.ty), `${p.x},${p.y} lands on ${p.tx},${p.ty}`).toBe(true);
        // (the party lands next to a portal, never on one)
        expect(showcase.portals.some((q) => q.x === p.tx && q.y === p.ty)).toBe(false);
      }
      // every portal of the hall has a partner whose way leads back to the cell below the note
      for (const p of inHall) expect(showcase.portals.some((q) => q.tx === p.x && q.ty === 4 && q.x === p.tx && q.y === p.ty + 1), `way back of ${p.x}`).toBe(true);
    });

    it("have a note in front of them: the equipment first, then the objects, then the monsters that lie behind, in the order of their names", () => {
      const inHall = showcase.portals.filter((p) => p.y === 2);
      for (const p of inHall) expect(showcase.notes.some((n) => n.x === p.x && n.y === p.y + 1), `no note in front of ${p.x}`).toBe(true);
      expect(showcaseLabelAt(showcase, inHall[0]!.x, 3)).toMatch(/equipment/i);
      expect(showcaseLabelAt(showcase, inHall[1]!.x, 3)).toMatch(/Objects/);
      const order = showcaseMonsterOrder();
      const names = order.map((id) => MONSTERS[id]!.name);
      expect([...names].sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1))).toEqual(names);
      // portal 3 holds the first ten: they are in its note, and stand in the room that portal leads to, once in each row
      const first = order.slice(0, MONSTERS_PER_ROOM);
      const note = showcaseLabelAt(showcase, inHall[2]!.x, 3)!;
      for (const id of first) expect(note, MONSTERS[id]!.name).toContain(MONSTERS[id]!.name);
      const [target] = [inHall[2]!];
      const here = showcase.monsters.filter((m) => m.y > target.ty - 9 && m.y <= target.ty);
      expect(here.filter((m) => !m.attack).map((m) => m.defId)).toEqual(first);
      expect(here.filter((m) => m.attack).map((m) => m.defId)).toEqual(first);
      expect(showcaseLabelAt(showcase, inHall.at(-1)!.x, 3)).toMatch(/People/);
    });

    it("hold ten monsters per room in a version of Fantastic Islands too, with the names of that version sorted", () => {
      const all = generateShowcase("fantastic").showcase!;
      const ids = monsterIdsOf("fantastic");
      expect(all.monsters.filter((m) => !m.attack).map((m) => m.defId).sort(ascending)).toEqual([...ids].sort(ascending));
      expect(all.portals.filter((p) => p.y === 2)).toHaveLength(Math.ceil(ids.length / MONSTERS_PER_ROOM) + 3);
    });
  });

  it("names only monsters that exist in its list of glowing ones", () => {
    const names = new Set(Object.values(MONSTERS).map((m) => m.name));
    for (const name of Object.keys(MONSTER_LAMPS)) expect(names.has(name), name).toBe(true);
  });
});
