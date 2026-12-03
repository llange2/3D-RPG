import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FANTASTIC_MONSTER_MODELS, FANTASTIC_REPLACEMENT_MODELS } from "../../src/data/monster-models";

const root = join(__dirname, "../..");
const read = (...path: string[]): string => readFileSync(join(root, ...path), "utf-8");
const json = <T>(...path: string[]): T => JSON.parse(read(...path)) as T;

interface Monster {
  file: string;
  animated: boolean;
  scale: number;
  animations?: string[];
}

/** 2. 12. 2026, second batch (`.ignore/20261202_monster_2`, release 1.3.6): 14 monster figures for Fantastic Islands only, a new barrel, and two additions to the grip editor. */
describe("monster models, barrel and grip editor of 1.3.6 (second batch)", () => {
  const classic = json<Record<string, Monster>>("public", "assets", "models.monsters.original.json");
  const pack = json<Record<string, Monster>>("public", "assets-packs", "fantastic", "models.monsters.original.json");
  const all = { ...FANTASTIC_REPLACEMENT_MODELS, ...FANTASTIC_MONSTER_MODELS };
  const IDS = [2, 3, 8, 18, 19, 26, 38, 51, 53, 63, 64, 65, 99, 104];
  const NEW = [51, 53, 63, 64, 65];

  it("has a source file, a table entry and a built model in the pack for each of the 14 monsters (all animated but the Rhino Beetle, whose file has a skeleton and no clip)", () => {
    for (const id of IDS) {
      const entry = all[id]!;
      expect(entry, `monster ${id}`).toBeDefined();
      expect(existsSync(join(root, "tools", "assets", "sources-packs", "fantastic", "models", `${entry.file.slice(4)}.glb`)), `source ${id}`).toBe(true);
      const built = pack[String(id)]!;
      expect(built.scale, `scale ${id}`).toBe(entry.scale);
      expect(built.animated, `animated ${id}`).toBe(id !== 18);
      expect(existsSync(join(root, "public", "assets-packs", "fantastic", built.file)), `file ${id}`).toBe(true);
    }
  });

  it("makes the Ogre, the Orc Warrior, the Shadow Rogue, the Skeleton and the Elite Ninja replacements of Classic's monsters, whose own models stay", () => {
    for (const id of NEW) {
      expect(FANTASTIC_REPLACEMENT_MODELS[id], `monster ${id}`).toBeDefined();
      expect(FANTASTIC_MONSTER_MODELS[id], `monster ${id}`).toBeUndefined();
      const own = classic[String(id)]!;
      expect(readFileSync(join(root, "public", "assets", own.file)).equals(readFileSync(join(root, "public", "assets-packs", "fantastic", pack[String(id)]!.file))), `monster ${id}`).toBe(false);
    }
  });

  it("builds the Rhino Beetle (a skeleton without a clip) as a static model in its bind pose and turns the Bog Toad's file to the party", () => {
    expect(pack["18"]!.animated).toBe(false);
    expect(pack["18"]!.animations ?? []).toEqual([]);
    expect(FANTASTIC_MONSTER_MODELS[99]!.rotateY).toBe(60);
  });

  it("calls monster 65 the Elite Ninja in Fantastic Islands and leaves Classic's name (the names come from the workbook's column fantastic_islands_name)", () => {
    const names = json<Record<string, string>>("tools", "assets", "sources-packs", "fantastic", "names.json");
    expect(names["65"]).toBe("Elite Ninja");
  });

  it("brings the new barrel (item 5, `ci_5`) to the pack only: the old model and its size stay in Classic", () => {
    const classicStatic = json<Record<string, { file: string; bounds: number[] }>>("public", "assets", "models.static.original.json");
    const packStatic = json<Record<string, { file: string; bounds: number[] }>>("public", "assets-packs", "fantastic", "models.static.original.json");
    expect(existsSync(join(root, "tools", "assets", "sources-packs", "fantastic", "models", "Barrel.glb"))).toBe(true);
    const own = packStatic["ci_5"]!;
    expect(existsSync(join(root, "public", "assets-packs", "fantastic", own.file))).toBe(true);
    // (the user's file is as big as the old barrel, so the item table's scale and height stay: 1.7 wide and 2 high, within a tenth)
    const size = (b: number[]): number[] => [b[3]! - b[0]!, b[4]! - b[1]!, b[5]! - b[2]!];
    size(own.bounds).forEach((v, i) => expect(Math.abs(v - size(classicStatic["ci_5"]!.bounds)[i]!)).toBeLessThan(0.15));
    expect(readFileSync(join(root, "public", "assets", classicStatic["ci_5"]!.file)).equals(readFileSync(join(root, "public", "assets-packs", "fantastic", own.file)))).toBe(false);
    // (a pack carries only what differs: the barrel of the level props, `obj_barrel`, and the neighbours of `ci_5` by prefix are not in it)
    for (const key of ["obj_barrel", ...Array.from({ length: 10 }, (_, i) => `ci_5${i}`)]) expect(packStatic[key], key).toBeUndefined();
  });

  it("gives the grip editor the party's view and the monster's axes", () => {
    const editor = read("src", "editor", "grip-editor.ts");
    const page = read("grip-editor.html");
    // (1.3.8: the party's view is a switch that fixes the view while it is on)
    expect(page).toContain('id="party" type="checkbox"');
    expect(editor).toContain("camera.detachControl()");
    expect(page).toContain('id="frame-monster"');
    // the party's view is the game's: eye height, the next cell away, the game camera's field of view
    expect(editor).toContain("camera.target = new Vector3(0, EYE_HEIGHT, 0)");
    expect(editor).toContain("camera.radius = CELL_SIZE");
    expect(editor).toContain("const GAME_FOV = 1.15");
    expect(read("src", "render", "engine.ts")).toContain("camera.fov = 1.15");
    expect(read("src", "game", "player.ts")).toContain("EYE_HEIGHT = 1.7");
    expect(read("src", "render", "interiorMesher.ts")).toContain("CELL_SIZE = 3");
    // the "Monster" axes put the gizmo on the monster itself (1.3.7), and the X key goes through all three
    expect(editor).toContain('"monster"');
    expect(editor).toContain("function applyMonsterPose()");
    expect(editor).toContain("FRAMES.indexOf(frame) + 1");
    expect(page).toContain('id="monster-reset"');
  });

  it("keeps the camera, but not the monster's turn, when the next monster opens", () => {
    const editor = read("src", "editor", "grip-editor.ts");
    // the camera is framed once, for the first monster
    expect(editor.match(/frameCamera\(\);/g)).toHaveLength(1);
    expect(editor).toContain("if (!framed)");
    // every build of the monster goes through `addMonster`, which puts the user's pose back; opening another monster clears the pose (1.3.7: the Bog Toad's turn went to the Bone Dog)
    expect(editor).toContain("if (id !== monsterId || how === \"standard\")");
    expect(editor.match(/monsters\.add\(/g)).toHaveLength(1);
  });
});
