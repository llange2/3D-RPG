import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildMapContent } from "../../src/actions";
import type { ActionInstance, MapContent } from "../../src/actions/types";
import { applyPersonaTexts } from "../../src/data/personaTexts";
import { resetPack, setPackManifest } from "../../src/assets/pack";
import { DUNGEON_DECOR } from "../../src/data/dungeon-themes";
import { FANTASTIC_VILLAGER_LINES, LORE, VILLAGER_POOL_FANTASTIC, loreLine } from "../../src/data/lore";
import { FANTASTIC_PERSONAS, FANTASTIC_VILLAGERS, GENERIC_4_PERSONA, GENERIC_5_PERSONA, PERSONAS, PERSONA_BASE, personaItems, personaModelId, personaName, personaOf, personaText } from "../../src/data/personas";
import { sethLine } from "../../src/data/prop-texts";
import { generateInterior, showcaseLabelAt } from "../../src/interiors";
import { generateShowcase } from "../../src/interiors/showcase";
import { BLOOD_SIZE } from "../../src/render/fx";
import { themedProp } from "../../src/render/interiorProps";
import { OVEN_LAMP, crystalLamps } from "../../src/render/lamps";
import { OVEN_CHIMNEY_TOP, OVEN_CHIMNEY_Z, OVEN_FIRE_Z, OVEN_ITEM, turnedSpot } from "../../src/render/ovenFx";
import { TEXTS } from "../../src/data/tables";
import { World } from "../../src/world/world";

const root = join(__dirname, "../..");
const json = <T>(...path: string[]): T => JSON.parse(readFileSync(join(root, ...path), "utf-8")) as T;

afterEach(() => resetPack());

