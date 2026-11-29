/**
 * Shows one monster turned about its vertical axis in steps (bug_fix_91): which `rotateY` of `data/monster-models.ts` makes a figure face the party. The monster stands three steps in front of the
 * camera in daylight; every picture is the monster with its holder turned by one of YAWS (degrees, positive turns clockwise seen from above) on top of what the model carries.
 *
 * Usage: GAME_URL=http://localhost:<port>/ PACK=fantastic MONSTER=1 YAWS="0,-45,-90,90" npx tsx tools/dev/check-facing.ts <folder> <name>   (needs a dev server and Chrome)
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
import sharp from "sharp";

const base = process.env.GAME_URL ?? "http://localhost:5174/";
const outDir = process.argv[2] ?? "facing-shots";
const name = process.argv[3] ?? "try";
const monster = Number(process.env.MONSTER ?? "1");
const yaws = (process.env.YAWS ?? "0,90,180,270").split(",").map(Number);
const distance = Number(process.env.DISTANCE ?? "4.2");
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
  await evalJs(`(async () => { const g = __game; g.teleport(${spot.x}, ${spot.y}, "N"); await new Promise((r) => setTimeout(r, 1500)); g.game.internals.monsters.clear(); })()`);
  await evalJs(`(async () => { const g = __game; const cam = g.camera; await g.game.internals.monsters.add("m", ${monster}, cam.position.x, cam.position.y - 1.7, cam.position.z + ${distance}); })()`);
  await sleep(1500);
  if (process.env.ATTACK) {
    // the attack clip stopped at that share of its length (the turn of the attack clips, `ATTACK_TURN`, is what YAWS sets)
    await evalJs(`(() => { __game.game.internals.monsters.loopAttack("m"); })()`);
    await sleep(200);
    await evalJs(`(() => { const g = __game.scene.animationGroups.find((x) => x.name.startsWith("m:") && x.isPlaying && !x.name.includes("Alert")); if (g) { g.pause(); g.goToFrame(g.from + ${process.env.ATTACK} * (g.to - g.from)); } })()`);
  } else {
    await evalJs(`__game.scene.animationGroups.forEach((g) => g.pause())`);
  }
  const tiles: Buffer[] = [];
  for (const yaw of yaws) {
    await evalJs(`(() => { const v = __game.game.internals.monsters.views.get("m"); v.attackTurn = ${yaw} * Math.PI / 180; })()`);
    await sleep(900);
    const shot = (await page.screenshot({ clip: { x: 340, y: 60, width: 600, height: 600 } })) as Buffer;
    tiles.push(await sharp(shot).resize(380, 380).png().toBuffer());
  }
  await sharp({ create: { width: tiles.length * 382, height: 382, channels: 3, background: "#222" } })
    .composite(tiles.map((input, i) => ({ input, left: i * 382, top: 0 })))
    .png()
    .toFile(join(outDir, `${name}.png`));
} finally {
  await browser.close();
}
