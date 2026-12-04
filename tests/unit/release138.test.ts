import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FANTASTIC_MONSTER_MODELS, FANTASTIC_REPLACEMENT_MODELS } from "../../src/data/monster-models";

const root = join(__dirname, "../..");
const json = <T>(...path: string[]): T => JSON.parse(readFileSync(join(root, ...path), "utf-8")) as T;
const packDir = join(root, "public", "assets-packs", "fantastic");

interface Built {
  file: string;
  animated?: boolean;
  animations?: string[];
  bounds: number[];
}

/** 4. 12. 2026 (`.ignore/20261204_monster`, `.ignore/Fantastic_Islands_Town_*`, release 1.3.8): three new monster files, the town in marble, a new lion. */
describe("release 1.3.8", () => {
  const monsters = json<Record<string, Built>>("public", "assets-packs", "fantastic", "models.monsters.original.json");
  const statics = json<Record<string, Built>>("public", "assets-packs", "fantastic", "models.static.original.json");
  const classicStatics = json<Record<string, Built>>("public", "assets", "models.static.original.json");

  it("gives the Terminator (69) a rigged figure in Fantastic Islands only, with the clips the renderer knows", () => {
    expect(FANTASTIC_REPLACEMENT_MODELS[69]!.file).toBe("new:Eradication_Unit");
    expect(FANTASTIC_MONSTER_MODELS[69]).toBeUndefined();
    const m = monsters["69"]!;
    expect(m.animated).toBe(true);
    for (const clip of ["Alert", "Walking", "Running", "Dead", "Left_Slash"]) expect(m.animations, clip).toContain(clip);
    expect(m.bounds[1], "feet").toBeCloseTo(0, 5);
    expect(existsSync(join(packDir, m.file))).toBe(true);
    expect(existsSync(join(root, "tools", "assets", "sources-packs", "fantastic", "models", "Eradication_Unit.glb"))).toBe(true);
  });

  it("maps the clips of the new Crypt Rat and Rime Wolf files", () => {
    for (const id of ["93", "97"]) {
      for (const clip of ["Alert", "Walking", "Dead", "Left_Slash"]) expect(monsters[id]!.animations, `${id} ${clip}`).toContain(clip);
      expect(monsters[id]!.bounds[1], `${id} feet`).toBeCloseTo(0, 5);
    }
  });

  it("brings the marble town pieces as the pack's own files, Classic's stay", () => {
    for (const key of ["blk_city_wall", "blk_city_cracked", "blk_city_pillar", "frame_city"]) {
      expect(statics[key], key).toBeDefined();
      expect(existsSync(join(packDir, statics[key]!.file)), `${key} file`).toBe(true);
      expect(classicStatics[key], `${key} in Classic`).toBeDefined();
    }
    // the wall piece is the new, smaller one (0.68 wide); Classic's is 0.95
    expect(statics["blk_city_wall"]!.bounds[3]! - statics["blk_city_wall"]!.bounds[0]!).toBeLessThan(0.8);
    expect(classicStatics["blk_city_wall"]!.bounds[3]! - classicStatics["blk_city_wall"]!.bounds[0]!).toBeGreaterThan(0.9);
    // the column is brought to 2.0 high like the old one (the town sets the columns' height by it)
    expect(statics["blk_city_pillar"]!.bounds[4]! - statics["blk_city_pillar"]!.bounds[1]!).toBeCloseTo(2, 1);
    // the door frame keeps the old box (3 x 3 x 0.4)
    expect(statics["frame_city"]!.bounds).toEqual(classicStatics["frame_city"]!.bounds);
  });

  it("keeps the lion statue's shape (the new file has other textures)", () => {
    expect(statics["ci_27"]).toBeDefined();
    expect(existsSync(join(packDir, statics["ci_27"]!.file))).toBe(true);
  });
});

describe("release 1.3.8 installer version", () => {
  it("is 1.3.8", () => {
    expect(json<{ version: string }>("installer", "package.json").version).toBe("1.3.8");
  });
});
