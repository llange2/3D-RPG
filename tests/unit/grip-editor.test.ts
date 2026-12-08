import { existsSync, readFileSync } from "node:fs";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { describe, expect, it } from "vitest";
import { EQUIPMENT_MODELS } from "../../src/data/equipment";
import { BUILTIN_GRIPS, SOCKETS } from "../../src/data/equipment-sockets";
import { initPack, resetPack } from "../../src/assets/pack";
import { formatGripFile, monsterGrips, savedBack, savedLift, savedScale, savedTurn, setMonsterGrips, type MonsterGripFile } from "../../src/data/monster-grips";
import { MONSTERS, monsterIdsOf } from "../../src/data/tables";
import { autoGrip, averageTemplates, rotate, slotOf, templateOf } from "../../src/render/grip-auto";
import { referenceExamples } from "../../src/editor/auto-position";
import { monsterBackOff, monsterLift, monsterScale, monsterTurn, tableMonsterScale } from "../../src/render/monsters";

/**
 * The grip editor (`grip-editor.html`): the file it writes (`src/data/monster-grips.json`), the sockets of the items and the auto position. The editor itself is a page and is looked at
 * in the browser (`tools/dev/check-grip-editor.ts`); what can be wrong in numbers is here.
 */
describe("the grip file", () => {
  const file = monsterGrips();
  const fantastic = new Set(monsterIdsOf("fantastic"));

  it("holds monsters of Fantastic Islands, items of the registry, unit turns and sizes above zero", () => {
    for (const [id, hands] of Object.entries(file.monsters)) {
      expect(fantastic.has(Number(id)), `monster ${id}`).toBe(true);
      for (const [hand, slot] of Object.entries(hands)) {
        expect(["right", "left", "scale", "lift", "back", "turn"]).toContain(hand);
        // (1.3.7: `scale` is the size the monster is drawn at; 1.3.8: `lift`, how far the body stands over its floor)
        if (typeof slot === "number") {
          expect(["scale", "lift", "back", "turn"]).toContain(hand);
          if (hand === "scale") expect(slot, `monster ${id} scale`).toBeGreaterThan(0);
          // (a turn is an angle in degrees, the others are distances: the grip editor saves the turn of the body, 1.3.17)
          expect(Math.abs(slot), `monster ${id} ${hand}`).toBeLessThanOrEqual(hand === "turn" ? 180 : 20);
          continue;
        }
        if (slot === null || slot === undefined) continue;
        expect(Math.hypot(...slot.rotation), `monster ${id} ${hand}`).toBeGreaterThan(0.99);
        expect(Math.hypot(...slot.rotation), `monster ${id} ${hand}`).toBeLessThan(1.01);
        expect(slot.size, `monster ${id} ${hand}`).toBeGreaterThan(0);
        if (slot.item !== undefined) expect(EQUIPMENT_MODELS, `monster ${id} ${hand}`).toContain(slot.item);
      }
    }
  });

  it("is written the way the editor writes it (a diff shows only what changed)", () => {
    // (a checkout with CRLF line ends reads the same file)
    expect(readFileSync(new URL("../../src/data/monster-grips.json", import.meta.url), "utf8").replace(/\r\n/g, "\n")).toBe(formatGripFile(file));
  });

  it("sorts the monsters by id and keeps the number lists on one line", () => {
    const text = formatGripFile({ version: 1, monsters: { "20": { left: null }, "3": { right: { rotation: [0, 0, 0, 1], position: [1.5, 2, 3], size: 40, reference: true } } } });
    expect(text.indexOf('"3"')).toBeLessThan(text.indexOf('"20"'));
    expect(text).toContain('"rotation": [0, 0, 0, 1]');
    expect(text).toContain('"position": [1.5, 2, 3]');
    expect(MONSTERS[3]).toBeDefined();
  });
});

