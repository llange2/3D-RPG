import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { generateShowcase, PACK_SHOWCASE_EXTRAS } from "../../src/interiors/showcase";
import { CHEST_LID_MODELS, LID_NUDGE, LID_OF, LID_OPEN_ANGLE, LID_SAG, chestLidProp, lidEase } from "../../src/render/chestLid";
import { HEAD_VARIANTS, headModelOf } from "../../src/render/interiorProps";
import { ORB_LAMP_BLUE, itemLamp, ITEM_LAMPS } from "../../src/render/lamps";
import { PROP_SINK } from "../../src/render/props";
import type { StaticModelInfo } from "../../src/render/assets";

const root = join(__dirname, "../..");
const json = <T>(...path: string[]): T => JSON.parse(readFileSync(join(root, ...path), "utf-8")) as T;
const classic = json<Record<string, StaticModelInfo>>("public", "assets", "models.static.original.json");
const pack = json<Record<string, StaticModelInfo>>("public", "assets-packs", "fantastic", "models.static.original.json");
/** What the game sees in Fantastic Islands: the pack's register over Classic's (`fetchMergedJson`). */
const merged = { ...classic, ...pack };
const sources = join(root, "tools", "assets", "sources-packs", "fantastic", "models");

/** 7. 12. 2026 (release 1.3.15): the tavern sign (both versions), the shop signs of Fantastic Islands' towns, the statue heads, the chests with a lid that opens, and the objects 33, 35, 38, 40, 109 (Fantastic Islands). */
describe("release 1.3.15", () => {
  it("has an installer version of 1.3.15 or later", () => {
    expect(json<{ version: string }>("installer", "package.json").version).toMatch(/^(1\.3\.(1[5-9]|[2-9][0-9])|1\.([4-9]|[1-9][0-9])\.[0-9]+)$/);
  });

  it("gives both versions the user's tavern sign, in the place of the old one", () => {
    // the file is the user's `Tavern_Sign.glb` (11 892 triangles); it hangs where the old one did: x 1.14 to 2.86, y 2 to 4 (the old registry's bounds), the mug stands further out of the board
    const b = classic["obj_sign_tavern"]!.bounds;
    expect(classic["obj_sign_tavern"]!.tris).toBe(11892);
    expect([b[0], b[1], b[3], b[4]].map((v) => Math.round(v * 100) / 100)).toEqual([1.14, 2, 2.86, 4]);
    expect(existsSync(join(root, "tools", "assets", "sources", "models", "Tavern_Sign.glb"))).toBe(true);
    // (Fantastic Islands has no sign of its own: it reads Classic's)
    expect(pack["obj_sign_tavern"]).toBeUndefined();
  });

  it("brings the objects of the user's files of 7. 12. 2026 in the pack and leaves Classic's models alone", () => {
    for (const key of ["ci_1", "ci_72", "ci_74", "ci_96", "ci_33", "ci_35", "ci_38", "ci_40", "ci_29", "ci_109", "obj_altar", "obj_chest", "obj_chest_iron", "obj_chest_noble", "obj_chest_sapphire", ...CHEST_LID_MODELS, "obj_statue_head_b", "obj_statue_head_c", "obj_statue_head_d"]) {
      expect(pack[key], key).toBeDefined();
      expect(existsSync(join(root, "public", "assets-packs", "fantastic", pack[key]!.file)), `${key} file`).toBe(true);
    }
    // the only models Classic has of the lids and the new heads are none
    for (const key of [...CHEST_LID_MODELS, "obj_statue_head_b", "obj_statue_head_c", "obj_statue_head_d"]) expect(classic[key], key).toBeUndefined();
    for (const key of ["ci_1", "ci_29", "obj_chest", "obj_altar"]) expect(classic[key]!.pivot).toBeUndefined();
    for (const file of ["Giant_Stone_Head", "Amethyst_Altar", "Skull_on_a_Spike", "Transporter", "Orb_of_Ultimate_Power", "Statue_Head_A", "Statue_Head_B", "Statue_Head_C", "Statue_Head_D", "Chest_Wooden", "Chest_Noble", "Chest_Iron", "Chest_Saphire"]) {
      expect(existsSync(join(sources, `${file}.glb`)), file).toBe(true);
    }
  });

  it("stands every new object on the floor where the old one stood (the lowest point of its register entry is the old one's) and as high as the old one", () => {
    for (const item of [29, 33, 35, 38, 40]) {
      expect(pack[`ci_${item}`]!.bounds[1], `ci_${item}`).toBeCloseTo(classic[`ci_${item}`]!.bounds[1], 1);
    }
    // (1.3.16: the Orb stands 0.12 over the floor, 0.2 of its half height of 0.6: its base plate lay in the uneven dungeon floor)
    expect(pack["ci_109"]!.bounds[1]).toBeCloseTo(classic["ci_109"]!.bounds[1] + 0.2, 1);
    for (const item of [1, 72, 74, 96]) expect(pack[`ci_${item}`]!.bounds[1], `ci_${item}`).toBeCloseTo(classic[`ci_${item}`]!.bounds[1], 2);
    // the four heads are the same size (the table's scale of item 29 is folded into every file)
    const heights = ["ci_29", "obj_statue_head_b", "obj_statue_head_c", "obj_statue_head_d"].map((k) => merged[k]!.bounds[4] - merged[k]!.bounds[1]);
    for (const h of heights) expect(h).toBeCloseTo(heights[0]!, 1);
  });

  describe("the chests' lids", () => {
    const body = (model: string) => ({ model, x: 10, y: 0, z: 20, rotY: 0, scale: 0.85 });

    it("has a lid for each of the four chests, with its hinge in the register", () => {
      for (const [bodyKey, lidKey] of Object.entries(LID_OF)) {
        const pivot = pack[lidKey]!.pivot!;
        expect(pivot, lidKey).toHaveLength(3);
        // the hinge lies on the body's top, at the back of the lid (the lid reaches forward from it, to +z), in the middle of the width
        expect(pivot[0]).toBe(0);
        expect(pivot[1], `${lidKey} hinge height`).toBeGreaterThan(pack[bodyKey]!.bounds[1]);
        expect(pivot[1]).toBeLessThanOrEqual(pack[bodyKey]!.bounds[4] + 0.01);
        expect(pivot[2]).toBeLessThan(0);
        expect(pack[lidKey]!.bounds[2], `${lidKey} starts at its hinge`).toBeCloseTo(0, 1);
        expect(pack[lidKey]!.bounds[5]).toBeGreaterThan(0.8);
      }
    });

    it("puts the lid on the hinge of the body and swings it up by the open share", () => {
      for (const [bodyKey, lidKey] of Object.entries(LID_OF)) {
        const b = body(bodyKey);
        const shut = chestLidProp(b, merged, 0)!;
        const wide = chestLidProp(b, merged, 1)!;
        expect(shut.model).toBe(lidKey);
        expect(shut.rotX).toBeCloseTo(0, 6);
        expect(wide.rotX).toBeCloseTo(-LID_OPEN_ANGLE, 6);
        // (1.3.16: the open lid sinks and moves towards the body, so that it does not hover over it)
        expect(wide.y).toBeCloseTo(shut.y - LID_SAG * 0.85, 6);
        expect(wide.z).toBeCloseTo(shut.z + LID_NUDGE * 0.85, 6);
        // the hinge height: from the body's lowest point (on y = 0, less the prop sink) to the pivot, at the chest's scale
        expect(shut.y).toBeCloseTo((pack[lidKey]!.pivot![1] - pack[bodyKey]!.bounds[1]) * 0.85 - PROP_SINK, 6);
        // facing north (yaw 0) the hinge lies behind the middle of the body: smaller z
        expect(shut.z).toBeCloseTo(20 + pack[lidKey]!.pivot![2] * 0.85, 6);
        expect(shut.x).toBeCloseTo(10, 6);
        expect(shut.atOrigin).toBe(true);
        // turned by a quarter circle the hinge moves along with the chest
        const east = chestLidProp({ ...b, rotY: Math.PI / 2 }, merged, 0)!;
        expect(east.x).toBeCloseTo(10 + pack[lidKey]!.pivot![2] * 0.85, 6);
        expect(east.z).toBeCloseTo(20, 6);
      }
    });

    it("draws no lid for Classic's chests (the register has none), and eases from 0 to 1", () => {
      for (const bodyKey of Object.keys(LID_OF)) expect(chestLidProp(body(bodyKey), classic, 1)).toBeNull();
      expect(lidEase(0)).toBe(0);
      expect(lidEase(1)).toBe(1);
      expect(lidEase(0.5)).toBeGreaterThan(0.5);
      expect(lidEase(2)).toBe(1);
    });
  });

  describe("the statue heads (item 29)", () => {
    it("takes Classic's own head (the only variant) and one of the four heads for a place of Fantastic Islands", () => {
      expect(HEAD_VARIANTS).toHaveLength(4);
      expect(headModelOf("p:0:0:130:0#decor:0", classic)).toBe("ci_29");
      const picks = new Set<string>();
      for (let n = 0; n < 40; n++) {
        const uid = `p:0:0:${n}:0#decor:3`;
        const model = headModelOf(uid, merged);
        expect(HEAD_VARIANTS).toContain(model);
        // every head of one place is the same, wherever its action stands in the place
        expect(headModelOf(`p:0:0:${n}:0#decor:0`, merged)).toBe(model);
        expect(headModelOf(`p:0:0:${n}:0#decor:9`, merged)).toBe(model);
        picks.add(model);
      }
      expect(picks.size).toBe(4);
    });
  });

  it("shows the statue heads B to D in the showcase of Fantastic Islands only", () => {
    const models = (ruleset: "classic" | "fantastic"): string[] => generateShowcase(ruleset).showcase!.extras.map((e) => e.model);
    for (const e of PACK_SHOWCASE_EXTRAS) {
      expect(models("fantastic")).toContain(e.model);
      expect(models("classic")).not.toContain(e.model);
    }
  });
});
