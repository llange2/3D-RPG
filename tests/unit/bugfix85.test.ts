import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Rng, seedFromString } from "../../src/core/rng";
import { MONSTERS, SPELLS } from "../../src/data/tables";
import { buildMapContent } from "../../src/actions";
import { DISINTEGRATE_ARMOR_LOSS, createEncounter, createMonster, monsterArmor, specialSpell, type Encounter, type GridView } from "../../src/sim/encounter";
import { generateInterior, planDungeon } from "../../src/interiors";
import { CELL } from "../../src/interiors/types";
import { createDefaultParty } from "../../src/sim/party";
import { castSpell } from "../../src/sim/spells";
import { cottageBearing, caravansIn } from "../../src/world/caravans";
import { DEFAULT_PACK, PACKS } from "../../src/assets/pack";
import { defaultSettings } from "../../src/game/settings";
import { World } from "../../src/world/world";
import type { Party } from "../../src/sim/types";

/** bug_fix_85 (28. 11. 2026): Disintegrate and Implosion, Super Shelter, the cottages, the pyramids' surroundings, the airlocks and the default version. */

const rng = (s: string) => new Rng(seedFromString(s));
const open: GridView = { walkable: () => true, water: () => false, opaque: () => false };

function party(): Party {
  const p = createDefaultParty();
  for (const c of p.characters) c.hp = c.health = 999999;
  const wizard = p.characters[3]!;
  wizard.spells = Array.from({ length: 78 }, (_, i) => i + 1);
  wizard.mana = wizard.sp = 5000;
  wizard.level = 10;
  return p;
}

describe("the spells of SPELLS.md", () => {
  it("Disintegrate does 200 physical damage and Implosion 800 magic damage", () => {
    expect(SPELLS[59]).toMatchObject({ dam_min: 200, dam_max: 200, dam_type: ["physical"] });
    expect(SPELLS[77]).toMatchObject({ dam_min: 800, dam_max: 800, dam_type: ["magic"] });
  });

  it("Disintegrate takes ten points of armor off for good with every hit, and never more than all of it", () => {
    const id = Object.values(MONSTERS).find((m) => m.armor >= 25 && m.res_physical === 0 && m.health > 3000)!.id;
    const result = castSpell(party(), 3, 59, rng("d"));
    expect(result).toMatchObject({ kind: "attack", special: "disintegrate", type: "physical", damage: 200 });
    const enc: Encounter = createEncounter();
    enc.monsters.push(createMonster("m0", id, 1, 0));
    const before = monsterArmor(enc.monsters[0]!);
    const events = specialSpell(party(), open, enc, 0, 0, rng("d"), "disintegrate", "m0", { damage: 200, type: "physical" });
    expect(events).toContainEqual({ type: "party_attack", attacker: null, kind: "magic", uid: "m0", defId: id, damage: 200 });
    expect(monsterArmor(enc.monsters[0]!)).toBe(before - DISINTEGRATE_ARMOR_LOSS);
    expect(events).toContainEqual({ type: "monster_armor", uid: "m0", defId: id, armor: before - DISINTEGRATE_ARMOR_LOSS, cause: "disintegrate" });
    for (let i = 0; i < 10; i++) {
      enc.monsters[0]!.hp = MONSTERS[id]!.health;
      specialSpell(party(), open, enc, 0, 0, rng("d"), "disintegrate", "m0", { damage: 200, type: "physical" });
    }
    expect(monsterArmor(enc.monsters[0]!)).toBe(0);
  });

  it("Super Shelter is refused while monsters stand next to the party", () => {
    const p = party();
    expect(castSpell(p, 3, 52, rng("s"), { battle: true })).toEqual({ kind: "fizzle", reason: "shelter_in_battle" });
    expect(castSpell(p, 3, 52, rng("s"), { battle: false }).kind).not.toBe("fizzle");
  });
});

describe("the open country (moss-mere-318, small)", () => {
  const world = new World("moss-mere-318", "small", "default");
  const wagons = caravansIn(world, 0, 0, world.width - 1, world.height - 1, true);

  it("no two wagons or cottages stand on one tile", () => {
    const seen = new Set<string>();
    for (const w of wagons) {
      const key = `${w.x}/${w.y}`;
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
    }
  });

  it("every locked place has a wagon, the world clears the ground for it where there is none (bug_fix_86)", () => {
    const tight = new World("moss-mere-318", "small", "default");
    for (const id of ["p:3:0:170", "p:3:0:575"]) {
      const place = tight.poiById(id)!;
      const wagon = caravansIn(tight, 0, 0, tight.width - 1, tight.height - 1, true).find((w) => w.id === `hint:${id}`);
      expect(wagon, id).toBeDefined();
      expect(tight.tile(wagon!.x, wagon!.y), id).toMatchObject({ ground: 0, deco: 0 });
      expect(place.kind).toBe("dungeon");
    }
  });

  it("nothing stands within two tiles of a pyramid", () => {
    expect(wagons.length).toBeGreaterThan(0);
    for (const w of wagons) expect(world.nearPyramid(w.x, w.y), `${w.id} at ${w.x}/${w.y}`).toBe(false);
  });

  it("a cottage turns its door straight to the road, a quarter turn at a time", () => {
    for (const w of wagons.filter((c) => c.cottage)) expect([0, 90, 180, 270]).toContain(cottageBearing(world, w));
  });
});

describe("the spaceship", () => {
  it("every airlock stands in a straight corridor: two cells of it on both sides, wall beside each", () => {
    for (const seed of ["moss-mere-318", "ship-a", "pearl-shore-794", "iron-vale-164", "a1", "b2", "c3"]) {
      const world = new World(seed, "default");
      const poi = world.allPois().find((p) => planDungeon(world, p)?.klass === "C");
      if (!poi) continue;
      const map = generateInterior(world, poi);
      const content = buildMapContent(world, poi, map);
      const floor = (x: number, y: number) => map.cells[y * map.width + x] === CELL.FLOOR;
      for (const door of content.actions.filter((a) => a.kind === "door" && a.params.airlock === true)) {
        const alongX = door.params.axis === "x";
        for (let d = -2; d <= 2; d++) {
          const x = alongX ? door.x + d : door.x;
          const y = alongX ? door.y : door.y + d;
          expect(floor(x, y), `${seed} lock ${door.x}/${door.y} cell ${d}`).toBe(true);
          if (Math.abs(d) <= 1) for (const s of [-1, 1]) expect(floor(alongX ? x : x + s, alongX ? y + s : y), `${seed} lock ${door.x}/${door.y} side ${d}/${s}`).toBe(false);
        }
      }
    }
  });
});

describe("the default version", () => {
  it("is Fantastic Islands for a new installation; the engine itself still starts as Classic until a version is chosen", () => {
    expect(defaultSettings().pack).toBe("fantastic");
    expect(PACKS.fantastic.name).toBe("Fantastic Islands");
    expect(DEFAULT_PACK).toBe("classic");
  });

  it("the monster workbook of this release is MONSTER_1.3", () => {
    const root = join(__dirname, "..", "..");
    expect(readFileSync(join(root, "tools", "export", "export_monster_sheet.py"), "utf-8")).toContain("MONSTER_1.3.xlsx");
    const sheet = JSON.parse(readFileSync(join(root, "src", "data", "monster-sheet.json"), "utf-8")) as Record<string, { health?: number; armor?: number }>;
    expect(sheet["88"]).toMatchObject({ health: 900, armor: 30 });
    expect(sheet["35"]).toMatchObject({ health: 500 });
    expect(sheet["75"]).toMatchObject({ health: 1500 });
  });
});
