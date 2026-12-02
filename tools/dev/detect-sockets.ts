/**
 * Reads the weapon and shield models (`wpn_*` of the registry), finds their standard axes and grip points with `src/data/equipment-detect.ts` and prints them next to the hand-made figures of
 * `equipment-sockets.ts`. With --write the result goes to `src/data/equipment-geometry.json` (the file the grip editor's auto position and `tests/unit/equipment-geometry.test.ts` read).
 * Usage: npx tsx tools/dev/detect-sockets.ts [--write]
 */
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { detectSocket, type DetectedSocket } from "../../src/data/equipment-detect";
import { readPoints } from "./model-points";
import { KINDS } from "../../src/data/equipment-sockets";

const roots = ["public/assets/models-original", "public/assets-packs/fantastic/models-original"];

const out: Record<string, DetectedSocket> = {};
for (const root of roots) {
  for (const file of readdirSync(root).filter((f) => f.startsWith("wpn_") && f.endsWith(".glb"))) {
    const key = file.slice(0, -4);
    const kind = KINDS[key];
    if (!kind) {
      console.log(`${key}: no socket (add one to equipment-sockets.ts)`);
      continue;
    }
    const found = detectSocket(await readPoints(join(root, file)), kind);
    out[key] = found;
    const f = (v: readonly number[]): string => `[${v.join(", ")}]`;
    console.log(`${key.padEnd(18)} ${kind.padEnd(7)} grip ${f(found.grip).padEnd(20)} tip ${f(found.tip).padEnd(12)} width ${f(found.width).padEnd(12)} (kind by hand)`);
  }
}
if (process.argv.includes("--write")) {
  const sorted = Object.fromEntries(Object.entries(out).sort((a, b) => a[0].localeCompare(b[0])));
  writeFileSync(new URL("../../src/data/equipment-geometry.json", import.meta.url), JSON.stringify(sorted, null, 2).replace(/\[\s+(-?[\d.e+-]+(?:,\s+-?[\d.e+-]+)*)\s+\]/g, (_m, l: string) => `[${l.replace(/,\s+/g, ", ")}]`) + "\n");
  console.log(`written: ${Object.keys(sorted).length} items`);
}
