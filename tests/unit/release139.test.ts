import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FANTASTIC_MONSTER_MODELS, FANTASTIC_REPLACEMENT_MODELS } from "../../src/data/monster-models";
import { sfxPackFactor } from "../../src/game/settings";

const root = join(__dirname, "../..");
const json = <T>(...path: string[]): T => JSON.parse(readFileSync(join(root, ...path), "utf-8")) as T;
const packDir = join(root, "public", "assets-packs", "fantastic");

interface Built {
  file: string;
  bounds: number[];
  sink?: number;
}

/** 6. 12. 2026 (release 1.3.9): the Wolf mascot (both versions), the Terminator back to Classic's robot, a half-timbered town wall that is set into the floor, quieter effects (Fantastic Islands). */
describe("release 1.3.9", () => {
  const monsters = json<Record<string, Built>>("public", "assets-packs", "fantastic", "models.monsters.original.json");
  const statics = json<Record<string, Built>>("public", "assets-packs", "fantastic", "models.static.original.json");
  const classicStatics = json<Record<string, Built>>("public", "assets", "models.static.original.json");
  const pack = json<{ files: string[] }>("public", "assets-packs", "fantastic", "pack.json");

  it("gives the Terminator (69) Classic's model in Fantastic Islands again", () => {
    expect(FANTASTIC_REPLACEMENT_MODELS[69]).toBeUndefined();
    expect(FANTASTIC_MONSTER_MODELS[69]).toBeUndefined();
    expect(monsters["69"]).toBeUndefined();
    expect(pack.files).not.toContain("models-original/monster_69.glb");
    expect(existsSync(join(packDir, "models-original", "monster_69.glb"))).toBe(false);
    expect(existsSync(join(root, "tools", "assets", "sources-packs", "fantastic", "models", "Eradication_Unit.glb"))).toBe(false);
    expect(existsSync(join(root, "public", "assets", "models-original", "monster_69.glb"))).toBe(true);
  });

  it("brings the half-timbered town wall to Fantastic Islands only, set into the floor", () => {
    const wall = statics["blk_city_wall"]!;
    expect(existsSync(join(root, "tools", "assets", "sources-packs", "fantastic", "models", "Fantastic_Island_Town_Wall.glb"))).toBe(true);
    expect(existsSync(join(packDir, wall.file))).toBe(true);
    // a block of 0.95 x 0.95 x 0.92 (Classic's piece is a slab of 0.95 x 0.95 x 0.05)
    expect(wall.bounds[5]! - wall.bounds[2]!).toBeGreaterThan(0.5);
    expect(classicStatics["blk_city_wall"]!.bounds[5]! - classicStatics["blk_city_wall"]!.bounds[2]!).toBeLessThan(0.1);
    expect(wall.sink).toBeGreaterThan(0);
    expect(wall.sink).toBeLessThan(0.2);
    expect(classicStatics["blk_city_wall"]!.sink).toBeUndefined();
  });

  it("makes the effects of Fantastic Islands half as loud, Classic's stay", () => {
    expect(sfxPackFactor("fantastic")).toBe(0.5);
    expect(sfxPackFactor("classic")).toBe(1);
  });

  it("keeps the Wolf mascot's size (the new file has the old file's bounds)", () => {
    const b = classicStatics["ci_11"]!.bounds;
    expect(b[3]! - b[0]!).toBeCloseTo(0.6, 1);
    expect(b[4]! - b[1]!).toBeCloseTo(1.49, 1);
    expect(b[5]! - b[2]!).toBeCloseTo(1.9, 1);
  });

  it("has installer version 1.3.9", () => {
    expect(json<{ version: string }>("installer", "package.json").version).toBe("1.3.9");
  });
});
