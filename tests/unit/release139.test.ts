import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FANTASTIC_MONSTER_MODELS, FANTASTIC_REPLACEMENT_MODELS } from "../../src/data/monster-models";
import { sfxPackFactor } from "../../src/game/settings";
import { generateInterior } from "../../src/interiors";
import { FACING_DELTA } from "../../src/interiors/types";
import { meshInterior } from "../../src/render/interiorMesher";
import { World } from "../../src/world/world";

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

  it("stands the town wall as a block on its cell (a register entry with `block`), Classic's wall stays a thin piece", () => {
    expect((statics["blk_city_wall"] as Built & { block?: boolean }).block).toBe(true);
    expect((classicStatics["blk_city_wall"] as Built & { block?: boolean }).block).toBeUndefined();
  });

  it("meshes a town with blocks instead of thin pieces, and leaves the cells behind doors flat", () => {
    const world = new World("birch-reach-493", "default" as never, "default" as never);
    const poi = world.allPois().find((p) => p.name === "Starthaven")!;
    const map = generateInterior(world, poi);
    const models = new Set(["blk_city_wall"]);
    const thin = meshInterior(map, new Set(), { models });
    expect(thin.blocks).toEqual([]);
    expect(thin.panels.length).toBeGreaterThan(0);
    const thick = meshInterior(map, new Set(), { models, blockModels: models });
    expect(thick.blocks.length).toBeGreaterThan(0);
    // no thin piece stands in front of a face of a cell that a block fills
    const filled = new Set(thick.blocks.map((b) => `${b.x},${b.y}`));
    for (const p of thick.panels) expect(filled.has(`${p.x + FACING_DELTA[p.dir].dx},${p.y + FACING_DELTA[p.dir].dy}`), `${p.x},${p.y},${p.dir}`).toBe(false);
    // the wall cell behind the gate keeps its flat face and the door texture
    const dx = map.exit.x - map.spawn.x;
    const dy = map.exit.y - map.spawn.y;
    expect(filled.has(`${map.exit.x + dx},${map.exit.y + dy}`)).toBe(false);
    // blocks replace the flat faces of their cells: fewer vertices than the thin version
    expect(thick.positions.length).toBeLessThan(thin.positions.length);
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
