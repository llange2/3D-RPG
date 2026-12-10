import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DUMMY_DOOR_LINES, loreLine } from "../../src/data/lore";
import { generateInterior } from "../../src/interiors";
import { CELL, FACING_DELTA, type Facing, type InteriorMap } from "../../src/interiors/types";
import { meshInterior } from "../../src/render/interiorMesher";
import { faceKey, flatKindOf, TOWN_PIECES, townBlocks, townPieceKeys, type TownBlock } from "../../src/render/townWall";
import { World } from "../../src/world/world";

const root = join(__dirname, "../..");
const json = <T>(...path: string[]): T => JSON.parse(readFileSync(join(root, ...path), "utf-8")) as T;
const packDir = join(root, "public", "assets-packs", "fantastic");
const OPPOSITE: Record<Facing, Facing> = { N: "S", S: "N", E: "W", W: "E" };

const fantastic = (seed: string): World => new World(seed, "small", "default", "fantastic");
const towns = (world: World): InteriorMap[] => world.allPois().filter((p) => p.kind === "town").map((p) => generateInterior(world, p));

/** 6. 12. 2026 (release 1.3.10, `.ignore/Town_Walls`): the half-timbered town wall of Fantastic Islands is built of a frame, infills and single elements; doors that lead nowhere. */
describe("release 1.3.10", () => {
  const statics = json<Record<string, { file: string; bounds: number[] }>>("public", "assets-packs", "fantastic", "models.static.original.json");
  const pack = json<{ files: string[] }>("public", "assets-packs", "fantastic", "pack.json");

  it("brings the pieces and the flat pictures of the wall as the pack's own files", () => {
    for (const key of new Set(Object.values(TOWN_PIECES).flat())) {
      expect(statics[key], key).toBeDefined();
      expect(existsSync(join(packDir, statics[key]!.file)), `${key} file`).toBe(true);
    }
    for (const kind of ["standard", "cracked_1", "cracked_2", "cracked_3", "windows2", "window", "door"]) {
      expect(pack.files, kind).toContain(`tex/tw_${kind}.webp`);
      expect(existsSync(join(packDir, "tex", `tw_${kind}.webp`)), kind).toBe(true);
    }
    expect(statics["blk_city_wall"]).toBeUndefined();
  });

  it("fits every infill into the frame's opening: the same size, nothing wider than the frame", () => {
    const frame = statics["tw_frame"]!.bounds;
    for (const key of ["tw_standard", "tw_cracked_1", "tw_cracked_2", "tw_cracked_3", "tw_windows2", "tw_doorframe"]) {
      const b = statics[key]!.bounds;
      // (the left edge reaches a hair into the log of the block on the left, where the infills of two blocks side by side meet)
      expect(b[0]!, key).toBeGreaterThanOrEqual(frame[0]! - 0.012);
      expect(b[3]!, key).toBeLessThanOrEqual(frame[3]! + 1e-3);
      expect(b[1]!, key).toBeGreaterThanOrEqual(frame[1]! - 1e-3);
      expect(b[4]!, key).toBeLessThanOrEqual(frame[4]! + 1e-3);
    }
  });

  it("gives a town of Fantastic Islands 2 to 4 doors that lead nowhere, never on a shop's door or the way", () => {
    for (const seed of ["birch-reach-493", "iron-vale-164", "m13-a", "m13-b"]) {
      const world = fantastic(seed);
      for (const map of towns(world)) {
        const doors = map.dummyDoors ?? [];
        expect(doors.length, `${map.key}`).toBeGreaterThanOrEqual(2);
        expect(doors.length, `${map.key}`).toBeLessThanOrEqual(4);
        for (const d of doors) {
          expect(map.cells[d.y * map.width + d.x], `${map.key} ${d.x},${d.y}`).toBe(CELL.FLOOR);
          // the wall behind the door is a wall; one way in
          const back = FACING_DELTA[OPPOSITE[d.facing]];
          expect(map.cells[(d.y + back.dy) * map.width + d.x + back.dx]).not.toBe(CELL.FLOOR);
          expect(map.lots.some((l) => l.door.x === d.x && l.door.y === d.y)).toBe(false);
          expect([map.spawn, map.exit].some((c) => c.x === d.x && c.y === d.y)).toBe(false);
        }
      }
    }
  });

  it("leaves Classic's towns without such doors, and the same as before", () => {
    const world = new World("birch-reach-493", "small", "default", "classic");
    for (const map of towns(world)) expect(map.dummyDoors).toBeUndefined();
  });

  it("shows a funny line when the party steps on a dummy door's cell", () => {
    expect(DUMMY_DOOR_LINES.length).toBeGreaterThanOrEqual(10);
    expect(new Set(DUMMY_DOOR_LINES).size).toBe(DUMMY_DOOR_LINES.length);
    expect(loreLine("dummy_door", 3)).toBe(DUMMY_DOOR_LINES[3]);
  });

  describe("places the blocks by the user's rules", () => {
    const world = fantastic("birch-reach-493");
    const maps = towns(world);

    it("has the castle's gate at the exit, a door at every shop and every dummy door", () => {
      for (const map of maps) {
        const blocks = townBlocks(map);
        const dx = Math.sign(map.exit.x - map.spawn.x);
        const dy = Math.sign(map.exit.y - map.spawn.y);
        const dir = (Object.entries(FACING_DELTA) as [Facing, { dx: number; dy: number }][]).find(([, d]) => d.dx === dx && d.dy === dy)![0];
        expect(blocks.get(faceKey(map.exit.x, map.exit.y, dir)), `${map.key} exit`).toBe("gate");
        for (const l of map.lots) expect(blocks.get(faceKey(l.door.x, l.door.y, OPPOSITE[l.door.facing])), `${map.key} lot ${l.id}`).toBe("door");
        for (const d of map.dummyDoors ?? []) expect(blocks.get(faceKey(d.x, d.y, OPPOSITE[d.facing])), `${map.key} dummy`).toBe("door");
      }
    });

    it("puts windows only beside doors, one kind per door", () => {
      for (const map of maps) {
        const blocks = townBlocks(map);
        const doors = [...map.lots.map((l) => ({ x: l.door.x, y: l.door.y, back: OPPOSITE[l.door.facing] })), ...(map.dummyDoors ?? []).map((d) => ({ x: d.x, y: d.y, back: OPPOSITE[d.facing] }))];
        const beside = new Map<string, TownBlock[]>();
        for (const d of doors) {
          const sides: Facing[] = d.back === "N" || d.back === "S" ? ["E", "W"] : ["N", "S"];
          const kinds = sides.map((s) => blocks.get(faceKey(d.x, d.y, s))).filter((b): b is TownBlock => b === "window" || b === "windows2");
          expect(new Set(kinds).size, `${map.key} ${d.x},${d.y}`).toBeLessThanOrEqual(1);
          for (const s of sides) beside.set(faceKey(d.x, d.y, s), []);
        }
        for (const [key, block] of blocks) if (block === "window" || block === "windows2") expect(beside.has(key), `${map.key} ${key}`).toBe(true);
      }
    });

    it("splits the other blocks about half plain, half cracked", () => {
      let plain = 0;
      let cracked = 0;
      for (const map of maps) for (const b of townBlocks(map).values()) if (b === "standard") plain++; else if (b.startsWith("cracked")) cracked++;
      const share = plain / (plain + cracked);
      expect(share).toBeGreaterThan(0.42);
      expect(share).toBeLessThan(0.58);
    });

    it("stands the window on a plain infill, builds the doors of the door frame (1.3.14) and the gate as a plain block", () => {
      expect(TOWN_PIECES.window).toEqual(["tw_frame", "tw_standard", "tw_window"]);
      expect(TOWN_PIECES.door).toEqual(["tw_frame", "tw_doorframe", "tw_door"]);
      expect(TOWN_PIECES.gate).toEqual(["tw_frame", "tw_standard"]);
      expect(flatKindOf("gate")).toBe("standard");
      expect(townPieceKeys(maps[0]!)).toContain("tw_frame");
    });
  });

  it("meshes a town with a flat block texture for every face, 3D faces where the pieces are loaded", () => {
    const world = fantastic("birch-reach-493");
    const map = towns(world)[0]!;
    const flat = meshInterior(map, new Set(), { townWall: true });
    expect(flat.townFaces).toEqual([]);
    const materials = new Set(flat.groups.map((g) => g.material));
    expect([...materials].some((m) => m.startsWith("tw:"))).toBe(true);
    expect(materials.has("wall")).toBe(false);
    const full = meshInterior(map, new Set(), { townWall: true, models: new Set(townPieceKeys(map)) });
    expect(full.townFaces.length).toBeGreaterThan(0);
    // Classic's town mesh has no block material
    const classic = meshInterior(map, new Set(), {});
    expect([...new Set(classic.groups.map((g) => g.material))].some((m) => m.startsWith("tw:"))).toBe(false);
  });

  it("has an installer version of 1.3.10 or later", () => {
    expect(json<{ version: string }>("installer", "package.json").version).toMatch(/^(1\.3\.(1[0-9]|[2-9][0-9])|1\.([4-9]|[1-9][0-9])\.[0-9]+)$/);
  });
});