describe("the sockets of the items", () => {
  it("has one for every weapon and shield a monster can hold, so that the auto position knows each", () => {
    for (const key of EQUIPMENT_MODELS) expect(SOCKETS[key], key).toBeDefined();
  });

  it("has a built-in grip whose item is of its kind", () => {
    for (const grips of Object.values(BUILTIN_GRIPS)) for (const [kind, g] of Object.entries(grips)) expect(SOCKETS[g!.item]!.kind, `${g!.from} ${kind}`).toBe(kind);
  });
});

describe("the auto position", () => {
  it("turns a vector the way Babylon's own matrix does", () => {
    const q = new Quaternion(0.7512, 0.6259, 0.1373, 0.1584).normalize();
    const v = new Vector3(0.3, -1.2, 0.7);
    const matrix = Matrix.Compose(new Vector3(1, 1, 1), q, Vector3.Zero());
    const expected = Vector3.TransformCoordinates(v, matrix);
    const got = rotate([q.x, q.y, q.z, q.w], [v.x, v.y, v.z]);
    expect(got[0]).toBeCloseTo(expected.x, 6);
    expect(got[1]).toBeCloseTo(expected.y, 6);
    expect(got[2]).toBeCloseTo(expected.z, 6);
  });

  it("gives the same grip back for the item the template was made from", () => {
    const castleGuard = BUILTIN_GRIPS.right.blade!;
    const slot = autoGrip("wpn_sword2", "right", []);
    expect(slot!.rotation).toEqual(castleGuard.slot.rotation);
    for (let i = 0; i < 3; i++) expect(slot!.position[i]).toBeCloseTo(castleGuard.slot.position[i]!, 1);
    expect(slot!.size).toBe(castleGuard.slot.size);
  });

  it("puts another item of the kind with its grip point on the same palm point", () => {
    const sword2 = BUILTIN_GRIPS.right.blade!.slot;
    const dagger = autoGrip("wpn_devil_dagger", "right", [])!;
    const palm = (slot: typeof sword2, item: string) => templateOf(slot, SOCKETS[item]!).palm;
    const a = palm(sword2, "wpn_sword2");
    const b = palm(dagger, "wpn_devil_dagger");
    for (let i = 0; i < 3; i++) expect(b[i]).toBeCloseTo(a[i]!, 1);
    expect(dagger.item).toBe("wpn_devil_dagger");
  });

  it("answers nothing for an unknown item, or a kind that has no built-in grip in that hand", () => {
    expect(autoGrip("wpn_unknown", "right", [])).toBeNull();
    expect(autoGrip("wpn_shield2", "right", [])).toBeNull();
    expect(autoGrip("wpn_sword2", "right", [], false)).toBeNull();
  });

  it("prefers a reference example of the item to the built-in grip, and of the kind to the built-in", () => {
    const mine = { item: "wpn_sword3", slot: { item: "wpn_sword3", rotation: [0, 0, 0, 1] as const, position: [1, 2, 3] as const, size: 50 } };
    const same = autoGrip("wpn_sword3", "right", [mine])!;
    expect(same.rotation).toEqual([0, 0, 0, 1]);
    expect(same.position).toEqual([1, 2, 3]);
    expect(same.size).toBe(50);
    const kind = autoGrip("wpn_sword1", "right", [mine])!;
    expect(kind.rotation).toEqual([0, 0, 0, 1]);
    expect(kind.size).toBe(50);
  });

  it("averages turns on the same side of the sphere (q and -q are one turn)", () => {
    const t = (r: [number, number, number, number]) => ({ rotation: r, palm: [0, 0, 0] as const, size: 40 });
    const mean = averageTemplates([t([0, 0, 0, 1]), t([0, 0, 0, -1])]);
    expect(Math.abs(mean.rotation[3])).toBeCloseTo(1, 4);
    const mid = averageTemplates([t([0, 0, 0, 1]), t([0, Math.sin(Math.PI / 8), 0, Math.cos(Math.PI / 8)])]);
    expect(mid.rotation[1]).toBeCloseTo(Math.sin(Math.PI / 16), 3);
  });

  it("takes reference examples of the same hand and rig family only, with an item named", () => {
    const slot = (reference: boolean, item?: string) => ({ ...(item ? { item } : {}), rotation: [0, 0, 0, 1] as const, position: [0, 0, 0] as const, size: 40, ...(reference ? { reference: true } : {}) });
    const saved: MonsterGripFile = {
      version: 1,
      monsters: {
        // 8 has a Mixamo rig, 49 (the Ninja) one of the old skeletons (53, the Orc Warrior, has a Mixamo rig since 1.3.6)
        "8": { right: slot(true, "wpn_sword2"), left: slot(true, "wpn_shield2") },
        "49": { right: slot(true, "wpn_sword1") },
        "3": { right: slot(false, "wpn_sword3") },
        "12": { right: slot(true) },
      },
    };
    expect(referenceExamples(saved, "right", true).map((e) => e.item)).toEqual(["wpn_sword2"]);
    expect(referenceExamples(saved, "right", false).map((e) => e.item)).toEqual(["wpn_sword1"]);
    expect(referenceExamples(saved, "left", true).map((e) => e.item)).toEqual(["wpn_shield2"]);
    expect(slotOf({ rotation: [0, 0, 0, 1], palm: [0, 6, 0], size: 40 }, "wpn_stick", SOCKETS.wpn_stick!).position).toEqual([0, 6, 0]);
  });
});

