import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { generateInterior } from "../../src/interiors";
import type { InteriorMap } from "../../src/interiors/types";
import { castleGateModelKeys } from "../../src/render/interiorView";
import { DOOR_DEPTH, DOOR_FOOT, DOOR_LEAF, INFILL_DEPTH, OPENING_CENTER_X, TOWN_PIECES, flatKindOf, townBlocks, townPieceKeys } from "../../src/render/townWall";
import { World } from "../../src/world/world";
import { FIT } from "../../tools/assets/cut-town-walls";

const root = join(__dirname, "../..");
const json = <T>(...path: string[]): T => JSON.parse(readFileSync(join(root, ...path), "utf-8")) as T;
const packDir = join(root, "public", "assets-packs", "fantastic");
const sources = join(root, "tools", "assets", "sources-packs", "fantastic", "models");

const fantastic = (seed: string): World => new World(seed, "small", "default", "fantastic");
const towns = (world: World): InteriorMap[] => world.allPois().filter((p) => p.kind === "town").map((p) => generateInterior(world, p));

/** 7. 12. 2026 (release 1.3.14): the town's floor and the door frame of the user's, doors from the lower beam up, walls 30 % deeper, 3D indoors, haze at the horizon (Fantastic Islands only). */
describe("release 1.3.14", () => {
  const statics = json<Record<string, { file: string; bounds: number[] }>>("public", "assets-packs", "fantastic", "models.static.original.json");

  it("brings the town's floor and the door frame as the pack's own files, and leaves the floor of Classic alone", () => {
    for (const key of ["blk_city_floor", "tw_doorframe"]) {
      expect(statics[key], key).toBeDefined();
      expect(existsSync(join(packDir, statics[key]!.file)), `${key} file`).toBe(true);
    }
    expect(existsSync(join(sources, "Town_Floor.glb"))).toBe(true);
    expect(existsSync(join(sources, "Town_Wall_Doorframe.glb"))).toBe(true);
    // the pack lists the floor as a file of its own, and it is not the file of Classic (which keeps its tiles: `public/assets` is not touched)
    const pack = json<{ files: string[] }>("public", "assets-packs", "fantastic", "pack.json");
    expect(pack.files).toContain("models-original/blk_city_floor.glb");
    expect(pack.files).toContain("models-original/tw_doorframe.glb");
    const classicFloor = join(root, "public", "assets", "models-original", "blk_city_floor.glb");
    expect(existsSync(classicFloor)).toBe(true);
    expect(readFileSync(classicFloor).equals(readFileSync(join(packDir, "models-original", "blk_city_floor.glb")))).toBe(false);
  });

  it("builds the doors of the shops and the way out of the door frame with the leaf in it, no castle gate in a town", () => {
    for (const kind of ["door", "gate"] as const) expect(TOWN_PIECES[kind]).toEqual(["tw_frame", "tw_doorframe", "tw_door"]);
    expect(flatKindOf("gate")).toBe("door");
    for (const seed of ["birch-reach-493", "iron-vale-164"]) {
      for (const map of towns(fantastic(seed))) {
        expect(townPieceKeys(map), map.key).toContain("tw_doorframe");
        // the gate of the castle is for castles and towers only
        expect(castleGateModelKeys(map), map.key).toEqual([]);
        expect([...townBlocks(map).values()], map.key).toContain("gate");
      }
    }
  });

  it("opens the door frame in the middle of the block's opening and stands the leaf on the lower beam", () => {
    const frame = statics["tw_frame"]!.bounds;
    const df = statics["tw_doorframe"]!.bounds;
    // the plaster fits the opening like the other infills
    expect(df[0]!).toBeGreaterThanOrEqual(frame[0]! - 0.012);
    expect(df[3]!).toBeLessThanOrEqual(frame[3]! + 1e-3);
    expect(df[1]!).toBeCloseTo(FIT.y0, 2);
    expect(df[4]!).toBeCloseTo(FIT.y1, 2);
    // the leaf stands on the upper edge of the lower beam (a hair under it), inside the opening, and reaches a little over the lintel's lower edge (the plaster hides the rest)
    expect(DOOR_FOOT).toBeGreaterThanOrEqual(FIT.y0);
    expect(DOOR_FOOT).toBeLessThan(-0.37);
    expect(DOOR_FOOT + DOOR_LEAF.height).toBeLessThan(FIT.y1);
    expect(DOOR_FOOT + DOOR_LEAF.height).toBeGreaterThan(0.2);
    expect(DOOR_DEPTH).toBeLessThan(1);
    expect(OPENING_CENTER_X).toBeCloseTo(-0.0559, 3);
  });

  it("makes the infills 30 % deeper", () => {
    expect(INFILL_DEPTH).toBe(1.3);
  });
});
