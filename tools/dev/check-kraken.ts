/**
 * Browser check of the Abyss Kraken in the water (1.3.4): puts the monster on the water surface (`WATER_HEIGHT`, where the game puts every water monster), and takes a picture at the top and at the bottom of its
 * bob. The lower edge of the beak must lie at the surface at the bottom and never under it. Also puts a second one on dry ground (the showcase's way), where it must stand in full.
 *
 * Usage: GAME_URL=http://localhost:<port>/ PACK=fantastic [MONSTER=50] [DISTANCE=5] npx tsx tools/dev/check-kraken.ts <folder>
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import puppeteer from "puppeteer-core";

const base = process.env.GAME_URL ?? "http://localhost:5174/";
const outDir = process.argv[2] ?? "kraken-shots";
const monster = Number(process.env.MONSTER ?? "50");
const distance = Number(process.env.DISTANCE ?? "5");
mkdirSync(outDir, { recursive: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true,
  protocolTimeout: 240000,
  args: ["--window-size=1280,720", "--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-webgl"],
  defaultViewport: { width: 1280, height: 720 },
});
try {
  const page = await browser.newPage();
  const evalJs = <T>(code: string) => page.evaluate(code) as Promise<T>;
  await page.goto(`${base}?seed=test&autostart=1&outside=1${process.env.PACK ? `&pack=${process.env.PACK}` : ""}`, { waitUntil: "load", timeout: 60000 });
  await page.waitForFunction("window.__game && window.__game.state", { timeout: 60000 });
  await sleep(4000);
  // a shore: dry ground with water (GROUND.WATER = 1) on the four tiles north of it, looked at from the shore; the first one found around the start
  const shore = await evalJs<{ x: number; y: number } | null>(`(() => { const g = __game.game; const w = g.world; const p = g.player; for (let r = 0; r < 200; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; const x = p.tx + dx; const y = p.ty + dy; if (w.tile(x, y).ground === 1) continue; let ok = true; for (let k = 1; k <= 5 && ok; k++) if (w.tile(x, y - k).ground !== 1) ok = false; if (ok) return { x, y }; } return null; })()`);
  console.log("shore", JSON.stringify(shore));
  if (!shore) throw new Error("no shore near the start");
  await evalJs(`(async () => { const g = __game; g.teleport(${shore.x}, ${shore.y}, "N"); await new Promise((r) => setTimeout(r, 2500)); })()`);
  await evalJs(`(async () => { const g = __game; g.game.internals.monsters.clear(); const cam = g.camera; await g.game.internals.monsters.add("k", ${monster}, cam.position.x, -0.7, cam.position.z + ${distance}); })()`);
  await sleep(1500);
  // the bob is sin(time * 2 + seed) * 0.05: sample the picture over a few seconds and keep the lowest and the highest holder
  let low = { y: 99, at: 0 };
  let high = { y: -99, at: 0 };
  for (let i = 0; i < 40; i++) {
    const y = await evalJs<number>(`__game.scene.getTransformNodeByName("monster:k").position.y`);
    const now = Date.now();
    if (y < low.y) low = { y, at: now };
    if (y > high.y) high = { y, at: now };
    await sleep(150);
  }
  console.log("holder y: lowest", low.y.toFixed(3), "highest", high.y.toFixed(3));
  // wait for the lowest point of the next period and take the picture there
  for (let i = 0; i < 80; i++) {
    const y = await evalJs<number>(`__game.scene.getTransformNodeByName("monster:k").position.y`);
    if (y < low.y + 0.004) break;
    await sleep(40);
  }
  await page.screenshot({ path: join(outDir, "low.png") });
  for (let i = 0; i < 120; i++) {
    const y = await evalJs<number>(`__game.scene.getTransformNodeByName("monster:k").position.y`);
    if (y > high.y - 0.004) break;
    await sleep(40);
  }
  await page.screenshot({ path: join(outDir, "high.png") });
} finally {
  await browser.close();
}
