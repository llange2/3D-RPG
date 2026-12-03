import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FANTASTIC_MONSTER_MODELS, FANTASTIC_REPLACEMENT_MODELS, USER_MONSTER_MODELS } from "../../src/data/monster-models";

const root = join(__dirname, "../..");
const json = <T>(...path: string[]): T => JSON.parse(readFileSync(join(root, ...path), "utf-8")) as T;

interface Monster {
  file: string;
  animated: boolean;
  scale: number;
  animations?: string[];
  bounds?: number[];
}

/** 3. 12. 2026 (`.ignore/20261203_monster`, release 1.3.7): five new figures for Fantastic Islands, the Mummy King back to Classic's model. */
describe("release 1.3.7", () => {
  const classic = json<Record<string, Monster>>("public", "assets", "models.monsters.original.json");
  const pack = json<Record<string, Monster>>("public", "assets-packs", "fantastic", "models.monsters.original.json");
  const names = json<Record<string, string>>("tools", "assets", "sources-packs", "fantastic", "names.json");
  const all = { ...FANTASTIC_REPLACEMENT_MODELS, ...FANTASTIC_MONSTER_MODELS };
  const SOURCES: Record<number, string> = { 29: "Zombie_Fox", 39: "Bone_Dog", 59: "Cultist", 86: "Cult_Leader", 111: "Magma_Titan" };

  it("has a source file, a table entry and a built model in the pack for each of the five new figures", () => {
    for (const [key, file] of Object.entries(SOURCES)) {
      const id = Number(key);
      expect(all[id]!.file, `monster ${id}`).toBe(`new:${file}`);
      expect(existsSync(join(root, "tools", "assets", "sources-packs", "fantastic", "models", `${file}.glb`)), `source ${id}`).toBe(true);
      const built = pack[key]!;
      expect(built.scale, `scale ${id}`).toBe(all[id]!.scale);
      expect(built.animated, `animated ${id}`).toBe(true);
      expect(existsSync(join(root, "public", "assets-packs", "fantastic", built.file)), `file ${id}`).toBe(true);
    }
  });

  it("names the monsters as the workbook MONSTER_1.5 does", () => {
    expect(names["29"]).toBe("Zombie Fox");
    expect(names["39"]).toBe("Bone Dog");
    expect(names["59"]).toBe("Cultist");
    expect(names["86"]).toBe("Cult Leader");
  });

  it("drops the files of the figures that the new ones replace (Ghoul, Mad Dwarf, the Fantastic Mummy King)", () => {
    for (const file of ["Ghoul", "Mad_Dwarf", "Mummy_King"]) expect(existsSync(join(root, "tools", "assets", "sources-packs", "fantastic", "models", `${file}.glb`)), file).toBe(false);
  });

  it("gives the Zombie Fox and the Bone Dog the clips of their animals under the names the renderer knows, standing on the ground", () => {
    for (const id of ["29", "39"]) {
      for (const clip of ["Alert", "Walking", "Dead", "Left_Slash"]) expect(pack[id]!.animations, `${id} ${clip}`).toContain(clip);
      expect(pack[id]!.bounds?.[1], `${id} feet`).toBeCloseTo(0, 5);
    }
    // (the dwarf's hammer grip went with the dwarf)
    expect(json<{ monsters: Record<string, unknown> }>("src", "data", "monster-grips.json").monsters["39"]).toBeUndefined();
  });

  it("leaves the Mummy King (87) to Classic in both versions: no entry in the pack, no file", () => {
    expect(all[87]).toBeUndefined();
    expect(USER_MONSTER_MODELS[87]).toBeUndefined();
    expect(pack["87"]).toBeUndefined();
    expect(existsSync(join(root, "public", "assets-packs", "fantastic", "models-original", "monster_87.glb"))).toBe(false);
    expect(classic["87"]).toBeDefined();
    expect(existsSync(join(root, "public", "assets", classic["87"]!.file))).toBe(true);
  });

  it("keeps Classic's own model of each of the five (the pack's file is another one)", () => {
    for (const id of Object.keys(SOURCES)) {
      const own = classic[id];
      if (!own) continue;
      expect(readFileSync(join(root, "public", "assets", own.file)).equals(readFileSync(join(root, "public", "assets-packs", "fantastic", pack[id]!.file))), `monster ${id}`).toBe(false);
    }
  });
});

describe("release 1.3.7 installer version", () => {
  it("is 1.3.7", () => {
    expect(json<{ version: string }>("installer", "package.json").version).toBe("1.3.7");
  });
});
