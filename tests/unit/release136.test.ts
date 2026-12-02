import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FANTASTIC_MONSTER_MODELS, FANTASTIC_REPLACEMENT_MODELS } from "../../src/data/monster-models";

const root = join(__dirname, "../..");
const json = <T>(...path: string[]): T => JSON.parse(readFileSync(join(root, ...path), "utf-8")) as T;

interface Monster {
  file: string;
  animated: boolean;
  scale: number;
  animations?: string[];
}

/** 2. 12. 2026 (`.ignore/20261202_monster`): 17 new figures for Fantastic Islands only; Classic keeps its models. */
describe("monster models of 2. 12. 2026", () => {
  const classic = json<Record<string, Monster>>("public", "assets", "models.monsters.original.json");
  const pack = json<Record<string, Monster>>("public", "assets-packs", "fantastic", "models.monsters.original.json");
  const names = json<Record<string, string>>("tools", "assets", "sources-packs", "fantastic", "names.json");
  const all = { ...FANTASTIC_REPLACEMENT_MODELS, ...FANTASTIC_MONSTER_MODELS };
  const IDS = [4, 6, 15, 29, 31, 52, 58, 66, 68, 72, 75, 78, 87, 90, 96, 108, 112];
  const STATIC = [52, 58];

  it("has a source file, a table entry and a built model in the pack for each of the 17 monsters", () => {
    for (const id of IDS) {
      const entry = all[id]!;
      expect(entry, `monster ${id}`).toBeDefined();
      expect(existsSync(join(root, "tools", "assets", "sources-packs", "fantastic", "models", `${entry.file.slice(4)}.glb`)), `source ${id}`).toBe(true);
      const built = pack[String(id)]!;
      expect(built.scale, `scale ${id}`).toBe(entry.scale);
      expect(built.animated, `animated ${id}`).toBe(!STATIC.includes(id));
      expect(existsSync(join(root, "public", "assets-packs", "fantastic", built.file)), `file ${id}`).toBe(true);
    }
  });

  it("leaves Classic's models of the ten monsters that Fantastic Islands newly replaces alone", () => {
    for (const id of [31, 52, 58, 66, 68, 72, 75, 78, 87, 90]) {
      expect(FANTASTIC_REPLACEMENT_MODELS[id], `monster ${id}`).toBeDefined();
      const own = classic[String(id)];
      if (!own) continue;
      const theirs = readFileSync(join(root, "public", "assets-packs", "fantastic", pack[String(id)]!.file));
      expect(readFileSync(join(root, "public", "assets", own.file)).equals(theirs), `monster ${id}`).toBe(false);
    }
  });

  it("gives the Swamp Basilisk the clips of its animals under the names the renderer knows", () => {
    for (const clip of ["Alert", "Walking", "Dead", "Left_Slash"]) expect(pack["108"]!.animations, clip).toContain(clip);
  });

  it("calls monster 75 the Carrion Roc in Fantastic Islands (the Death Vulture of the first 1.3.6 build; the workbook's name column changed on 2. 12. 2026)", () => {
    expect(names["75"]).toBe("Carrion Roc");
  });
});
