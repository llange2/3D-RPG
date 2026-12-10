import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ATTACK_NAMES, STICK_MONSTERS } from "../../src/data/equipment";
import { FANTASTIC_MONSTER_MODELS, FANTASTIC_REPLACEMENT_MODELS, USER_MONSTER_MODELS } from "../../src/data/monster-models";
import { ATTACK_CLOUDS, BREATH_MOUTHS } from "../../src/render/breath";
import { ACID_DRIPS, LAVA_DRIPS, MONSTER_AURAS } from "../../src/render/monsterFx";

const root = join(__dirname, "../..");
const json = <T>(...path: string[]): T => JSON.parse(readFileSync(join(root, ...path), "utf-8")) as T;

type Entry = { file: string; scale: number; animated: boolean; bounds: number[]; animations?: string[]; weapon?: string; grips?: Record<string, { scale?: number }>; attackTurn?: number };

/** bug_fix_91 (release 1.3.2): the user's list of 29. 11. 2026 for the models of Fantastic Islands (sizes, grips, new figures, particles). */
describe("bug_fix_91", () => {
  const registry = json<Record<string, Entry>>("public", "assets-packs", "fantastic", "models.monsters.original.json");
  const classic = json<Record<string, Entry>>("public", "assets", "models.monsters.original.json");
  const all = { ...FANTASTIC_REPLACEMENT_MODELS, ...FANTASTIC_MONSTER_MODELS };

  it("sizes the figures as asked (Fantastic Islands only)", () => {
    expect(all[21]!.scale).toBeCloseTo(1.3 * 1.5 * 2, 3); // Bilge Wyrm, 50 % bigger (1.3.18: the new file is half the size, so twice the scale)
    expect(all[3]!.scale).toBeCloseTo(2.2 * 0.6 * 1.1, 3); // Black Knight, 40 % smaller (1.3.5: 10 % bigger again)
    expect(all[113]!.scale).toBeCloseTo(2.34 * 0.9, 3); // Elder Treant, 10 % smaller
    expect(all[92]!.scale).toBeCloseTo(0.88 * 1.15, 3); // Frost Imp, 15 % bigger
    expect(all[111]!.scale).toBeCloseTo(2.16 * 0.9, 3); // Magma Titan, 10 % smaller
    // (Classic's Black Knight keeps its size)
    expect(USER_MONSTER_MODELS[3]!.scale).toBe(2.2);
    expect(classic["3"]!.scale).toBe(2.2);
    for (const id of [21, 3, 113, 92, 111]) expect(registry[String(id)]!.scale, `monster ${id}`).toBe(all[id]!.scale);
  });

  it("brings new figures for the Ghoul, the Lich, the Mad Dwarf, the Serpent Prophet, the Fire Lizard, the Archer and the Crypt Rat, with a skeleton and an attack clip each", () => {
    for (const id of [29, 38, 39, 81, 25, 1, 93]) {
      const entry = registry[String(id)]!;
      expect(entry.animated, `monster ${id}`).toBe(true);
      expect(ATTACK_NAMES.some((n) => entry.animations!.includes(n)), `monster ${id} has no attack clip the renderer knows: ${entry.animations}`).toBe(true);
      expect(existsSync(join(root, "public", "assets-packs", "fantastic", entry.file))).toBe(true);
    }
    // (Classic keeps its own: the Serpent Prophet is Classic's static Cult Leader there)
    expect(classic["81"]!.animated).toBe(false);
  });

  const NO_ATTACK_CLIP = [59];

  it("lets every animated monster of the pack play an attack (the Ash Cultist's shot was not in the list)", () => {
    for (const [id, entry] of Object.entries(registry)) {
      if (!entry.animated || !all[Number(id)]) continue;
      // (1.3.7: the Cultist's file (59) has the clips Running, Walking, Alert and Dead and no attack; the monster stands while it hits until the user sends a file with one)
      if (NO_ATTACK_CLIP.includes(Number(id))) continue;
      // (Capybara-like props and the Rime Wolf's clips are renamed by the build; every monster model must end with one of the names)
      expect(ATTACK_NAMES.some((n) => entry.animations!.includes(n)), `monster ${id}: ${entry.animations}`).toBe(true);
    }
  });

  it("gives the Archer the clip name of the bow logic, and its own turn for the shot", () => {
    expect(registry["1"]!.animations).toContain("Archery_Shot_1");
    expect(registry["1"]!.attackTurn).toBe(80); // (1.3.5: 20 degrees back counter-clockwise, so that part of the face shows)
  });

  it("arms the Hexed Jester with the Goblin's sword and the Serpent Prophet with a staff, in Fantastic Islands only", () => {
    expect(registry["12"]!.weapon).toBe("wpn_sword1");
    // (1.3.5: the Prophet holds the skull staff, the stick went to the Serpent Hypnotist)
    expect(registry["81"]!.weapon).toBe("wpn_skull_staff");
    expect(registry["10"]!.weapon).toBe("wpn_stick");
    expect(classic["12"]!.weapon).toBeUndefined();
    expect(classic["81"]!.weapon).toBeUndefined();
    expect(STICK_MONSTERS.has(81)).toBe(false);
  });

  it("holds the weapons and shields by the grips of the pack's registry, the shield of the Dragonkin 40 % smaller", () => {
    for (const id of [8, 20, 24, 96, 12, 81]) expect(registry[String(id)]!.grips?.right, `monster ${id}`).toBeDefined();
    expect(registry["8"]!.grips!.left!.scale).toBe(0.4);
    expect(registry["20"]!.grips!.left!.scale).toBeCloseTo(0.4 * 0.6, 3);
    // (Classic's registry has no grips: its monsters hold what the old fit and `MIXAMO_GRIP` give them)
    for (const entry of Object.values(classic)) expect(entry.grips).toBeUndefined();
  });

  it("lets the Bog Toad drip one or two drops a second from its mouth, the Magma Crawler's lava from its jaw, and the Cinder Beetle snort an orange cloud when it attacks", () => {
    expect(ACID_DRIPS[99]).toHaveLength(1);
    expect(MONSTER_AURAS[99]).toEqual(["drip", "bubbles"]);
    expect(MONSTER_AURAS[100]).toEqual(["lavadrip"]);
    expect(LAVA_DRIPS[100]).toHaveLength(1);
    expect(ATTACK_CLOUDS[94]!.tint[0]).toBeGreaterThan(ATTACK_CLOUDS[94]!.tint[2]);
    // (the white cold breath keeps its own table: the beetle does not breathe all the time)
    expect(BREATH_MOUTHS[94]).toBeUndefined();
  });

  it("has the prompt file in its version 2.6 (1.4.0: 2.5 was deleted; 1.3.7: the user deleted 2.4, 2.5 replaces it; 1.3.6: 2.3; 1.3.5: 2.2 and 2.1 were deleted)", () => {
    // (1.4.0: the user deleted 2.5, 2.6 is the file now)
    expect(existsSync(join(root, "docs", "MONSTER_2.6_Prompts.md"))).toBe(true);
    expect(existsSync(join(root, "docs", "MONSTER_2.5_Prompts.md"))).toBe(false);
    expect(existsSync(join(root, "docs", "MONSTER_2.4_Prompts.md"))).toBe(false);
    expect(existsSync(join(root, "docs", "MONSTER_2.3_Prompts.md"))).toBe(false);
    expect(existsSync(join(root, "docs", "MONSTER_2.2_Prompts.md"))).toBe(false);
    expect(existsSync(join(root, "docs", "MONSTER_2.1_Prompts.md"))).toBe(false);
  });
});