/** 8. 12. 2026 (release 1.3.17): smaller drops of blood, the oven of the dungeons, the new people of Fantastic Islands. */
describe("release 1.3.17", () => {
  it("has an installer version of 1.3.17 or later", () => {
    expect(json<{ version: string }>("installer", "package.json").version).toMatch(/^(1\.3\.(1[7-9]|[2-9][0-9])|1\.([4-9]|[1-9][0-9])\.[0-9]+)$/);
  });

  it("draws the drops of blood 40 % smaller", () => {
    expect(BLOOD_SIZE).toBe(0.6);
  });

  describe("the oven (item 46)", () => {
    const oven: ActionInstance = { uid: "t#oven:0", kind: "decor", x: 3, y: 4, params: { item: OVEN_ITEM } };

    it("is one of the pieces a dungeon is furnished with", () => {
      expect(DUNGEON_DECOR).toContain(OVEN_ITEM);
    });

    it("is turned 45 degrees against the clock from the table's yaw, so that it stands square to the wall in a generated place", () => {
      for (const bearing of [0, 90, 180, 270]) {
        const prop = themedProp(oven, 0, 0, bearing, {})!;
        // (the table's yaw of 45 plus the turn of -45: the bearing itself)
        expect(prop.rotY).toBeCloseTo((bearing * Math.PI) / 180, 6);
      }
    });

    it("has its fire in the firebox in front of its middle and its smoke at the chimney behind it, whichever way it looks", () => {
      for (const rotY of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.7]) {
        const fire = turnedSpot(10, 20, rotY, 0, OVEN_FIRE_Z);
        const chimney = turnedSpot(fire.x, fire.z, rotY, 0, OVEN_CHIMNEY_Z - OVEN_FIRE_Z);
        expect(Math.hypot(fire.x - 10, fire.z - 20)).toBeCloseTo(OVEN_FIRE_Z, 6);
        expect(Math.hypot(chimney.x - 10, chimney.z - 20)).toBeCloseTo(Math.abs(OVEN_CHIMNEY_Z), 6);
        // the chimney stands on the other side of the middle from the fire, on the line through both
        expect((fire.x - 10) * (chimney.x - 10) + (fire.z - 20) * (chimney.z - 20)).toBeLessThan(0);
      }
      // a model that looks along +z (rotY 0) has the fire in front of it (+z), a model turned a quarter circle looks along +x
      expect(turnedSpot(0, 0, 0, 0, 1)).toEqual({ x: 0, z: 1 });
      expect(turnedSpot(0, 0, Math.PI / 2, 0, 1).x).toBeCloseTo(1, 6);
      expect(OVEN_CHIMNEY_TOP).toBeGreaterThan(2.6);
    });

    it("lights its place with a lamp at the fire where the view says the oven stands, and not at all while it is not drawn", () => {
      const content = { mapKey: "t", tier: 1, actions: [oven], spawns: [] } as MapContent;
      expect(crystalLamps(content)).toHaveLength(0);
      const lamps = crystalLamps(content, new Set(), undefined, () => ({ x: 10, z: 20, rotY: Math.PI / 2 }));
      expect(lamps).toHaveLength(1);
      expect(lamps[0]!.fx).toBe("oven");
      expect(lamps[0]!.turn).toBeCloseTo(Math.PI / 2, 6);
      expect(lamps[0]!.x).toBeCloseTo(10 + OVEN_FIRE_Z, 6);
      expect(lamps[0]!.z).toBeCloseTo(20, 6);
      expect(OVEN_LAMP.color[0]).toBeGreaterThan(OVEN_LAMP.color[2]);
    });
  });

  describe("the people of Fantastic Islands", () => {
    const sources = join(root, "tools", "assets", "sources-packs", "fantastic");

    it("brings a model for every person of its table, built into the pack's register with the idle clip they loop", () => {
      const register = json<Record<string, { animations: string[]; file: string; bounds: number[] }>>("public", "assets-packs", "fantastic", "models.monsters.original.json");
      for (const [item, p] of Object.entries(FANTASTIC_PERSONAS)) {
        const file = join(sources, "models", `${p.file.replace("new:", "")}.glb`);
        expect(existsSync(file), `${p.file} source`).toBe(true);
        const entry = register[String(personaModelId(Number(item)))];
        expect(entry, `model ${personaModelId(Number(item))}`).toBeDefined();
        expect(entry!.animations, `${p.file} clips`).toContain(p.idle);
        expect(existsSync(join(root, "public", "assets-packs", "fantastic", entry!.file))).toBe(true);
        // every figure is as tall as the people of the old maps (1.9 at scale 1 times the table's scale, about 2.2)
        expect(entry!.bounds[4]! * p.scale).toBeGreaterThan(1.9);
        expect(entry!.bounds[4]! * p.scale).toBeLessThan(2.5);
      }
    });

    it("keeps Classic's table as it was and adds the two new villagers with numbers of their own", () => {
      expect(Object.keys(PERSONAS).map(Number)).toEqual([48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 82, 90, 106, 107, 108, 311]);
      expect(GENERIC_4_PERSONA).not.toBe(311);
      for (const id of [GENERIC_4_PERSONA, GENERIC_5_PERSONA]) {
        expect(PERSONAS[id]).toBeUndefined();
        expect(FANTASTIC_PERSONAS[id]).toBeDefined();
        expect(personaModelId(id)).toBeGreaterThanOrEqual(PERSONA_BASE);
      }
      expect(FANTASTIC_VILLAGERS).toEqual([106, 107, 108, GENERIC_4_PERSONA, GENERIC_5_PERSONA]);
      expect(personaOf(GENERIC_4_PERSONA, "classic")).toBeUndefined();
      expect(personaOf(GENERIC_4_PERSONA, "fantastic")!.file).toBe("new:Generic_4");
      expect(personaOf(48, "fantastic")).toEqual(PERSONAS[48]);
      expect(personaOf(82, "classic")!.file).toBe("Skull Miser");
    });

    it("calls the people by their new names in Fantastic Islands and by the old ones in Classic", () => {
      expect(personaName(82, "classic")).toBe("Skull Miser");
      expect(personaName(82, "fantastic")).toBe("Collector");
      expect(personaName(90, "classic")).toBe("Seth Squirm");
      expect(personaName(90, "fantastic")).toBe("Scholar");
      expect(personaName(49, "fantastic")).toBe("Worker");
      expect(personaName(50, "fantastic")).toBe("Apprentice");
      expect(personaName(56, "fantastic")).toBe("Cave Explorer");
      expect(personaName(49, "classic")).toBe("Job Offerer");
      expect(personaName(48, "fantastic")).toBe("Cartographer");
      // (the tests run without a pack: Classic)
      expect(sethLine(2)).toContain("Seth Squirm grins at you.");
      setPackManifest({ id: "fantastic", files: [] });
      expect(sethLine(2)).toContain("Scholar grins at you.");
      expect(sethLine(2)).not.toContain("Seth");
    });

    it("renames the people in the old game's texts in Fantastic Islands only", () => {
      const quest = TEXTS.find((t) => t.includes("Skull Miser"))!;
      expect(quest).toBeDefined();
      expect(personaText(quest, "classic")).toBe(quest);
      expect(personaText(quest, "fantastic")).toBe(quest.replace("Skull Miser", "Collector"));
      expect(applyPersonaTexts(["Skull Miser"])).toBe(0);
      setPackManifest({ id: "fantastic", files: [] });
      const copy = ["the Skull Miser", "Seth Squirm", "nothing"];
      expect(applyPersonaTexts(copy)).toBe(2);
      expect(copy).toEqual(["the Collector", "Scholar", "nothing"]);
    });

    it("shows the new people, with their names, in the showcase of Fantastic Islands only", () => {
      const fantastic = generateShowcase("fantastic").showcase!;
      expect(fantastic.personas.map((p) => p.persona).sort((a, b) => a - b)).toEqual(personaItems("fantastic"));
      expect(fantastic.personas.map((p) => p.persona)).toEqual(expect.arrayContaining([GENERIC_4_PERSONA, GENERIC_5_PERSONA]));
      expect(generateShowcase("classic").showcase!.personas.map((p) => p.persona)).not.toContain(GENERIC_4_PERSONA);
      setPackManifest({ id: "fantastic", files: [] });
      const at = fantastic.personas.find((p) => p.persona === 82)!;
      expect(showcaseLabelAt(fantastic, at.x, at.y)).toBe("Person 82: Collector");
    });

    it("has the villagers say many more lines than Classic's twenty", () => {
      expect(LORE.villager).toHaveLength(20);
      expect(LORE[VILLAGER_POOL_FANTASTIC]!.length).toBe(20 + FANTASTIC_VILLAGER_LINES.length);
      expect(FANTASTIC_VILLAGER_LINES.length).toBeGreaterThanOrEqual(40);
      expect(new Set(LORE[VILLAGER_POOL_FANTASTIC]).size).toBe(LORE[VILLAGER_POOL_FANTASTIC]!.length);
      expect(loreLine(VILLAGER_POOL_FANTASTIC, 25)).toBe(FANTASTIC_VILLAGER_LINES[5]);
    });

    describe("in the towns", () => {
      const towns = (ruleset: "classic" | "fantastic") => {
        const out: { content: MapContent; key: string }[] = [];
        for (const seed of ["birch-reach-493", "pearl-wood-803", "ue-a", "ue-b", "onyx-peak-786"]) {
          const world = new World(seed, "small", "default", ruleset);
          for (const poi of world.allPois().filter((p) => p.kind === "town")) {
            const map = generateInterior(world, poi);
            out.push({ content: buildMapContent(world, poi, map), key: map.key });
          }
        }
        return out;
      };
      const people = (content: MapContent) => content.actions.filter((a) => typeof a.params.persona === "number");

      it("stands three to five people in every town of Fantastic Islands, the sellers among them, each on a cell of its own", () => {
        const all = towns("fantastic");
        expect(all.length).toBeGreaterThan(4);
        for (const { content, key } of all) {
          const n = people(content).length;
          expect(n, key).toBeGreaterThanOrEqual(3);
          // (a start town has the Collector besides: the rules may put more than five there, never fewer than they did)
          expect(n, key).toBeLessThanOrEqual(6);
          expect(new Set(people(content).map((a) => `${a.x},${a.y}`)).size, key).toBe(n);
          for (const a of people(content)) expect(personaOf(Number(a.params.persona), "fantastic"), `${key} ${a.uid}`).toBeDefined();
        }
        // the new villagers do stand there
        const kinds = new Set(all.flatMap(({ content }) => people(content).map((a) => Number(a.params.persona))));
        expect([...kinds]).toEqual(expect.arrayContaining([GENERIC_4_PERSONA, GENERIC_5_PERSONA]));
      });

      it("never stands two people of the same model in one town of Fantastic Islands (the user, 1.3.17)", () => {
        const all = towns("fantastic");
        for (const { content, key } of all) {
          const models = people(content).map((a) => personaModelId(Number(a.params.persona)));
          expect(new Set(models).size, `${key}: ${models.join(",")}`).toBe(models.length);
          expect(people(content).every((a) => Number(a.params.persona) > 0), key).toBe(true);
        }
      });

      it("lets the villagers of Fantastic Islands talk from the larger pool, and leaves Classic's towns without the new people", () => {
        for (const { content } of towns("fantastic")) {
          for (const a of people(content).filter((p) => p.kind === "lore" && p.params.pool !== "town")) expect(a.params.pool).toBe(VILLAGER_POOL_FANTASTIC);
        }
        for (const { content, key } of towns("classic")) {
          for (const a of people(content)) {
            expect([GENERIC_4_PERSONA, GENERIC_5_PERSONA], key).not.toContain(a.params.persona);
            expect(a.params.pool, key).not.toBe(VILLAGER_POOL_FANTASTIC);
          }
        }
      });
    });
  });
});
