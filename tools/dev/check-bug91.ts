/**
 * bug_fix_91: looks at the particle changes of the monsters in daylight, close up (Bog Toad 99: one or two green drops a second from the middle of the mouth; Magma Crawler 100: lava drops from the jaw;
 * Cinder Beetle 94: an orange cloud in front of the mouth when it attacks). Each monster stands in front of the camera, then SHOTS pictures `STEP` ms apart (the cloud of the beetle is let out before the
 * first one) are put in a row.
 *
 * Usage: GAME_URL=http://localhost:<port>/ PACK=fantastic IDS=99,100,94 [SHOTS=4] [STEP=400] [DISTANCE=3.4] npx tsx tools/dev/check-bug91.ts <folder>   (needs a dev server and Chrome)
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
import sharp from "sharp";

const base = process.env.GAME_URL ?? "http://localhost:5174/";
const outDir = process.argv[2] ?? "bug91-shots";
const ids = (process.env.IDS ?? "99,100,94").split(",").map(Number);
const shots = Number(process.env.SHOTS ?? 4);
const step = Number(process.env.STEP ?? 400);
const distance = Number(process.env.DISTANCE ?? 3.4);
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
  const spot = await evalJs<{ x: number; y: number }>(
    `(() => { const g = __game.game; const w = g.world; const p = g.player; for (let r = 0; r < 40; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; let ok = true; for (let ky = -2; ky <= 6 && ok; ky++) for (let kx = -2; kx <= 2 && ok; kx++) { const t = w.tile(p.tx + dx + kx, p.ty + dy + ky); if (t.deco !== 0 || t.ground !== w.tile(p.tx, p.ty).ground || t.poiId !== null) ok = false; } if (ok) return { x: p.tx + dx, y: p.ty + dy }; } return { x: p.tx, y: p.ty }; })()`,
  );
  await evalJs(`(async () => { const g = __game; g.teleport(${spot.x}, ${spot.y}, "N"); await new Promise((r) => setTimeout(r, 1500)); })()`);
  for (const id of ids) {
    await evalJs(`(async () => { const g = __game; g.game.internals.monsters.clear(); const cam = g.camera; await g.game.internals.monsters.add("m", ${id}, cam.position.x, cam.position.y - 1.7, cam.position.z + ${distance}); })()`);
    await sleep(1200);
    const tiles: Buffer[] = [];
    for (let i = 0; i < shots; i++) {
      // the beetle's cloud: one at the start of each picture's wait
      if (id === 94) await evalJs(`__game.game.attackCloud("m")`);
      await sleep(step);
      tiles.push(await sharp((await page.screenshot({ clip: { x: 340, y: 60, width: 600, height: 600 } })) as Buffer).resize(380, 380).png().toBuffer());
    }
    await sharp({ create: { width: tiles.length * 382, height: 382, channels: 3, background: "#222" } })
      .composite(tiles.map((input, i) => ({ input, left: i * 382, top: 0 })))
      .png()
      .toFile(join(outDir, `monster-${id}.png`));
  }
} finally {
  await browser.close();
}
