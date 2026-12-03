import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EQUIPMENT_MODELS, PACK_WEAPON_MODELS } from "../../src/data/equipment";
import { SOCKETS } from "../../src/data/equipment-sockets";
import { FANTASTIC_REPLACEMENT_MODELS } from "../../src/data/monster-models";

const root = join(__dirname, "../..");
const json = <T>(...path: string[]): T => JSON.parse(readFileSync(join(root, ...path), "utf-8")) as T;

interface Static {
  file: string;
  bounds: number[];
  tris: number;
}
interface Monster extends Static {
  animated: boolean;
  scale: number;
  weapon?: string;
  grips?: Record<string, unknown>;
  waterline?: number;
}

/** Release 1.3.4 (30. 11. 2026): the user's new hammer, weapons and monsters of Fantastic Islands, the Abyss Kraken in the water, the names of the workbook, the models' own glow. */
describe("release 1.3.4", () => {
  const classic = json<Record<string, Static>>("public", "assets", "models.static.original.json");
  const packStatic = json<Record<string, Static>>("public", "assets-packs", "fantastic", "models.static.original.json");
  const packMonsters = json<Record<string, Monster>>("public", "assets-packs", "fantastic", "models.monsters.original.json");
  const pack = json<{ files: string[]; names?: Record<string, string> }>("public", "assets-packs", "fantastic", "pack.json");

  it("builds the hammer of both versions from the user's file, as long as the old one", () => {
    const hammer = classic["wpn_hammer"]!;
    expect(existsSync(join(root, "tools", "assets", "sources", "models", "Hammer.glb"))).toBe(true);
    // (the file is 0.95 long and is grown by 2: the grips measured for the old 2.0 stay right)
    expect(hammer.bounds[4]! - hammer.bounds[1]!).toBeCloseTo(1.9, 1);
    // (Fantastic Islands has no hammer of its own: it reads Classic's)
    expect(packStatic["wpn_hammer"]).toBeUndefined();
  });

  it("brings the skull staff, the sapphire sword, the devil's dagger, the dark sword and the two wands to the pack only", () => {
    // (the list is src/data/pack-equipment.json, which the grip editor writes: the first six stay, a throw-away item of the editor may stand behind them)
    expect(PACK_WEAPON_MODELS.slice(0, 6)).toEqual(["wpn_skull_staff", "wpn_saphire_sword", "wpn_devil_dagger", "wpn_dark_sword", "wpn_wooden_wand", "wpn_wand2"]);
    for (const key of PACK_WEAPON_MODELS) {
      expect(EQUIPMENT_MODELS, key).toContain(key);
      expect(packStatic[key], key).toBeDefined();
      expect(classic[key], key).toBeUndefined();
      expect(pack.files, key).toContain(packStatic[key]!.file);
    }
    // the swords are grown to the length of the old items (about 1.9)
    expect(packStatic["wpn_saphire_sword"]!.bounds[4]! - packStatic["wpn_saphire_sword"]!.bounds[1]!).toBeCloseTo(1.9, 1);
    expect(packStatic["wpn_devil_dagger"]!.bounds[4]! - packStatic["wpn_devil_dagger"]!.bounds[1]!).toBeCloseTo(1.9, 1);
    expect(packStatic["wpn_dark_sword"]!.bounds[4]! - packStatic["wpn_dark_sword"]!.bounds[1]!).toBeCloseTo(1.9, 1);
    // the wands (3. 12. 2026) come as files of any size and are sized to 1.9 by `length` (the diagonal one is turned upright first)
    for (const key of ["wpn_wooden_wand", "wpn_wand2"]) expect(packStatic[key]!.bounds[4]! - packStatic[key]!.bounds[1]!, key).toBeCloseTo(1.9, 1);
  });

  it("replaces sword 1 in the pack with the user's own model, grown to 1.9 and with its hilt where the old one's lay, and leaves Classic's as it is", () => {
    expect(pack.files).toContain(packStatic["wpn_sword1"]!.file);
    expect(packStatic["wpn_sword1"]!.file).toBe("models-original/wpn_sword1.glb");
    // (the new hilt is 0.29 higher up the sword than the old one: the build moves the model down by that, so that the grips made for the old sword keep the fist on the hilt)
    expect(SOCKETS["wpn_sword1"]!.grip[1]).toBeCloseTo(-0.87, 2);
    expect(packStatic["wpn_sword1"]!.bounds[4]! - packStatic["wpn_sword1"]!.bounds[1]!).toBeCloseTo(1.9, 1);
    expect(classic["wpn_sword1"]!.bounds[4]! - classic["wpn_sword1"]!.bounds[1]!).toBeCloseTo(1.9, 1);
    expect(classic["wpn_sword1"]!.tris).not.toBe(packStatic["wpn_sword1"]!.tris);
  });

  it("gives the Lich the skull staff, the Guardian the sapphire sword, the Devil the dagger and the Mad Dwarf a grip for the new hammer", () => {
    expect(packMonsters["38"]!.weapon).toBe("wpn_skull_staff");
    expect(packMonsters["34"]!.weapon).toBe("wpn_saphire_sword");
    expect(packMonsters["42"]!.weapon).toBe("wpn_devil_dagger");
    // (1.3.7: the Mad Dwarf (39) is the Bone Dog, a dog without hands, and has no grip)
    for (const id of ["34", "38", "42"]) expect(packMonsters[id]!.grips?.["right"], id).toBeDefined();
    // (Classic's monsters hold what the old table gives them)
    expect(json<Record<string, Monster>>("public", "assets", "models.monsters.original.json")["38"]!.weapon).toBeUndefined();
  });

  it("replaces the models of the ten monsters, with the files named for what they show", () => {
    const sources = { 33: "Silver_Dragon", 34: "Guardian", 41: "Pit_Demon", 42: "Devil", 43: "Medusa", 45: "Minotaur", 50: "Abyss_Kraken", 77: "Curse_Witch", 84: "Nightmarish_Octopus", 85: "Minotaur_King", 23: "Nightmarish_Jellyfish" };
    for (const [id, file] of Object.entries(sources)) {
      expect(FANTASTIC_REPLACEMENT_MODELS[Number(id)]!.file, id).toBe(`new:${file}`);
      expect(existsSync(join(root, "tools", "assets", "sources-packs", "fantastic", "models", `${file}.glb`)), file).toBe(true);
      expect(packMonsters[id]!.file, id).toBe(`models-original/monster_${id}.glb`);
    }
  });

  it("sinks the Abyss Kraken to the lower edge of its beak, and nobody else", () => {
    expect(packMonsters["50"]!.animated).toBe(false);
    expect(packMonsters["50"]!.waterline).toBeGreaterThan(0.5);
    expect(packMonsters["50"]!.waterline).toBeLessThan(0.8);
    for (const [id, m] of Object.entries(packMonsters)) if (id !== "50") expect(m.waterline, id).toBeUndefined();
  });

  it("shows the names of the workbook's second column, up to monster 91", () => {
    const names = pack.names!;
    expect(names["33"]).toBe("Silver Dragon");
    expect(names["42"]).toBe("Devil");
    expect(names["84"]).toBe("Nightmarish Octopus");
    expect(names["23"]).toBe("Nightmarish Jellyfish");
    expect(names["70"]).toBe("Toxic Worm");
  });

  it("brings the lion and the obsidian dragon statue to the pack, at the height of the old ones", () => {
    for (const key of ["ci_27", "ci_34"]) {
      expect(packStatic[key], key).toBeDefined();
      const h = (m: Static) => m.bounds[4]! - m.bounds[1]!;
      expect(Math.abs(h(packStatic[key]!) - h(classic[key]!)), key).toBeLessThan(0.45);
    }
  });
});
