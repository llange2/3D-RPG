import { describe, expect, it } from "vitest";
import { Rng, seedFromString } from "../../src/core/rng";
import { generateItem } from "../../src/sim/items";

const rng = (s: string) => new Rng(seedFromString(s));
const WEAPONS = 22;

describe("loot kinds do not depend on the treasure level (both versions share generateItem)", () => {
  it("drops robe and padded armour in every material the level allows, not only on levels 1 and 2", () => {
    for (const level of [1, 2, 3, 5, 6]) {
      const r = rng(`armor-${level}`);
      const seen = new Map<string, Set<number>>();
      for (let i = 0; i < 40000; i++) {
        const item = generateItem(r, level);
        if (item.type !== "robe" && item.type !== "padded_armor") continue;
        if (!seen.has(item.type)) seen.set(item.type, new Set());
        seen.get(item.type)!.add(item.material);
      }
      const best = level + 3; // above 8 the old game keeps counting (a ninth material with obsidian values)
      for (const type of ["robe", "padded_armor"]) {
        const materials = seen.get(type) ?? new Set<number>();
        expect([...materials].sort((a, b) => a - b), `${type} at level ${level}`).toEqual(Array.from({ length: best }, (_, k) => k + 1));
      }
    }
  });

  it("still offers nothing above the old best kind and material", () => {
    // level 1: kinds 1..4 (robe .. scale armour), material 1..4
    const r = rng("cap");
    const kinds = new Set<string>();
    for (let i = 0; i < 20000; i++) {
      const item = generateItem(r, 1);
      expect(item.material).toBeLessThanOrEqual(4);
      if (["robe", "padded_armor", "leather_armor", "scale_armor", "ring_mail", "chain_mail", "splint_mail", "plate_armor"].includes(item.type)) kinds.add(item.type);
    }
    expect([...kinds].sort()).toEqual(["leather_armor", "padded_armor", "robe", "scale_armor"]);
  });

  it("weapons are drawn from all 22 kinds on every level (they never had a window)", () => {
    for (const level of [1, 6]) {
      const r = rng(`weapons-${level}`);
      const kinds = new Set<string>();
      for (let i = 0; i < 20000; i++) {
        const item = generateItem(r, level);
        if (item.bonus.dam_min !== undefined || item.bonus.ranged_dam_min !== undefined) kinds.add(item.type);
      }
      expect(kinds.size).toBe(WEAPONS);
    }
  });
});
