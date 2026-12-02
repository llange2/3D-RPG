/**
 * Writes `src/data/monster-grips.json` once from the grips that `data/monster-models.ts` holds for Fantastic Islands (17 monsters), so that the editor starts from what the game shows today.
 * Items are left out (a slot without `item` keeps the monster's own); no slot is a reference example. Usage: npx tsx tools/dev/seed-monster-grips.ts
 */
import { writeFileSync } from "node:fs";
import { FANTASTIC_MONSTER_MODELS, FANTASTIC_REPLACEMENT_MODELS } from "../../src/data/monster-models";
import { formatGripFile, type GripSlot, type HandGrips, type MonsterGripFile } from "../../src/data/monster-grips";

const out: MonsterGripFile = { version: 1, monsters: {} };
for (const [id, model] of Object.entries({ ...FANTASTIC_REPLACEMENT_MODELS, ...FANTASTIC_MONSTER_MODELS })) {
  if (!model.grips) continue;
  const hands: HandGrips = {};
  for (const hand of ["right", "left"] as const) {
    const g = model.grips[hand];
    if (!g) continue;
    // the registry's scale is in the joint's units (metres for the Mixamo rigs), the file's size in centimetres
    const slot: GripSlot = { rotation: [...g.rotation], position: [...g.position], size: Math.round((g.scale ?? 0.4) * 100 * 1000) / 1000 };
    hands[hand] = slot;
  }
  out.monsters[id] = hands;
}
writeFileSync(new URL("../../src/data/monster-grips.json", import.meta.url), formatGripFile(out));
console.log(`${Object.keys(out.monsters).length} monsters`);
