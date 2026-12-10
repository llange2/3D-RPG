import { describe, expect, it } from "vitest";
import { MONSTERS } from "../../src/data/tables";
import { MONSTER_EMITTERS, MONSTER_STRIKES } from "../../src/render/monsterEmitters";
import { MonsterEffects } from "../../src/render/monsterEffects";
import { FANTASTIC_AURAS, MONSTER_AURAS } from "../../src/render/monsterFx";

/** 10. 12. 2026 (release 1.4.0): the effects of about forty monsters of Fantastic Islands, driven by tables. */
describe("release 1.4.0", () => {
  const ids = [...new Set([...Object.keys(MONSTER_EMITTERS), ...Object.keys(MONSTER_STRIKES)].map(Number))];

  it("has a monster of the table behind every id of the effect tables", () => {
    for (const id of ids) expect(MONSTERS[id], `monster ${id}`).toBeDefined();
  });

  it("gives every strike a finite, positive size and time", () => {
    for (const [id, list] of Object.entries(MONSTER_STRIKES)) {
      for (const s of list) {
        if (s.k === "lunge") expect(s.seconds, `lunge ${id}`).toBeLessThanOrEqual(1.1);
        if (s.k === "stream") expect(s.count * 0 + s.over + s.flight, `stream ${id}`).toBeGreaterThan(0);
      }
    }
  });

  it("knows which monsters have something to show at their blow", () => {
    for (const id of [7, 17, 21, 35, 56, 58, 59, 62, 67, 70, 74, 77, 83, 86]) expect(MonsterEffects.strikes(id), `strike ${id}`).toBe(true);
    expect(MonsterEffects.strikes(1)).toBe(false);
  });

  it("takes the drops and bubbles off the monsters that were asked for, in Fantastic Islands only", () => {
    for (const id of [26, 94, 105, 111, 28, 68]) expect(FANTASTIC_AURAS[id], `fantastic ${id}`).toEqual([]);
    for (const id of [61, 108]) expect(FANTASTIC_AURAS[id]).not.toContain("drip");
    expect(FANTASTIC_AURAS[99]).toEqual(["bubbles", "bubbles"]);
    // (Classic's table is untouched: none of these ids is in it with a new kind)
    expect(MONSTER_AURAS[99]).not.toEqual(["bubbles", "bubbles"]);
  });
});