/** 1.3.7: the editor sets the size of a monster; the file keeps it as `scale` and the renderer prefers it to the table (Fantastic Islands only). */
describe("the size of a monster in the grip file", () => {
  const original = monsterGrips();
  const withScale: MonsterGripFile = { version: 1, monsters: { "29": { right: null, left: null, scale: 3.1 }, "33": { scale: 5 } } };

  it("is written with the hands and read back", () => {
    expect(JSON.parse(formatGripFile(withScale)).monsters["33"]).toEqual({ scale: 5 });
    setMonsterGrips(withScale);
    try {
      expect(savedScale(29)).toBe(3.1);
      expect(savedScale(33)).toBe(5);
      expect(savedScale(30)).toBeUndefined();
    } finally {
      setMonsterGrips(original);
    }
  });

  it("wins over the table in Fantastic Islands and is never read by Classic", async () => {
    setMonsterGrips(withScale);
    try {
      expect(monsterScale(29, 2.6)).toBe(tableMonsterScale(29, 2.6));
      await initPack("fantastic", async () => new Response(JSON.stringify({ id: "fantastic", files: [], names: {} })));
      expect(monsterScale(29, 2.6)).toBe(3.1);
      expect(monsterScale(31, 1.4)).toBe(tableMonsterScale(31, 1.4));
    } finally {
      resetPack();
      setMonsterGrips(original);
    }
  });

  it("keeps the table's factors in the default (the Ninja is 15 % bigger in Fantastic Islands)", async () => {
    expect(tableMonsterScale(49, 1)).toBe(1);
    await initPack("fantastic", async () => new Response(JSON.stringify({ id: "fantastic", files: [], names: {} })));
    try {
      expect(tableMonsterScale(49, 1)).toBeCloseTo(1.15, 5);
    } finally {
      resetPack();
    }
  });
});

