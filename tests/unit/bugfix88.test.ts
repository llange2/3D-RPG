import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { measureWorld, measureWorldSteps } from "../../src/actions/rewardMeasure";
import { CRYSTAL_HOLDER } from "../../src/data/quest-table";
import { FANTASTIC_MONSTER_MODELS } from "../../src/data/monster-models";
import { monsterIdsOf } from "../../src/data/tables";
import { crystalMarks } from "../../src/game/crystalPlay";
import { describeInteriorCell, interiorLegend } from "../../src/game/minimap";
import { buildMapContent } from "../../src/actions";
import { generateInterior } from "../../src/interiors";
import { BREATH_MOUTHS } from "../../src/render/breath";
import { MIXAMO_GRIP } from "../../src/render/equipment";
import { ACID_DRIPS, AURA_REACH, MONSTER_AURAS } from "../../src/render/monsterFx";
import { World } from "../../src/world/world";

/** bug_fix_88 (29. 11. 2026, release 1.3.2): crystals on the maps, quiet shops, the loading bar of a new world, particles on the monsters, sizes and turns of Fantastic Islands' monsters. */

describe("crystals of quest_8 on the maps", () => {
  it("marks the ones that stand and the ones that lie on the floor", () => {
    const marks = crystalMarks([{ x: 3, y: 4, seq: 1 }], [{ x: 7, y: 8, items: [{ type: CRYSTAL_HOLDER }] }, { x: 1, y: 1, items: [{ type: "sword" }] }], CRYSTAL_HOLDER);
    expect(marks.get("3,4")).toBe("Crystal");
    expect(marks.get("7,8")).toContain("Crystal");
    // a pile of something else is no crystal
    expect(marks.has("1,1")).toBe(false);
    expect(marks.size).toBe(2);
  });

  it("the map names a marked cell \"Crystal\" and the legend gets a row for the question mark", () => {
    const world = new World("bug88-map", "small");
    const poi = world.allPois().find((p) => p.kind === "dungeon")!;
    const map = generateInterior(world, poi);
    const content = buildMapContent(world, poi, map);
    const explored = { has: () => true, add: () => undefined } as never;
    const marks = new Map([["3,4", "Crystal"]]);
    expect(describeInteriorCell(map, content, explored, new Set(), 3, 4, [], new Set(), false, false, marks)).toBe("Crystal");
    expect(describeInteriorCell(map, content, explored, new Set(), 3, 4, [])).not.toBe("Crystal");
    expect(interiorLegend(map, content, false, new Set(), false, true).some((e) => /Crystal/.test(e.label))).toBe(true);
    expect(interiorLegend(map, content).some((e) => /Crystal/.test(e.label))).toBe(false);
  });
});

describe("the reward measure of a new world reports its progress", () => {
  it("yields rising shares between 0 and 1, and the one-piece measure gives the same result", () => {
    const world = new World("bug88-measure", "small", "default", "fantastic");
    const steps = measureWorldSteps(world);
    const shares: number[] = [];
    let result;
    for (let next = steps.next(); ; next = steps.next()) {
      if (next.done) {
        result = next.value;
        break;
      }
      shares.push(next.value);
    }
    // many steps (a screen that is drawn every 80 ms needs them), none going back, all inside the bar
    expect(shares.length).toBeGreaterThan(20);
    for (let i = 1; i < shares.length; i++) expect(shares[i]!).toBeGreaterThanOrEqual(shares[i - 1]!);
    expect(shares[0]).toBe(0);
    expect(shares[shares.length - 1]!).toBeLessThan(1);
    expect(result).toEqual(measureWorld(world));
  }, 60_000);
});

