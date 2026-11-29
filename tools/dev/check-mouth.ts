/**
 * Finds a point on a monster's body in model units (bug_fix_91: where the mouth of the Bog Toad, the Magma Crawler and the Cinder Beetle is, for `ACID_DRIPS` and `BREATH_MOUTHS`). The monster stands in
 * daylight in front of the camera (the model's +z towards the party, +x to the viewer's left, `y` up from the origin of the model). Without PIXELS the picture has a grid of 50 pixel lines with the numbers of its
 * pixels at the edge; with PIXELS="px,py;px,py" (pixels of the picture, read off the grid) a ray goes through each pixel and the first point of the body it meets is printed in model units
 * and marked in the picture.
 *
 * Usage: GAME_URL=http://localhost:<port>/ PACK=fantastic MONSTER=99 [DISTANCE=2.5] [PIXELS="300,200"] [ATTACK=0.4] npx tsx tools/dev/check-mouth.ts <folder> <name>   (needs a dev server and Chrome)
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
import sharp from "sharp";

const base = process.env.GAME_URL ?? "http://localhost:5174/";
const outDir = process.argv[2] ?? "mouth-shots";
const name = process.argv[3] ?? "try";
const monster = Number(process.env.MONSTER ?? "99");
const distance = Number(process.env.DISTANCE ?? "2.6");
const pixels = (process.env.PIXELS ?? "").split(";").filter((v) => v).map((v) => v.split(",").map(Number));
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
    await evalJs(`(() => { __game.game.internals.monsters.loopAttack("m"); })()`);
    await sleep(200);
    await evalJs(`(() => { const g = __game.scene.animationGroups.find((x) => x.name.startsWith("m:") && x.isPlaying && !x.name.includes("Alert")); if (g) { g.pause(); g.goToFrame(g.from + ${process.env.ATTACK} * (g.to - g.from)); } })()`);
  } else {
    await evalJs(`__game.scene.animationGroups.forEach((g) => g.pause())`);
  }
  await sleep(300);
  const clip = { x: 340, y: 60, width: 600, height: 600 };
  const shot = (await page.screenshot({ clip })) as Buffer;
  let svg = "";
  if (pixels.length === 0) {
    for (let g = 0; g <= 600; g += 50) {
      svg += `<line x1="${g}" y1="0" x2="${g}" y2="600" stroke="#ffffff" stroke-opacity="0.25"/><line x1="0" y1="${g}" x2="600" y2="${g}" stroke="#ffffff" stroke-opacity="0.25"/>`;
      svg += `<text x="${g + 2}" y="12" fill="#ffff00" font-size="12">${g}</text><text x="2" y="${g - 2}" fill="#ffff00" font-size="12">${g}</text>`;
    }
  } else {
    for (const [px, py] of pixels as [number, number][]) {
      // (no ray of the engine: its picking code is not part of the bundle; the vertices of the body, skinned, are tested against the line of sight, the nearest one to the camera that lies within 2 cm of it wins)
      const hit = await evalJs<string>(`(() => {
        const scene = __game.scene;
        const engine = scene.getEngine();
        const cam = __game.camera;
        const w = engine.getRenderWidth(), h = engine.getRenderHeight();
        const nx = (${px + clip.x} / window.innerWidth) * 2 - 1, ny = 1 - (${py + clip.y} / window.innerHeight) * 2;
        const t = Math.tan(cam.fov / 2);
        const V = cam.position.constructor;
        const dir = V.TransformNormal(new V(nx * t * (w / h), ny * t, 1), cam.getWorldMatrix()).normalize();
        const o = cam.globalPosition ? cam.globalPosition : cam.position;
        const holder = __game.game.internals.monsters.views.get("m").holder;
        let best = null;
        for (const m of holder.getChildMeshes()) {
          if (m.getTotalVertices() === 0) continue;
          const pos = m.getPositionData(true, true);
          if (!pos) continue;
          const wm = m.computeWorldMatrix(true);
          const q = new V();
          for (let i = 0; i < pos.length; i += 3) {
            V.TransformCoordinatesFromFloatsToRef(pos[i], pos[i + 1], pos[i + 2], wm, q);
            const dx = q.x - o.x, dy = q.y - o.y, dz = q.z - o.z;
            const along = dx * dir.x + dy * dir.y + dz * dir.z;
            if (along <= 0) continue;
            const px2 = dx - dir.x * along, py2 = dy - dir.y * along, pz2 = dz - dir.z * along;
            if (px2 * px2 + py2 * py2 + pz2 * pz2 > 0.0004) continue;
            if (!best || along < best.along) best = { along, x: q.x, y: q.y, z: q.z };
          }
        }
        if (!best) return "no hit";
        const s = holder.scaling.x;
        const dx = best.x - holder.position.x, dy = best.y - holder.position.y, dz = best.z - holder.position.z;
        const tt = holder.rotation.y, sin = Math.sin(tt), cos = Math.cos(tt);
        return JSON.stringify({ x: +((dx * cos - dz * sin) / s).toFixed(3), y: +(dy / s).toFixed(3), z: +((dx * sin + dz * cos) / s).toFixed(3) });
      })()`);
      console.log(`pixel ${px},${py}: model point ${hit}`);
      svg += `<circle cx="${px}" cy="${py}" r="5" fill="none" stroke="#00ff00" stroke-width="2"/>`;
    }
  }
  await sharp(shot)
    .composite([{ input: Buffer.from(`<svg width="600" height="600" xmlns="http://www.w3.org/2000/svg">${svg}</svg>`), left: 0, top: 0 }])
    .png()
    .toFile(join(outDir, `${name}.png`));
} finally {
  await browser.close();
}
