import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FANTASTIC_MONSTER_MODELS, FANTASTIC_REPLACEMENT_MODELS, USER_MONSTER_MODELS } from "../../src/data/monster-models";
import { breathMouths } from "../../src/render/breath";
import { FANTASTIC_AURAS, MONSTER_AURAS, SPARKLE_POINTS, ACID_DRIPS, auraKinds } from "../../src/render/monsterFx";

const root = join(__dirname, "../..");
const json = <T>(...path: string[]): T => JSON.parse(readFileSync(join(root, ...path), "utf-8")) as T;

interface Monster {
  file: string;
  animated: boolean;
  scale: number;
  weapon?: string;
  grips?: Record<string, { rotation: number[]; position: number[]; scale?: number }>;
  attackTurn?: number;
  animations?: string[];
}

/** Release 1.3.5 (1. 12. 2026): the Cyclops and the Cyclops King in both versions, the Colossus Crab and the new Hellhound, grips, sizes and effects of Fantastic Islands, the equipment room, the loading screen. */
describe("release 1.3.5", () => {
  const classic = json<Record<string, Monster>>("public", "assets", "models.monsters.original.json");
  const pack = json<Record<string, Monster>>("public", "assets-packs", "fantastic", "models.monsters.original.json");
  const packFiles = json<{ files: string[] }>("public", "assets-packs", "fantastic", "pack.json").files;
  const all = { ...FANTASTIC_REPLACEMENT_MODELS, ...FANTASTIC_MONSTER_MODELS };

  describe("models", () => {
    it("gives both versions the new Cyclops and Cyclops King, with the scales of the old models", () => {
      expect(USER_MONSTER_MODELS[13]).toMatchObject({ file: "new:Cyclops", scale: 1.9 });
      expect(USER_MONSTER_MODELS[82]).toMatchObject({ file: "new:Cyclops_King", scale: 2.1 });
      for (const id of [13, 82]) {
        expect(classic[String(id)]!.animated, `monster ${id}`).toBe(true);
        expect(existsSync(join(root, "public", "assets", classic[String(id)]!.file)), `monster ${id}`).toBe(true);
      }
      expect(existsSync(join(root, "tools", "assets", "sources", "models", "Cyclops.glb"))).toBe(true);
      expect(existsSync(join(root, "tools", "assets", "sources", "models", "Cyclops_King.glb"))).toBe(true);
      // (Fantastic Islands reads Classic's two: the pack has no model of its own for them any more)
      expect(FANTASTIC_REPLACEMENT_MODELS[13]).toBeUndefined();
      expect(pack["13"]).toBeUndefined();
      expect(pack["82"]).toBeUndefined();
      expect(packFiles).not.toContain("models-original/monster_13.glb");
    });

    it("brings the Colossus Crab (a static model) and the Hellhound's new file (a rig with the animals' clips) to the pack only", () => {
      expect(pack["37"]!.animated).toBe(false);
      expect(pack["37"]!.scale).toBe(FANTASTIC_REPLACEMENT_MODELS[37]!.scale);
      expect(classic["37"]!.animated).toBe(false);
      // (the pack's file has the path of Classic's Kudo Crab and is read first; Classic's own file stays)
      expect(readFileSync(join(root, "public", "assets-packs", "fantastic", pack["37"]!.file)).equals(readFileSync(join(root, "public", "assets", classic["37"]!.file)))).toBe(false);
      expect(pack["105"]!.animated).toBe(true);
      for (const clip of ["Walking", "Alert", "Dead", "Left_Slash"]) expect(pack["105"]!.animations, clip).toContain(clip);
      expect(classic["105"]).toBeUndefined();
    });

    it("sizes the monsters as asked (Fantastic Islands only)", () => {
      expect(all[98]!.scale).toBeCloseTo(1.2 * 1.1, 3); // Ash Cultist, 10 % bigger
      expect(all[3]!.scale).toBeCloseTo(1.32 * 1.1, 3); // Black Knight
      expect(all[77]!.scale).toBeCloseTo(1.3 * 1.1, 3); // Curse Witch
      expect(all[116]!.scale).toBeCloseTo(2.34 * 0.8, 3); // Void Horror, 20 % smaller
      // (1.3.7: the Ghoul (29) is the Zombie Fox, an animal with a scale of its own)
      for (const id of [98, 3, 77, 116]) expect(pack[String(id)]!.scale, `monster ${id}`).toBe(all[id]!.scale);
      // (Classic's Black Knight keeps its size)
      expect(classic["3"]!.scale).toBe(2.2);
    });
  });

  describe("weapons and shields", () => {
    it("gives the Black Knight and the Doom Knight the Paladin's sword, the Hypnotist the Prophet's old staff, the Prophet the skull staff", () => {
      expect(pack["3"]!.weapon).toBe("wpn_sword3");
      expect(pack["110"]!.weapon).toBe("wpn_sword3");
      expect(pack["10"]!.weapon).toBe("wpn_stick");
      expect(pack["81"]!.weapon).toBe("wpn_skull_staff");
      // (Classic's knights hold what they held)
      expect(classic["3"]!.weapon).toBeUndefined();
      expect(classic["110"]).toBeUndefined();
      for (const id of [3, 110, 10, 81]) expect(pack[String(id)]!.grips?.right, `monster ${id}`).toBeDefined();
    });

    it("holds the Paladin's sword and shield like the Castle Guard's in Fantastic Islands, and leaves Classic's Paladin alone", () => {
      expect(pack["54"]!.grips?.right?.rotation).toEqual(pack["8"]!.grips!.right!.rotation);
      expect(pack["54"]!.grips?.left?.rotation).toEqual(pack["8"]!.grips!.left!.rotation);
      expect(classic["54"]!.grips).toBeUndefined();
    });

    it("turns the Archer's bow upright in his left fist and the shot 20 degrees back", () => {
      expect(pack["1"]!.attackTurn).toBe(80);
      expect(pack["1"]!.grips?.left).toBeDefined();
      expect(classic["1"]!.grips).toBeUndefined();
    });

    it("has a grip for every weapon of the user's list in the registry", () => {
      // the Castle Guard, the Dragonkin, the Guardian, the Devil and both Minotaurs
      for (const id of [8, 20, 34, 42, 45, 85]) expect(pack[String(id)]!.grips?.right, `monster ${id}`).toBeDefined();
      expect(pack["8"]!.grips?.left).toBeDefined();
      expect(pack["20"]!.grips?.left).toBeDefined();
      // (the Guardian's and the Devil's grips are no longer the Castle Guard's: they were turned over)
      expect(pack["34"]!.grips!.right!.rotation).not.toEqual(pack["8"]!.grips!.right!.rotation);
      expect(pack["42"]!.grips!.right!.rotation).not.toEqual(pack["8"]!.grips!.right!.rotation);
    });
  });

  describe("breath and particles", () => {
    it("lets the Nightmare Steed breathe orange and the Bilge Wyrm green in Fantastic Islands only", () => {
      expect(breathMouths("classic")[14]).toBeUndefined();
      expect(breathMouths("classic")[21]).toBeUndefined();
      const fantastic = breathMouths("fantastic");
      expect(fantastic[14]!.tint![0]).toBeGreaterThan(fantastic[14]!.tint![2]);
      expect(fantastic[14]!.tint![0]).toBeGreaterThan(0.9);
      expect(fantastic[21]!.tint![1]).toBeGreaterThan(fantastic[21]!.tint![0]);
      expect(fantastic[21]!.tint![1]).toBeGreaterThan(fantastic[21]!.tint![2]);
    });

    it("gives the Rime Wolf an ice-blue breath at the height of its head", () => {
      const wolf = breathMouths("fantastic")[97]!;
      expect(wolf.y).toBeGreaterThan(0.8);
      expect(wolf.tint![2]).toBeGreaterThan(wolf.tint![0]);
    });

    it("takes the acid off the Bilge Wyrm and the drops off the Thorn Creeper and the Venom Bloom, in Fantastic Islands only", () => {
      expect(auraKinds(21, "classic")).toEqual(["acid"]);
      expect(auraKinds(21, "fantastic")).toEqual([]);
      for (const id of [95, 102]) expect(auraKinds(id, "fantastic"), `monster ${id}`).toEqual(["bubbles"]);
      expect(MONSTER_AURAS[95]).toEqual(["bubbles"]);
    });

    it("lets the Plague Locust drip slime from the ends of its threads, the jellyfish and the octopus sparkle", () => {
      expect(auraKinds(16, "fantastic")).toEqual(["slimedrip"]);
      expect(auraKinds(16, "classic")).toEqual([]);
      expect(ACID_DRIPS[16]!.length).toBeGreaterThan(1);
      expect(auraKinds(23, "fantastic")).toEqual(["sparkle"]);
      expect(auraKinds(84, "fantastic")).toEqual(["tentacle"]);
      // (the octopus' two feelers, mirror images of each other)
      const points = SPARKLE_POINTS[84]!;
      expect(points.filter((p) => p.x > 0)).toHaveLength(points.filter((p) => p.x < 0).length);
      expect(auraKinds(23, "classic")).toEqual([]);
      expect(auraKinds(84, "classic")).toEqual([]);
      // every change of the table of Fantastic Islands names a monster of the table (since 1.4.0 also the figures only Fantastic Islands has)
      for (const id of Object.keys(FANTASTIC_AURAS).map(Number)) expect(id).toBeLessThan(120);
    });
  });

  describe("the loading screen", () => {
    const css = readFileSync(join(root, "src", "ui", "style.css"), "utf-8");
    const rule = /\.loading img \{[^}]*\}/.exec(css)![0];

    it("always has the full height of the screen and fades its sides into black", () => {
      expect(rule).toContain("height: 100%");
      expect(rule).toContain("width: auto");
      expect(rule).not.toContain("object-fit: cover");
      expect(rule).toContain("mask-image: linear-gradient(to right, transparent");
    });
  });
});
