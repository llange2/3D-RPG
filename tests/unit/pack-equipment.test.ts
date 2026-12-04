import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EQUIPMENT_MODELS, PACK_EQUIPMENT, PACK_WEAPON_MODELS } from "../../src/data/equipment";
import { KINDS, SOCKETS } from "../../src/data/equipment-sockets";
import { FANTASTIC_MONSTER_MODELS, FANTASTIC_REPLACEMENT_MODELS, USER_MONSTER_MODELS } from "../../src/data/monster-models";
import { itemsText, keyOf } from "../../tools/dev/equipment-route";

const text = (file: string): string => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const KIND_NAMES = ["blade", "staff", "axe", "hammer", "scythe", "bow", "shield", "rifle"];

describe("Fantastic Islands' own equipment list (pack-equipment.json, written by the grip editor)", () => {
  it("is the list of the pack's weapons, every one with a known kind and a source file", () => {
    expect(PACK_WEAPON_MODELS).toEqual(Object.keys(PACK_EQUIPMENT));
    for (const [key, item] of Object.entries(PACK_EQUIPMENT)) {
      expect(key, key).toMatch(/^wpn_[a-z][a-z0-9_]*$/);
      expect(KIND_NAMES, key).toContain(item.kind);
      expect(KINDS[key], key).toBe(item.kind);
      expect(existsSync(`tools/assets/sources-packs/fantastic/models/${item.source}`), `${key}: ${item.source}`).toBe(true);
      expect(EQUIPMENT_MODELS, key).toContain(key);
      expect(SOCKETS[key], `${key}: npm run detect:sockets`).toBeDefined();
      // an item is sized by `scale` or by `length`, not both
      expect(item.scale !== undefined && item.length !== undefined, key).toBe(false);
    }
  });

  it("is written the way the editor writes it (a diff shows only what changed)", () => {
    expect(text("src/data/pack-equipment.json")).toBe(itemsText(JSON.parse(text("src/data/pack-equipment.json"))));
  });

  it("has a built model in the pack for each item, and no item of Classic's name", () => {
    const pack = JSON.parse(readFileSync("public/assets-packs/fantastic/models.static.original.json", "utf8")) as Record<string, { file: string }>;
    const packFiles = (JSON.parse(readFileSync("public/assets-packs/fantastic/pack.json", "utf8")) as { files: string[] }).files;
    const classic = JSON.parse(readFileSync("public/assets/models.static.original.json", "utf8")) as Record<string, unknown>;
    for (const key of PACK_WEAPON_MODELS) {
      expect(pack[key], key).toBeDefined();
      expect(packFiles, key).toContain(pack[key]!.file);
      expect(classic[key], `${key} is Classic's too`).toBeUndefined();
    }
  });

  it("is what every monster's `weapon` of the registries names (the editor refuses to rename or delete a held item, the names stand in code)", () => {
    for (const table of [FANTASTIC_MONSTER_MODELS, FANTASTIC_REPLACEMENT_MODELS, USER_MONSTER_MODELS]) {
      for (const [id, m] of Object.entries(table)) if (m.weapon) expect(EQUIPMENT_MODELS, `monster ${id}`).toContain(m.weapon);
    }
  });

  it("finds the monsters that hold an item in code the way the editor's route does", () => {
    const source = text("src/data/monster-models.ts");
    const held = (key: string): string[] => [...source.matchAll(new RegExp(`(\\d+): \\{[^\\n]*weapon: "${key}"`, "g"))].map((m) => m[1]!);
    expect(held("wpn_skull_staff").sort()).toEqual(["38", "81"]);
    expect(held("wpn_wand1")).toEqual([]);
  });
});

describe("the names the grip editor accepts for an item", () => {
  it("makes a key of a typed name", () => {
    expect(keyOf("Wand 1")).toEqual({ id: "wand_1", key: "wpn_wand_1" });
    expect(keyOf("  wpn_Dark-Axe ")).toEqual({ id: "dark_axe", key: "wpn_dark_axe" });
  });

  it("refuses what is no name", () => {
    for (const bad of ["", "1wand", "wand/../x", "w".repeat(40), "Zauber Stäbchen", undefined]) expect(() => keyOf(bad), String(bad)).toThrow();
  });
});

describe("the sword 1 of the pack", () => {
  it("is built from its own file and Classic's file name stays for Classic", () => {
    expect(existsSync("tools/assets/sources-packs/fantastic/models/Sword_1.glb")).toBe(true);
    // (the pack's registry carries its own entry; Classic's list says what Classic builds)
    const source = readFileSync("tools/assets/build-models.ts", "utf8");
    expect(source).toContain('S("wpn_sword1", "Sword 1.glb", 600, 256)');
    expect(source).toContain('wpn_sword1: { source: "new:Sword_1.glb"');
  });
});