describe("particles on the monsters", () => {
  const fantastic = new Set(monsterIdsOf("fantastic"));
  const classic = new Set(monsterIdsOf("classic"));

  it("every monster of the table has a monster behind it", () => {
    for (const id of Object.keys(MONSTER_AURAS).map(Number)) expect(fantastic.has(id), `monster ${id}`).toBe(true);
  });

  it("the cold monsters of Fantastic Islands that breathe no cloud get cold clouds, the ones with a breath do not", () => {
    for (const id of [92, 101, 103, 104, 106, 109]) expect(MONSTER_AURAS[id]).toEqual(["cold"]);
    for (const id of Object.keys(BREATH_MOUTHS).map(Number)) expect(MONSTER_AURAS[id]).toBeUndefined();
  });

  it("the lava monsters get drops of lava, the poison monsters drops of acid", () => {
    for (const id of [94, 105, 111]) expect(MONSTER_AURAS[id]).toEqual(["lava"]);
    // (bug_fix_91: the Magma Crawler lets its drops fall from its jaw)
    expect(MONSTER_AURAS[100]).toEqual(["lavadrip"]);
    // (1.3.5, the user: the Venom Bloom drips no more)
    expect(MONSTER_AURAS[102]).toEqual(["bubbles"]);
  });

  it("bug_fix_89: no flames on the monsters, and the three slimy ones drip from where their slime ends", () => {
    const kinds = new Set(Object.values(MONSTER_AURAS).flat() as string[]);
    // (`flames` was the first kind: standing pictures of the particle sheet, which did not look good. The animated `flame` of the flipbook in Fantastic Islands is another one, `tests/unit/flameFx.test.ts`)
    expect(kinds.has("flames")).toBe(false);
    // (1.3.5, the user: the Thorn Creeper (95) drips no more, only the Bog Toad and the Swamp Basilisk do)
    for (const id of [99, 108]) {
      expect(MONSTER_AURAS[id]).toEqual(["drip", "bubbles"]);
      expect(ACID_DRIPS[id]!.length).toBeGreaterThan(0);
    }
    expect(MONSTER_AURAS[95]).toEqual(["bubbles"]);
  });

  it("both versions have particles on their monsters (Classic's ids are in the table too)", () => {
    expect([...Object.keys(MONSTER_AURAS).map(Number)].filter((id) => classic.has(id)).length).toBeGreaterThan(5);
    expect(AURA_REACH).toBeGreaterThan(10);
  });
});

describe("sizes and turns of Fantastic Islands' monsters", () => {
  const registry = JSON.parse(readFileSync(join(__dirname, "../../public/assets-packs/fantastic/models.monsters.original.json"), "utf-8")) as Record<string, { bounds: number[]; scale: number }>;
  /** The height of a monster in the world: the top of its bounds times its scale. */
  const height = (id: number): number => registry[String(id)]!.bounds[4]! * FANTASTIC_MONSTER_MODELS[id]!.scale;
  const WALL = 4.5; // the walls of a dungeon

  it("the register of the pack carries the scales of the table", () => {
    for (const [id, m] of Object.entries(FANTASTIC_MONSTER_MODELS)) expect(registry[id]!.scale, `monster ${id}`).toBe(m.scale);
  });

  it("the Treant King fits under the ceiling of a dungeon", () => {
    expect(height(115)).toBeLessThan(WALL);
  });

  it("four of the giants are 90 % of what they were, the Frost Imp is 10 % bigger", () => {
    // (1.3.5: the Void Horror 20 % smaller still)
    expect(FANTASTIC_MONSTER_MODELS[116]!.scale).toBeCloseTo(2.6 * 0.9 * 0.8, 5);
    // (bug_fix_91, a second time 10 % smaller: the Magma Titan 2.16 -> 1.944, the Elder Treant 2.34 -> 2.106)
    expect(FANTASTIC_MONSTER_MODELS[111]!.scale).toBeCloseTo(2.4 * 0.9 * 0.9, 5);
    expect(FANTASTIC_MONSTER_MODELS[113]!.scale).toBeCloseTo(2.6 * 0.9 * 0.9, 5);
    expect(FANTASTIC_MONSTER_MODELS[106]!.scale).toBeCloseTo(2.6 * 0.9, 5);
    // (bug_fix_91: the Frost Imp 15 % bigger again)
    expect(FANTASTIC_MONSTER_MODELS[92]!.scale).toBeCloseTo(0.8 * 1.1 * 1.15, 5);
  });

  it("the Frost Wyrm is turned by an explicit 0 (the pipeline keeps the file's own turn when there is none)", () => {
    expect(FANTASTIC_MONSTER_MODELS[114]!.rotateY).toBe(0);
  });

  it("the Scarecrow's scythe has its blade turned away from the body: half a turn about the shaft, which lies beside the model's axis", () => {
    const g = MIXAMO_GRIP["wpn_scythe"]!;
    // the old rotation (0.9477, 0.1903, -0.1716, 0.1903) times a half turn about the item's y axis is (0.1716, 0.1903, 0.9477, -0.1903)
    expect(g.rotation).toEqual([0.1716, 0.1903, 0.9477, -0.1903]);
    expect(g.scale).toBe(0.72);
  });
});
