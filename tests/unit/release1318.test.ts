import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FANTASTIC_MONSTER_MODELS, FANTASTIC_REPLACEMENT_MODELS, USER_MONSTER_MODELS } from "../../src/data/monster-models";
import { ATTACK_NAMES } from "../../src/data/equipment";
import { FANTASTIC_AURAS, MONSTER_AURAS, SPARKLE_POINTS, auraKinds } from "../../src/render/monsterFx";

const root = join(__dirname, "../..");
const json = <T>(...path: string[]): T => JSON.parse(readFileSync(join(root, ...path), "utf-8")) as T;

interface Monster {
  file: string;
  animated: boolean;
  scale: number;
  animations?: string[];
  bounds: number[];
}

/** 9. 12. 2026 (`.ignore/20261209`, release 1.3.18): sixteen new figures (thirteen, and in the afternoon the Bilge Worm, the Wizard and the Champion Jouster) for Fantastic Islands, the Mana Mist's cloud, three new names. */
describe("release 1.3.18", () => {
  const classic = json<Record<string, Monster>>("public", "assets", "models.monsters.original.json");
  const pack = json<Record<string, Monster>>("public", "assets-packs", "fantastic", "models.monsters.original.json");
  const names = json<Record<string, string>>("tools", "assets", "sources-packs", "fantastic", "names.json");
  const SOURCES: Record<number, string> = {
    22: "Pulse_Sentinel", 35: "X-52", 40: "Venom_Mantis", 48: "Mana_Mist", 56: "Mask_of_Insanity", 57: "Piranha", 60: "Reaper",
    61: "Scorpion_Folk", 62: "Howling_Idol", 21: "Bilge_Worm", 79: "Wizard", 89: "Champion_Jouster", 67: "Demon_Shield", 70: "Toxic_Worm", 80: "Zombie", 88: "Siege_Automaton",
  };
  /** The figures of the user's files that carry a skeleton (the others are static and bob). */
  const RIGGED = [40, 60, 61, 79, 80, 88, 89];

  it("has a source file, a table entry and a built model in the pack for each of the sixteen figures", () => {
    for (const [key, file] of Object.entries(SOURCES)) {
      const id = Number(key);
      expect(FANTASTIC_REPLACEMENT_MODELS[id]!.file, `monster ${id}`).toBe(`new:${file}`);
      expect(FANTASTIC_MONSTER_MODELS[id], `not an extension monster ${id}`).toBeUndefined();
      expect(existsSync(join(root, "tools", "assets", "sources-packs", "fantastic", "models", `${file}.glb`)), `source ${id}`).toBe(true);
      const built = pack[key]!;
      expect(built.scale, `scale ${id}`).toBe(FANTASTIC_REPLACEMENT_MODELS[id]!.scale);
      expect(built.animated, `animated ${id}`).toBe(RIGGED.includes(id));
      expect(existsSync(join(root, "public", "assets-packs", "fantastic", built.file)), `file ${id}`).toBe(true);
    }
  });

  it("gives the rigged figures the clips the renderer plays (the walk, the idle, the attack, the death)", () => {
    for (const id of RIGGED) {
      for (const clip of ["Walking", "Alert", "Dead"]) expect(pack[String(id)]!.animations, `${id} ${clip}`).toContain(clip);
      expect(pack[String(id)]!.animations!.some((c) => ATTACK_NAMES.includes(c)), `${id} attack`).toBe(true);
      expect(pack[String(id)]!.bounds[1], `${id} feet`).toBeCloseTo(0, 5);
    }
  });

  it("keeps Classic's own model of each of them in Classic (the pack's file is another one)", () => {
    for (const id of Object.keys(SOURCES)) {
      // (the Wizard (79) is the user's Evil_Wizard file in Classic too, since the 62nd playtest: Classic keeps that one)
      if (id !== "79") expect(USER_MONSTER_MODELS[Number(id)], `classic ${id}`).toBeUndefined();
      else expect(USER_MONSTER_MODELS[79]!.file).toBe("new:Evil_Wizard");
      const own = classic[id];
      if (!own) continue;
      expect(readFileSync(join(root, "public", "assets", own.file)).equals(readFileSync(join(root, "public", "assets-packs", "fantastic", pack[id]!.file))), `monster ${id}`).toBe(false);
    }
  });

  it("names the monsters as the workbook MONSTER_1.5 and the prompt file do (the file name of the model says the same)", () => {
    // (the user's file is called `Bilge_Worm` by a slip: the monster stays the "Bilge Wyrm" of the prompt file)
    expect(names["21"]).toBe("Bilge Wyrm");
    expect(existsSync(join(root, "tools", "assets", "sources-packs", "fantastic", "models", "Bilge_Wyrm.glb"))).toBe(false);
    expect(names["35"]).toBe("X-52");
    expect(names["56"]).toBe("Mask of Insanity");
    expect(names["67"]).toBe("Demon Shield");
    for (const [id, name] of [[22, "Pulse Sentinel"], [40, "Venom Mantis"], [48, "Mana Mist"], [61, "Scorpion Folk"], [62, "Howling Idol"], [70, "Toxic Worm"], [88, "Siege Automaton"]] as const) expect(names[String(id)], `${id}`).toBe(name);
    // (the old names are gone from the pack's list)
    expect(Object.values(names)).not.toContain("Scrambler Head");
    expect(Object.values(names)).not.toContain("Phantom Bulwark");
    // (the Wizard and the Champion Jouster are called as in the sheet: no entry for 79, "Champion Jouster" for 89)
    expect(names["79"]).toBeUndefined();
    expect(names["89"]).toBe("Champion Jouster");
    // (Zombie, Reaper and Piranha are called as in Classic: no entry)
    for (const id of ["57", "60", "80"]) expect(names[id]).toBeUndefined();
  });

  it("leaves Classic's table, names and sheets alone", () => {
    const sheet = json<Record<string, { name: string }>>("src", "data", "monster-sheet.json");
    const classicNames = Object.values(sheet).map((m) => m.name);
    for (const old of ["Iron Wizard", "Phase Head", "Spirit Shield"]) expect(classicNames, old).toContain(old);
  });

  describe("the Mana Mist's cloud", () => {
    it("is made in Fantastic Islands only: the model is two eyes, Classic keeps its wisps", () => {
      expect(auraKinds(48, "fantastic")).toEqual(["mist"]);
      expect(FANTASTIC_AURAS[48]).toEqual(["mist"]);
      expect(auraKinds(48, "classic")).toEqual(["wisps"]);
      expect(MONSTER_AURAS[48]).toEqual(["wisps"]);
    });

    it("has the two eyes as its points, one on each side of the middle at the height of the eyes", () => {
      const eyes = SPARKLE_POINTS[48]!;
      expect(eyes).toHaveLength(2);
      expect(eyes[0]!.x).toBeCloseTo(-eyes[1]!.x, 5);
      expect(Math.abs(eyes[0]!.x)).toBeGreaterThan(0.1);
      expect(Math.abs(eyes[0]!.x)).toBeLessThan(pack["48"]!.bounds[3]!);
      expect(eyes[0]!.y).toBe(0);
    });
  });

  it("has an installer version of 1.3.18 or later", () => {
    expect(json<{ version: string }>("installer", "package.json").version).toMatch(/^(1\.3\.(1[8-9]|[2-9][0-9])|1\.([4-9]|[1-9][0-9])\.[0-9]+)$/);
  });
});
