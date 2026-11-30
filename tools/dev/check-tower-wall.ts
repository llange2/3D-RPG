/**
 * Browser check of a broken wall in a tower (1.3.4: "the wall jumps back when it is broken"): stands in front of a wall that can be broken, takes a picture, breaks it, and takes the
 * same picture again, plus one from the side along the wall. The broken piece must stand where the whole wall stood.
 *
 * Usage: GAME_URL=http://localhost:<port>/ npx tsx tools/dev/check-tower-wall.ts <screenshot folder> [flat|floor|full] [place id] [seed]
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import puppeteer from "puppeteer-core";

const base = process.env.GAME_URL ?? "http://localhost:5174/";
const outDir = process.argv[2] ?? "tower-wall-shots";
const environment = process.argv[3] ?? "full";
const PLACE = process.argv[4] ?? "p:4:0:143";
const SEED = process.argv[5] ?? "cedar-peak-198";
mkdirSync(outDir, { recursive: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true,
  protocolTimeout: 240000,
  args: ["--window-size=1280,720", "--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-webgl", "--autoplay-policy=no-user-gesture-required"],
  defaultViewport: { width: 1280, height: 720 },
});
try {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument((v: string) => localStorage.setItem("mm3-seed-rpg:settings:v1", v), JSON.stringify({ environment }));
  const evalJs = <T>(code: string) => page.evaluate(code) as Promise<T>;
  const shot = (name: string) => page.screenshot({ path: join(outDir, `${environment}-${name}.png`) });
  await page.goto(`${base}?autostart=1&seed=${SEED}&size=default&dungeons=default`, { waitUntil: "load", timeout: 60000 });
  await page.waitForFunction("window.__game !== undefined", { timeout: 60000 });
  await sleep(5000);
  await evalJs(`(async () => { await __game.enter(${JSON.stringify(PLACE)}); })()`);
  await sleep(3000);
  const found = await evalJs<{ wall: { x: number; y: number; uid: string; axis: string }; x: number; y: number; facing: string } | null>(`(() => {
    const rt = __game.game.interior;
    const dirs = [[0, -1, "N"], [1, 0, "E"], [0, 1, "S"], [-1, 0, "W"]];
    for (const wall of rt.content.actions.filter((a) => a.kind === "breakable_wall")) {
      for (const [dx, dy, f] of dirs) {
        const x = wall.x + dx;
        const y = wall.y + dy;
        // stand on the side that is open, looking at the wall; the cell behind the wall must be open too (it is a passage)
        const bx = wall.x - dx;
        const by = wall.y - dy;
        if (rt.map.cells[y * rt.map.width + x] !== 1 || rt.map.cells[by * rt.map.width + bx] !== 1) continue;
        const facing = { N: "S", E: "W", S: "N", W: "E" }[f];
        return { wall: { x: wall.x, y: wall.y, uid: wall.uid, axis: wall.params.axis }, x, y, facing };
      }
    }
    return null;
  })()`);
  // SIDE=1 stands on the other side of the wall (the wall must be seen where its face stood from both of them)
  if (found && process.env.SIDE === "1") {
    // the party stands at the wall's other neighbour and looks back the way it was looking
    found.x = found.wall.x - (found.x - found.wall.x);
    found.y = found.wall.y - (found.y - found.wall.y);
    found.facing = { N: "S", E: "W", S: "N", W: "E" }[found.facing]!;
  }
  console.log("wall", JSON.stringify(found));
  if (!found) throw new Error("no wall with open cells on both sides");
  await evalJs(`__game.teleport(${found.x}, ${found.y}, "${found.facing}")`);
  await sleep(1500);
  await shot("1-before");
  await evalJs(`(() => { const g = __game.game; __game.state.broken.add(${JSON.stringify(found.wall.uid)}); g.interior.map.cells[${found.wall.y} * g.interior.map.width + ${found.wall.x}] = 1; const w = ${JSON.stringify(found.wall.uid)}; __game.state.broken.add(w + "@${found.x},${found.y}"); g.interiorView.wallBroken(w, { x: ${found.x}, y: ${found.y} }); })()`);
  await sleep(2000);
  await shot("2-after");
  // from the side, one cell along the wall, looking along it
  const side = found.facing === "N" || found.facing === "S" ? "E" : "N";
  await evalJs(`__game.teleport(${found.x}, ${found.y}, "${side}")`);
  await sleep(1200);
  await shot("3-side");
} finally {
  await browser.close();
}
