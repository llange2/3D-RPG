import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { generateShowcase, PACK_SHOWCASE_EXTRAS } from "../../src/interiors/showcase";
import { HEAD_VARIANTS } from "../../src/render/interiorProps";
import { ORB_LAMP_BLUE, itemLamp, ITEM_LAMPS } from "../../src/render/lamps";
import type { StaticModelInfo } from "../../src/render/assets";

const root = join(__dirname, "../..");
const json = <T>(...path: string[]): T => JSON.parse(readFileSync(join(root, ...path), "utf-8")) as T;
const classic = json<Record<string, StaticModelInfo>>("public", "assets", "models.static.original.json");
const pack = json<Record<string, StaticModelInfo>>("public", "assets-packs", "fantastic", "models.static.original.json");
const sourceRegistry = json<Record<string, StaticModelInfo>>("tools", "assets", "sources-packs", "fantastic", "assets", "models.static.original.json");
const merged = { ...classic, ...pack };

/** 7. 12. 2026 (release 1.3.16): the user's item number was wrong (029, not 099), the Orb stands over the floor and glows blue, the lids of the chests sit on their bodies. */
describe("release 1.3.16", () => {
  it("has an installer version of 1.3.16 or later", () => {
    expect(json<{ version: string }>("installer", "package.json").version).toMatch(/^(1\.3\.(1[6-9]|[2-9][0-9])|1\.([4-9]|[1-9][0-9])\.[0-9]+)$/);
  });

  it("leaves the support beam (item 99) as it was in both versions, and makes the head statue (item 29) the user's head", () => {
    expect(pack["ci_99"]).toBeUndefined();
    expect(sourceRegistry["ci_99"]).toBeUndefined();
    expect(existsSync(join(root, "public", "assets-packs", "fantastic", "models-original", "ci_99.glb"))).toBe(false);
    expect(existsSync(join(root, "tools", "assets", "sources-packs", "fantastic", "assets", "models-original", "ci_99.glb"))).toBe(false);
    expect(classic["ci_99"]).toBeDefined();
    expect(pack["ci_29"]).toBeDefined();
    expect(existsSync(join(root, "public", "assets-packs", "fantastic", pack["ci_29"]!.file))).toBe(true);
    expect(HEAD_VARIANTS).toEqual(["ci_29", "obj_statue_head_b", "obj_statue_head_c", "obj_statue_head_d"]);
  });

  it("makes all four heads as big as the old head (2.0 high in the register, 1.0 wide, on the table's scale of 1.3) and stands them on the same floor", () => {
    const old = classic["ci_29"]!.bounds;
    for (const key of HEAD_VARIANTS) {
      const b = merged[key]!.bounds;
      expect(b[4] - b[1], `${key} height`).toBeCloseTo(old[4] - old[1], 1);
      expect(b[1], `${key} lowest point`).toBeCloseTo(old[1], 1);
      // a bust is not wider than the old head, which has a square base (1.0): the size of a head the party can pass on the next cell
      expect(b[3] - b[0], `${key} width`).toBeGreaterThan(0.7);
      expect(b[3] - b[0], `${key} width`).toBeLessThan(1.3);
    }
  });

  it("shows the old head statue of the showcase in Fantastic Islands as the user's head, and the three other variants beside it", () => {
    const fantastic = generateShowcase("fantastic").showcase!;
    expect(fantastic.items.some((i) => i.item === 29)).toBe(true);
    expect(fantastic.extras.map((e) => e.model)).toEqual(expect.arrayContaining(PACK_SHOWCASE_EXTRAS.map((e) => e.model)));
    // (item 99 is still in it: the beam of Classic)
    expect(fantastic.items.some((i) => i.item === 99)).toBe(true);
    for (const e of PACK_SHOWCASE_EXTRAS) expect(e.scale).toBe(1.3);
  });

  it("stands the Orb 0.12 over the floor and lets it glow blue in Fantastic Islands only", () => {
    // the base plate lay in the uneven floor of the dungeon: the lowest point of the model is 0.2 of the half height (0.6) over the floor
    expect(pack["ci_109"]!.bounds[1]).toBeCloseTo(-0.8, 1);
    expect(classic["ci_109"]!.bounds[1]).toBeCloseTo(-1, 1);
    expect(ORB_LAMP_BLUE.color[2]).toBeGreaterThan(ORB_LAMP_BLUE.color[0]);
    expect(ORB_LAMP_BLUE.halo).toBe(true);
    // the tests run without a pack: the old gold orb
    expect(itemLamp(109)).toBe(ITEM_LAMPS[109]);
    expect(ITEM_LAMPS[109]!.color[0]).toBeGreaterThan(ITEM_LAMPS[109]!.color[2]);
  });

  it("sits every lid on its body: the lid's lowest point is at or under its hinge, and the hinge is on the body's top", () => {
    for (const [body, lid] of [["obj_chest", "obj_chest_lid"], ["obj_chest_iron", "obj_chest_iron_lid"], ["obj_chest_noble", "obj_chest_noble_lid"], ["obj_chest_sapphire", "obj_chest_sapphire_lid"]] as const) {
      const pivot = pack[lid]!.pivot!;
      expect(pivot[1], `${lid} hinge on the body's top`).toBeCloseTo(pack[body]!.bounds[4], 2);
      // the rim of the lid is the hinge's height (the latch of the sapphire chest hangs below it into the body, never the rim over it)
      expect(pack[lid]!.bounds[1], lid).toBeLessThanOrEqual(0.001);
      expect(pack[lid]!.bounds[1], lid).toBeGreaterThan(-0.1);
    }
  });
});