/** 1.3.8: the editor sets how high a monster stands over its floor; the file keeps it as `lift`, relative to the floor and to the monster's size, and the renderer adds it (Fantastic Islands only). */
describe("the height of a monster over its floor in the grip file", () => {
  const original = monsterGrips();
  const withLift: MonsterGripFile = { version: 1, monsters: { "50": { lift: -0.4 }, "93": { right: null, left: null, scale: 2, lift: 0.25 } } };

  it("is written with the rest and read back", () => {
    expect(JSON.parse(formatGripFile(withLift)).monsters["50"]).toEqual({ lift: -0.4 });
    setMonsterGrips(withLift);
    try {
      expect(savedLift(50)).toBe(-0.4);
      expect(savedLift(93)).toBe(0.25);
      expect(savedLift(22)).toBeUndefined();
    } finally {
      setMonsterGrips(original);
    }
  });

  it("is relative to the size (it follows a resize) and is never read by Classic", async () => {
    setMonsterGrips(withLift);
    try {
      expect(monsterLift(93, 2)).toBe(0);
      await initPack("fantastic", async () => new Response(JSON.stringify({ id: "fantastic", files: [], names: {} })));
      expect(monsterLift(93, 2)).toBeCloseTo(0.5, 6);
      expect(monsterLift(93, 4)).toBeCloseTo(1, 6);
      expect(monsterLift(50, 3)).toBeCloseTo(-1.2, 6);
      expect(monsterLift(22, 3)).toBe(0);
    } finally {
      resetPack();
      setMonsterGrips(original);
    }
  });

  it("is checked by the editor's save route", () => {
    const config = readFileSync(new URL("../../vite.config.ts", import.meta.url), "utf8");
    expect(config).toContain('k === "lift"');
    expect(config).toContain('k === "back"');
    expect(config).toContain('k === "turn"');
  });

  it("has a floor of the editor for every kind of monster: the dungeon's, the spaceship's and the water's picture exist", () => {
    for (const file of ["tex_dungeon_floor", "tex_cyber_floor", "tex_water"]) expect(existsSync(new URL(`../../public/assets/tex/${file}.webp`, import.meta.url)), file).toBe(true);
  });
});

/** 1.3.8: a monster pushed back from its cell in the editor keeps it: `back` in the file, read by the renderer before the table's `BACK_OFF` (Fantastic Islands only). */
describe("how far a monster stands behind its cell in the grip file", () => {
  const original = monsterGrips();
  const withBack: MonsterGripFile = { version: 1, monsters: { "93": { back: 1.5 }, "94": { back: 0 }, "22": { back: 0.4 } } };

  it("is written and read back, and replaces the table's number (0 too), in Fantastic Islands only", async () => {
    expect(JSON.parse(formatGripFile(withBack)).monsters["93"]).toEqual({ back: 1.5 });
    setMonsterGrips(withBack);
    try {
      expect(savedBack(93)).toBe(1.5);
      expect(savedBack(50)).toBeUndefined();
      expect(monsterBackOff(93)).toBe(0.8);
      await initPack("fantastic", async () => new Response(JSON.stringify({ id: "fantastic", files: [], names: {} })));
      expect(monsterBackOff(93)).toBe(1.5);
      expect(monsterBackOff(94)).toBe(0);
      expect(monsterBackOff(22)).toBe(0.4);
      expect(monsterBackOff(50)).toBeUndefined();
    } finally {
      resetPack();
      setMonsterGrips(original);
    }
  });
});

/** 1.3.17: the turn the user gave a monster in the editor (so that it looks at the party) is saved as `turn` in degrees and drawn by the renderer (Fantastic Islands only). */
describe("how far a monster is turned away from the party in the grip file", () => {
  const original = monsterGrips();
  const withTurn: MonsterGripFile = { version: 1, monsters: { "50": { turn: -35.5 } } };

  it("is written and read back, and only counts in Fantastic Islands", async () => {
    expect(JSON.parse(formatGripFile(withTurn)).monsters["50"]).toEqual({ turn: -35.5 });
    setMonsterGrips(withTurn);
    try {
      expect(savedTurn(50)).toBe(-35.5);
      expect(savedTurn(22)).toBeUndefined();
      expect(monsterTurn(50)).toBe(0);
      await initPack("fantastic", async () => new Response(JSON.stringify({ id: "fantastic", files: [], names: {} })));
      expect(monsterTurn(50)).toBeCloseTo((-35.5 * Math.PI) / 180, 9);
      expect(monsterTurn(22)).toBe(0);
    } finally {
      resetPack();
      setMonsterGrips(original);
    }
  });
});
