import { existsSync } from "node:fs";
import { MONSTER_EMITTERS } from "../../src/render/monsterEmitters";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { FLAME_FOOT, FLAME_FRAMES, FLAME_GRID, FX_FILES } from "../../src/render/fxSheets";
import { MONSTER_AURAS, auraKinds } from "../../src/render/monsterFx";

const ROOT = join(import.meta.dirname, "..", "..");
const PACK_SOURCE = join(ROOT, "tools", "assets", "sources-packs", "fantastic", "assets", FX_FILES.flame);
const CLASSIC = join(ROOT, "public", "assets", FX_FILES.flame);
const CELL = 256;

/** The alpha of frame `k` of the sheet, 0 to 1 per pixel. */
function frameAlpha(raw: Buffer, width: number, k: number): Float32Array {
  const out = new Float32Array(CELL * CELL);
  const col = k % FLAME_GRID;
  const row = Math.floor(k / FLAME_GRID);
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) out[y * CELL + x] = raw[((row * CELL + y) * width + col * CELL + x) * 4 + 3]! / 255;
  }
  return out;
}

const meanDifference = (a: Float32Array, b: Float32Array): number => {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i]! - b[i]!);
  return sum / a.length;
};

describe("effects: the flame flipbook of Fantastic Islands", () => {
  it("counts its frames like the sheet is laid out", () => {
    expect(FLAME_GRID * FLAME_GRID).toBe(FLAME_FRAMES);
    expect(FLAME_FOOT).toBeGreaterThan(0);
    expect(FLAME_FOOT).toBeLessThan(0.5);
  });

  it("is a picture of the pack, never of Classic (a pack only brings what differs, and nothing burns in Classic)", () => {
    expect(existsSync(PACK_SOURCE)).toBe(true);
    expect(existsSync(CLASSIC)).toBe(false);
  });

  it("has the size and the straight alpha the code counts on", async () => {
    const meta = await sharp(PACK_SOURCE).metadata();
    expect([meta.width, meta.height]).toEqual([FLAME_GRID * CELL, FLAME_GRID * CELL]);
    expect(meta.hasAlpha).toBe(true);
  });

  it("loops without a jump: the last frame leads into the first as smoothly as every frame leads into the next", async () => {
    const { data, info } = await sharp(PACK_SOURCE).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const frames = Array.from({ length: FLAME_FRAMES }, (_, k) => frameAlpha(data, info.width, k));
    const steps = frames.map((f, k) => meanDifference(f, frames[(k + 1) % FLAME_FRAMES]!));
    const wrap = steps[FLAME_FRAMES - 1]!;
    const others = steps.slice(0, FLAME_FRAMES - 1);
    const typical = others.reduce((s, v) => s + v, 0) / others.length;
    // (a frame-to-frame step of this flame is about 0.02; a cut in the loop would be several times that)
    expect(wrap).toBeLessThan(typical * 1.5);
    expect(Math.max(...others)).toBeLessThan(typical * 2);
  });

  it("keeps every frame's flame inside its cell (nothing at the border, so that no cut edge shows)", async () => {
    const { data, info } = await sharp(PACK_SOURCE).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let k = 0; k < FLAME_FRAMES; k++) {
      const f = frameAlpha(data, info.width, k);
      let rim = 0;
      for (let i = 0; i < CELL; i++) rim = Math.max(rim, f[i]!, f[(CELL - 1) * CELL + i]!, f[i * CELL]!, f[i * CELL + CELL - 1]!);
      expect(rim, `frame ${k}`).toBeLessThan(0.1);
    }
  });
});

describe("effects: which monsters burn", () => {
  it("lets the Blaze Elemental (id 26) burn with the flipbook in Fantastic Islands, and the Fire Stalker not at all in Classic", () => {
    // (1.4.0: the fire stands on the floor round its feet, made by `MONSTER_EMITTERS` and no longer a flame aura that rises over the body)
    expect(auraKinds(26, "fantastic")).not.toContain("flame");
    expect(MONSTER_EMITTERS[26]!.some((e) => e.style === "fire")).toBe(true);
    expect(auraKinds(26, "classic")).not.toContain("flame");
    expect(MONSTER_AURAS[26]).toBeUndefined();
  });
});
