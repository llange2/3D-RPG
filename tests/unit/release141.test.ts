import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { EMIT_CELLS, MONSTER_EMITTERS, MONSTER_STRIKES, STATIC_LUNGE } from "../../src/render/monsterEmitters";
import { MonsterEffects, STATIC_REACH_SHARE } from "../../src/render/monsterEffects";

/** 11. 12. 2026 (release 1.4.1): the changes to the effects of Fantastic Islands' monsters that the user asked for after 1.4.0, and the audit of the installer's tools. */
describe("release 1.4.1", () => {
  it("takes the blinking off the Ghost, keeps its clouds", () => {
    const emitters = MONSTER_EMITTERS[28]!;
    expect(emitters.some((e) => e.style === "glint")).toBe(false);
    expect(emitters.some((e) => e.style === "cloud")).toBe(true);
  });

  it("lets the red light of the Eradicator Unit follow the bend of its visor", () => {
    const sweep = MONSTER_EMITTERS[69]!.find((e) => e.style === "sweep")!;
    const from = sweep.at as { z: number };
    const to = sweep.to!;
    const via = sweep.via!;
    // (the visor bulges: its middle lies in front of both ends, on the parabola z = 0.996 - 1.01 x squared measured on the model)
    expect(via.z!).toBeGreaterThan(from.z + 0.05);
    expect(via.z!).toBeGreaterThan(to.z! + 0.05);
    for (const s of [from as { x: number; z: number }, via as { x: number; z: number }, to as { x: number; z: number }]) expect(s.z).toBeGreaterThanOrEqual(0.996 - 1.01 * s.x * s.x);
  });

  it("gives the Frost Sorcerer half as many glints that come and go at half the speed", () => {
    for (const e of MONSTER_EMITTERS[66]!.filter((x) => x.style === "glint")) {
      expect(e.rate).toBeLessThanOrEqual(2);
      expect(e.life).toBeGreaterThanOrEqual(1.4);
    }
  });

  it("lets the Silver Dragon breathe snowflakes only, at half the size", () => {
    const s = MONSTER_STRIKES[33]!.find((x) => x.k === "stream");
    expect(s && s.k === "stream" ? s.cells : null).toEqual([EMIT_CELLS.snowflake]);
    expect(s && s.k === "stream" ? [s.size0, s.size1] : null).toEqual([0.075, 0.225]);
  });

  it("keeps the smoke of the Tallow Husk and takes its flame away", () => {
    const candle = MONSTER_EMITTERS[6]!.find((e) => e.style === "candle")!;
    expect(candle.smokeOnly).toBe(true);
  });

  it("makes the Demon Shield come and go without turning", () => {
    const lunges = MONSTER_STRIKES[67]!.filter((s) => s.k === "lunge");
    expect(lunges.length).toBe(1);
    for (const s of lunges) expect(s.k === "lunge" && s.spins).toBeFalsy();
  });

  it("sends every static monster of Fantastic Islands at the party and back, unless its table has a lunge", () => {
    expect(STATIC_LUNGE.seconds).toBeLessThanOrEqual(1.1);
    const lunge = vi.fn();
    const monsters = { isStatic: (uid: string) => uid !== "clip", lunge, anchor: () => null, spotWorld: () => null };
    const fx = new MonsterEffects(monsters as never, { rand: () => 0.5, shown: true, spawn: () => {} } as never, () => null, () => true);
    fx.strike("a", 5);
    // (a static monster comes only half of the way the table says)
    expect(lunge).toHaveBeenCalledWith("a", STATIC_LUNGE.seconds, STATIC_LUNGE.reach * STATIC_REACH_SHARE, STATIC_LUNGE.gap, 0, 0.2);
    expect(STATIC_REACH_SHARE).toBe(0.5);
    // (a monster with a clip plays it instead, and one whose table has a lunge of its own is not sent twice)
    lunge.mockClear();
    fx.strike("clip", 5);
    expect(lunge).not.toHaveBeenCalled();
    fx.strike("b", 7);
    expect(lunge).toHaveBeenCalledTimes(1);
  });

  it("does nothing for Classic", () => {
    const lunge = vi.fn();
    const fx = new MonsterEffects({ isStatic: () => true, lunge } as never, { rand: () => 0.5, shown: true, spawn: () => {} } as never, () => null, () => false);
    fx.strike("a", 5);
    expect(lunge).not.toHaveBeenCalled();
  });

  it("is the 1.4.1 of the installer", () => {
    const pkg = JSON.parse(readFileSync(new URL("../../installer/package.json", import.meta.url), "utf8")) as { version: string; overrides: Record<string, string> };
    // (the installer's version moves on with every release: `release142.test.ts` holds the current one)
    expect(pkg.version).toMatch(/^1\.4\.\d+$/);
    // (the overrides that take the audit's findings out of the installer's build tools: `npm audit` reports 0 in installer/ and game/)
    expect(Object.keys(pkg.overrides).sort()).toEqual(["@electron/asar", "minimatch", "rimraf", "tar"]);
  });
});
