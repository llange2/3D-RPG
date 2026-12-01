/**
 * Tunes how a monster holds its weapon or shield (bug_fix_91): takes the item of one hand (`m:<hand>:*` meshes, as the game puts it) and turns, shifts and scales it about the palm of the hand joint,
 * the turns and shifts in the screen's frame (x to the right, y up, z away from the camera, centimetres), then takes a picture of the monster. Several variants (separated by `;`, each
 * `rx,ry,rz:sx,sy,sz:factor`, degrees and centimetres, the factor multiplies the item's scale) come out one per row; PHASES gives the columns: `alert` is the idle pose, `attack:0.2,0.5,0.8` the
 * attack clip stopped at those shares of its length (a weapon that cuts through the body shows there). The printed quaternion, position (centimetres of the old rig, as `MIXAMO_GRIP` holds them) and
 * scale are the numbers for a `grips` entry of `data/monster-models.ts`.
 *
 * Usage: GAME_URL=http://localhost:<port>/ PACK=fantastic MONSTER=8 HAND=left VARIANTS="0,0,0:0,0,0:1;0,90,0:0,0,0:1" PHASES="alert;attack:0.3,0.6" npx tsx tools/dev/check-grip.ts <folder> <name>
 * (needs a dev server and Chrome; DISTANCE is the monster's distance from the camera, default 4.2, TILE the size of a picture, default 420, YAW turns the camera's view of the monster in degrees)
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
import sharp from "sharp";

const base = process.env.GAME_URL ?? "http://localhost:5174/";
const outDir = process.argv[2] ?? "grip-shots";
const name = process.argv[3] ?? "try";
const hand = process.env.HAND ?? "right";
const monster = Number(process.env.MONSTER ?? "8");
const distance = Number(process.env.DISTANCE ?? "4.2");
const tile = Number(process.env.TILE ?? "420");
const variants = (process.env.VARIANTS ?? "0,0,0:0,0,0:1").split(";").filter((v) => v).map((v) => v.split(":").map((t) => t.split(",").map(Number)));
const phases = (process.env.PHASES ?? "alert").split(";").filter((v) => v);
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
  // the item's meshes and their start transforms (the way the game puts them), kept so that every variant starts from them
  const found = await evalJs<string>(`(() => {
    const items = __game.scene.meshes.filter((m) => m.name.startsWith("m:${hand}:") && m.getTotalVertices() > 0);
    window.__items = items.map((m) => ({ m, q: m.rotationQuaternion.clone(), p: m.position.clone(), s: m.scaling.clone() }));
    return items.length + " meshes of the " + "${hand}" + " hand";
  })()`);
  console.log(found);
  const tiles: Buffer[] = [];
  const clip = { x: 340, y: 60, width: 600, height: 600 };
  for (const v of variants) {
    const [turn, shift, factor] = v as [number[], number[], number[]];
    // four numbers in front of the first colon (`qx,qy,qz,qw:px,py,pz:scale`) are an explicit grip as `grips` of `data/monster-models.ts` holds it, independent of the pose the clip is in
    const explicit = turn.length === 4;
    const result = explicit
      ? await evalJs<string>(`(() => { for (const it of window.__items) { it.m.rotationQuaternion.copyFrom(new it.q.constructor(${turn.join(",")})); it.m.position.copyFrom(new it.p.constructor(${shift.map((n) => n * 0.01).join(",")})); it.m.scaling.setAll(${factor[0] ?? 1}); } return "explicit"; })()`)
      : await evalJs<string>(`(() => {
      const items = window.__items;
      if (!items.length) return "no item";
      const M = items[0].m.getWorldMatrix().constructor;
      const V = items[0].p.constructor;
      const cam = __game.camera.getWorldMatrix();
      const axes = [V.TransformNormal(new V(1, 0, 0), cam).normalize(), V.TransformNormal(new V(0, 1, 0), cam).normalize(), V.TransformNormal(new V(0, 0, 1), cam).normalize()];
      // world up is the screen's up for the level camera
      axes[1] = new V(0, 1, 0);
      const rad = Math.PI / 180;
      const R = M.RotationAxis(axes[0], ${turn[0] ?? 0} * rad).multiply(M.RotationAxis(axes[1], ${turn[1] ?? 0} * rad)).multiply(M.RotationAxis(axes[2], ${turn[2] ?? 0} * rad));
      let out = null;
      for (const it of items) {
        it.m.rotationQuaternion.copyFrom(it.q);
        it.m.position.copyFrom(it.p);
        it.m.scaling.copyFrom(it.s);
        it.m.computeWorldMatrix(true);
        const parent = it.m.parent;
        parent.computeWorldMatrix(true);
        const W = it.m.getWorldMatrix().clone();
        // the pivot: the middle of the palm (6 centimetres along the fingers of the joint), where the hand closes round the item
        const pivot = V.TransformCoordinates(new V(0, 0.06, 0), parent.getWorldMatrix());
        const turned = W.multiply(M.Translation(-pivot.x, -pivot.y, -pivot.z)).multiply(R).multiply(M.Translation(pivot.x, pivot.y, pivot.z));
        const t = turned.getTranslation();
        turned.setTranslation(new V(t.x + (${shift[0] ?? 0} * axes[0].x + ${shift[1] ?? 0} * axes[1].x + ${shift[2] ?? 0} * axes[2].x) * 0.01, t.y + (${shift[0] ?? 0} * axes[0].y + ${shift[1] ?? 0} * axes[1].y + ${shift[2] ?? 0} * axes[2].y) * 0.01, t.z + (${shift[0] ?? 0} * axes[0].z + ${shift[1] ?? 0} * axes[1].z + ${shift[2] ?? 0} * axes[2].z) * 0.01));
        const local = turned.multiply(parent.getWorldMatrix().clone().invert());
        const sc = new V(1, 1, 1);
        const q = new it.q.constructor();
        const pos = new V();
        local.decompose(sc, q, pos);
        it.m.rotationQuaternion.copyFrom(q);
        it.m.position.copyFrom(pos);
        it.m.scaling.setAll(it.s.x * ${factor[0] ?? 1});
        out = { rotation: [q.x, q.y, q.z, q.w].map((n) => Number(n.toFixed(4))), position: [pos.x * 100, pos.y * 100, pos.z * 100].map((n) => Number(n.toFixed(2))), scale: Number(it.m.scaling.x.toFixed(4)) };
      }
      return JSON.stringify(out);
    })()`);
    console.log(v.map((t) => t.join(",")).join(":"), result);
    for (const phase of phases) {
      if (phase.split(":")[0] === "alert") {
        // `alert` is the idle clip at 30 % of its length, `alert:0,0.5,0.9` at those shares (the idle moves the arms, so the shield turns with it)
        for (const f of (phase.split(":")[1] ?? "0.3").split(",").map(Number)) {
          await evalJs(`(() => { const gs = __game.scene.animationGroups.filter((x) => x.name.startsWith("m:")); gs.forEach((g) => g.stop()); const a = gs.find((x) => x.name.includes("Alert")); if (a) { a.start(true); a.pause(); a.goToFrame(a.from + ${f} * (a.to - a.from)); } })()`);
          await sleep(150);
          tiles.push(await sharpTile((await page.screenshot({ clip })) as Buffer));
        }
      } else {
        const fractions = (phase.split(":")[1] ?? "0.5").split(",").map(Number);
        for (const f of fractions) {
          await evalJs(`(() => { __game.game.internals.monsters.loopAttack("m"); })()`);
          await sleep(200);
          await evalJs(`(() => { const g = __game.scene.animationGroups.find((x) => x.name.startsWith("m:") && x.isPlaying && !x.name.includes("Alert")); if (!g) return; g.pause(); g.goToFrame(g.from + ${f} * (g.to - g.from)); })()`);
          await sleep(150);
          tiles.push(await sharpTile((await page.screenshot({ clip })) as Buffer));
        }
      }
    }
  }
  // one pose: the variants side by side, four to a row; several: one row per variant
  const perRow = process.env.COLS ? Number(process.env.COLS) : tiles.length === variants.length ? Math.min(4, tiles.length) : tiles.length / variants.length;
  const rows = Math.ceil(tiles.length / perRow);
  await sharp({ create: { width: perRow * (tile + 2), height: rows * (tile + 2), channels: 3, background: "#222" } })
    .composite(tiles.map((input, i) => ({ input, left: (i % perRow) * (tile + 2), top: Math.floor(i / perRow) * (tile + 2) })))
    .png()
    .toFile(join(outDir, `${name}.png`));
} finally {
  await browser.close();
}

function sharpTile(buf: Buffer): Promise<Buffer> {
  return sharp(buf).resize(tile, tile).png().toBuffer();
}
