import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FANTASTIC_MONSTER_MODELS, FANTASTIC_REPLACEMENT_MODELS, USER_MONSTER_MODELS } from "../../src/data/monster-models";
import { BASE_MONSTER_NAMES, MONSTERS, monsterIdsOf } from "../../src/data/tables";

const root = join(__dirname, "../..");
const json = <T>(...path: string[]): T => JSON.parse(readFileSync(join(root, ...path), "utf-8")) as T;

type Entry = { file: string; scale: number; animated: boolean; bounds: number[]; animations?: string[] };

/** bug_fix_90 (release 1.3.2): new models and names for the classic monsters 1 to 26 in Fantastic Islands, the new Rime Wolf, the new Wolf mascot. */
describe("bug_fix_90", () => {
  const pack = json<{ files: string[]; names?: Record<string, string> }>("public", "assets-packs", "fantastic", "pack.json");
  const registry = json<Record<string, Entry>>("public", "assets-packs", "fantastic", "models.monsters.original.json");
  const classic = json<Record<string, Entry>>("public", "assets", "models.monsters.original.json");
  const replaced = Object.keys(FANTASTIC_REPLACEMENT_MODELS).map(Number);

  it("replaces exactly the classic monsters 1 to 26 (and four more, bug_fix_91), none of the extension's", () => {
    // (bug_fix_91 added the Ghoul, the Lich, the Mad Dwarf and the Serpent Prophet)
    // (1.3.8: the Terminator (69) came; 1.3.9: it went again, Classic's robot is back)
    // (1.3.18, second batch: the Wizard (79) and the Champion Jouster (89))
    // (1.3.18: the X-52 (35), the Venom Mantis (40), the Mana Mist (48), the Mask of Insanity (56), the Piranha (57), the Reaper (60), the Scorpion Folk (61), the Howling Idol (62), the Demon Shield (67), the Toxic Worm (70), the Zombie (80) and the Siege Automaton (88) came)
    // (1.3.7: the Mummy King (87) left the list, the Cultist (59) and the Cult Leader (86) came)
    // (1.3.6 added the Goblin, the Giant Roach, the Toxic Ooze, the Frost Sorcerer, the Hex Sprite, the Troll, the Death Vulture, the Wild Fungus, the Mummy King and the Vampire King)
    // (1.3.6, second batch of 2. 12. 2026: the Ogre, the Orc Warrior, the Shadow Rogue, the Skeleton and the Elite Ninja)
    // (1.3.5: the Cyclops (13) went to both versions, the Colossus Crab (37) and the Paladin's grips (54) came)
    // (1.3.4 added the Silver Dragon, the Guardian, the Pit Demon, the Devil, Medusa, the Minotaur, the Abyss Kraken, the Curse Witch, the Nightmarish Octopus and the Minotaur King)
    expect([...replaced].sort((a, b) => a - b)).toEqual([...Array.from({ length: 26 }, (_, i) => i + 1).filter((id) => id !== 13), 29, 31, 33, 34, 35, 37, 38, 39, 40, 41, 42, 43, 45, 48, 50, 51, 52, 53, 54, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 70, 72, 75, 77, 78, 79, 80, 81, 84, 85, 86, 88, 89, 90]);
    for (const id of replaced) expect(FANTASTIC_MONSTER_MODELS[id], `monster ${id}`).toBeUndefined();
  });

  it("brings a model for each of them to the pack, with the scale of the table, and leaves Classic's models alone", () => {
    for (const id of replaced) {
      const entry = registry[String(id)]!;
      expect(pack.files, `monster ${id}`).toContain(entry.file);
      expect(existsSync(join(root, "public", "assets-packs", "fantastic", entry.file)), entry.file).toBe(true);
      expect(entry.scale, `monster ${id}`).toBe(FANTASTIC_REPLACEMENT_MODELS[id]!.scale);
      // (the pack's file has the path of Classic's and is read first; Classic's own file and register entry stay)
      expect(existsSync(join(root, "public", "assets", classic[String(id)]!.file))).toBe(true);
      // (a monster whose figure is Classic's too, the Paladin, is built again from the same file with the grips of Fantastic Islands: its file is the same, its grips differ)
      const own = FANTASTIC_REPLACEMENT_MODELS[id]!.file.replace("new:", "");
      const shared = USER_MONSTER_MODELS[id]?.file === FANTASTIC_REPLACEMENT_MODELS[id]!.file && !existsSync(join(root, "tools", "assets", "sources-packs", "fantastic", "models", own + ".glb"));
      expect(readFileSync(join(root, "public", "assets-packs", "fantastic", entry.file)).equals(readFileSync(join(root, "public", "assets", classic[String(id)]!.file))), `monster ${id}`).toBe(shared);
    }
  });

  it("gives the Rime Wolf the clips the renderer looks for, and stands it on the floor", () => {
    const wolf = registry["97"]!;
    expect(wolf.animated).toBe(true);
    for (const clip of ["Walking", "Alert", "Dead", "Left_Slash"]) expect(wolf.animations, clip).toContain(clip);
    expect(wolf.bounds[1]).toBeCloseTo(0, 2);
  });

  it("names the monsters in Fantastic Islands as the workbook's second name column does, in the pack only", () => {
    const names = json<Record<string, string>>("tools", "assets", "sources-packs", "fantastic", "names.json");
    expect(pack.names).toEqual(names);
    // (1.3.4: the workbook's second name column renames monsters up to 91; the 25 of the extension carry their own names in the table)
    expect(Object.keys(names).map(Number).every((id) => id >= 1 && id <= 91)).toBe(true);
    expect(names["50"]).toBe("Abyss Kraken");
    expect(names["37"]).toBe("Colossus Crab");
    expect(names["4"]).toBe("Water Imp");
    expect(names["19"]).toBe("Terror Saurus");
    expect(names["26"]).toBe("Blaze Elemental");
    // (the table keeps the names of Classic: ids, lamps and the generation read those)
    expect(MONSTERS[4]!.name).toBe("Bubble Man");
    expect(BASE_MONSTER_NAMES[26]).toBe("Fire Stalker");
    for (const id of Object.keys(names).map(Number)) expect(monsterIdsOf("classic")).toContain(id);
  });

  it("reads the new workbook", () => {
    for (const file of ["export_monster_sheet.py", "export_spell_sheet.py"]) expect(readFileSync(join(root, "tools", "export", file), "utf-8"), file).toContain("MONSTER_1.5.xlsx");
    expect(existsSync(join(root, "docs", "MONSTER_1.5.xlsx"))).toBe(true);
    expect(existsSync(join(root, "docs", "MONSTER_1.3.xlsx"))).toBe(false);
  });
});
