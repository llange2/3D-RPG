import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EQUIPMENT_MODELS } from "../../src/data/equipment";
import { detectSocket, type Vec3 } from "../../src/data/equipment-detect";
import { KINDS, SOCKETS } from "../../src/data/equipment-sockets";
import { rotate, slotOf, standardFrame, templateOf } from "../../src/render/grip-auto";
import { readPoints } from "../../tools/dev/model-points";

const near = (a: readonly number[], b: readonly number[], tol = 1e-3): void => a.forEach((v, i) => expect(Math.abs(v - b[i]!), `${a} vs ${b}`).toBeLessThan(tol));

describe("standard axes of the weapons and shields", () => {
  it("every item of the equipment room has a kind and measured axes", () => {
    for (const key of EQUIPMENT_MODELS) {
      expect(KINDS[key], `${key} has no kind in equipment-sockets.ts`).toBeDefined();
      expect(SOCKETS[key], `${key} has no entry in equipment-geometry.json (npm run detect:sockets)`).toBeDefined();
    }
  });

  it("the standard frame turns +y to the tip and +x to the width, and is a proper turn", () => {
    for (const [key, socket] of Object.entries(SOCKETS)) {
      const q = standardFrame(socket);
      expect(Math.hypot(...q), key).toBeCloseTo(1, 6);
      near(rotate(q, [0, 1, 0]), socket.tip);
      near(rotate(q, [1, 0, 0]), socket.width);
    }
  });

  it("the blades of the pack point to -y, those of the old game to +y (what made one grip turn a sword upside down)", () => {
    expect(SOCKETS.wpn_sword3!.tip).toEqual([0, 1, 0]);
    for (const key of ["wpn_dark_sword", "wpn_devil_dagger", "wpn_saphire_sword"]) expect(SOCKETS[key]!.tip, key).toEqual([0, -1, 0]);
  });

  it("a grip handed from one item to another of its kind keeps the item's direction, the fist and the size", () => {
    // a made-up hand pose: any turn will do, the standard frame must carry it over
    const slot = { rotation: [0.6566, 0.4692, -0.2071, 0.553] as const, position: [18.54, 11.36, 17.33] as const, size: 40 };
    for (const [from, a] of Object.entries(SOCKETS)) {
      const template = templateOf({ ...slot, item: from }, a);
      for (const [to, b] of Object.entries(SOCKETS)) {
        if (b.kind !== a.kind) continue;
        const got = slotOf(template, to, b);
        // the tip points the same way in the joint's frame whichever item it is
        near(rotate(got.rotation, b.tip), rotate(slot.rotation, a.tip), 2e-3);
        near(rotate(got.rotation, b.width), rotate(slot.rotation, a.width), 2e-3);
        // and the item's own grip point lies where the other's did
        const palm = (s: typeof slot, k: typeof a): number[] => rotate(s.rotation, k.grip.map((n) => n * s.size) as unknown as Vec3).map((n, i) => n + s.position[i]!);
        near(palm(got as typeof slot, b), palm(slot, a), 0.02);
      }
    }
  });
});

// the file is read off the models; the originals are optional (a build without them keeps the file as it is)
// (the pack first: it replaces sword 1, and the file is the one of Fantastic Islands, the version the grip editor works on)
const originals = ["public/assets-packs/fantastic/models-original", "public/assets/models-original"];
describe("equipment-geometry.json against the models", () => {
  for (const key of Object.keys(KINDS)) {
    const file = originals.map((d) => `${d}/${key}.glb`).find((f) => existsSync(f));
    (file ? it : it.skip)(`${key} is as the model says (npm run detect:sockets)`, async () => {
      const found = detectSocket(await readPoints(file!), KINDS[key]!);
      expect(SOCKETS[key]).toEqual({ kind: KINDS[key], ...found });
    });
  }
});
