import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { generateInterior } from "../../src/interiors";
import { CELL, type InteriorMap } from "../../src/interiors/types";
import { meshInterior } from "../../src/render/interiorMesher";
import { DOOR_FORWARD, DOOR_SCALE, LOG_INNER_X, OPENING_TOP, TOWN_BROKEN, WINDOW_FIT, townBlocks, townPieceKeys } from "../../src/render/townWall";
import { World } from "../../src/world/world";

const root = join(__dirname, "../..");
const json = <T>(...path: string[]): T => JSON.parse(readFileSync(join(root, ...path), "utf-8")) as T;
const packDir = join(root, "public", "assets-packs", "fantastic");

const fantastic = (seed: string): World => new World(seed, "small", "default", "fantastic");
const towns = (world: World): InteriorMap[] => world.allPois().filter((p) => p.kind === "town").map((p) => generateInterior(world, p));

/** 6. 12. 2026 (release 1.3.11): fixes of the half-timbered town wall after the first look at it in 3D (the new window, the broken block, doors at 80 %, flat blocks only far away). */
describe("release 1.3.11", () => {
  const statics = json<Record<string, { file: string; bounds: number[] }>>("public", "assets-packs", "fantastic", "models.static.original.json");

  it("brings the broken block as a piece of the pack that fits into the frame's opening", () => {
    const frame = statics["tw_frame"]!.bounds;
    const broken = statics["tw_broken"]!;
    expect(existsSync(join(packDir, broken.file))).toBe(true);
    expect(TOWN_BROKEN).toEqual(["tw_frame", "tw_broken"]);
    // inside the frame's opening: its right edge may reach behind the right log (the log hides it), but not past the frame
    expect(broken.bounds[3]!).toBeGreaterThan(LOG_INNER_X);
    expect(broken.bounds[3]!).toBeLessThan(frame[3]!);
    expect(broken.bounds[4]!).toBeLessThanOrEqual(OPENING_TOP + 1e-6);
  });

  it("scales the door to 80 % and the window to a fixed width, inside the opening", () => {
    expect(DOOR_SCALE).toBe(0.8);
    expect(DOOR_FORWARD).toBeGreaterThan(0);
    const frame = statics["tw_frame"]!.bounds;
    const opening = LOG_INNER_X - frame[0]!;
    const door = statics["tw_door"]!.bounds;
    expect((door[3]! - door[0]!) * DOOR_SCALE).toBeLessThan(opening);
    expect(WINDOW_FIT).toBeLessThan(opening);
  });

  it("gives every face with 3D pieces a range of its flat block in the mesh's indices", () => {
    const world = fantastic("birch-reach-493");
    const map = towns(world)[0]!;
    const geo = meshInterior(map, new Set(), { townWall: true, models: new Set(townPieceKeys(map)) });
    expect(geo.townFaces.length).toBeGreaterThan(0);
    for (const f of geo.townFaces) {
      expect(f.flatCount, `${f.x},${f.y},${f.dir}`).toBeGreaterThan(0);
      expect(f.flatStart + f.flatCount).toBeLessThanOrEqual(geo.indices.length);
    }
  });

  it("changes the blocks of a town when a wall of it gives way (the same map object, other cells)", () => {
    const map = towns(fantastic("birch-reach-493"))[0]!;
    const before = townBlocks(map);
    expect(townBlocks(map)).toBe(before);
    const at = map.cells.indexOf(CELL.SOLID);
    map.cells[at] = CELL.FLOOR;
    expect(townBlocks(map)).not.toBe(before);
  });
});
