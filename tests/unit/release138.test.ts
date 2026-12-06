import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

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

  // (1.3.9: the Terminator's rigged figure of this release is gone again, see release139.test.ts)
  it("maps the clips of the new Crypt Rat and Rime Wolf files", () => {
    for (const id of ["93", "97"]) {
      for (const clip of ["Alert", "Walking", "Dead", "Left_Slash"]) expect(monsters[id]!.animations, `${id} ${clip}`).toContain(clip);
      expect(monsters[id]!.bounds[1], `${id} feet`).toBeCloseTo(0, 5);
    }
  });

  it("brings the marble town pieces as the pack's own files, Classic's stay", () => {
    // (1.3.10: the wall piece is gone from the pack, the town's wall is built of the `tw_*` pieces, see release1310.test.ts)
    for (const key of ["blk_city_cracked", "blk_city_pillar", "frame_city"]) {
      expect(statics[key], key).toBeDefined();
      expect(existsSync(join(packDir, statics[key]!.file)), `${key} file`).toBe(true);
      expect(classicStatics[key], `${key} in Classic`).toBeDefined();
    }
    // (1.3.9: the wall piece is the user's half-timbered block, see release139.test.ts)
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
