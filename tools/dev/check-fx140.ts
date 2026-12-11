/**
 * Looks at the effects of Fantastic Islands' monsters (1.4.0, `render/monsterEmitters.ts`) in the debug showcase: each monster is put in front of the party (like `check-new-monsters.ts`), and pictures are taken
 * while it stands and, with STRIKE=1, while it strikes (the blow of the game, `MonsterEffects.strike`: attack clip, lunge, clouds, streams).
 *
 * Usage: GAME_URL=http://localhost:<port>/ IDS=26,94 [NOFX=1] [STRIKE=1] [DIST=3] [SHOTS=4] [GAP=250] [WAIT=1500] [MARK=1] [ENV=flat|floor|full] npx tsx tools/dev/check-fx140.ts <outDir>
 * MARK=1 puts a small marker at every point of the monster's emitters and strikes (`Spot`), so that a point can be set right. DX moves the monster sideways, DY lifts the camera's view (units).
 * The pictures of one monster are laid side by side in `<outDir>/fx_<id>.png`.
 */
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
import sharp from "sharp";

const outDir = process.argv[2];
if (!outDir) throw new Error("usage: check-fx140 <outDir>");
mkdirSync(outDir, { recursive: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const step = (text: string): void => { if (process.env.TRACE) appendFileSync(process.env.TRACE, `${new Date().toISOString().slice(11, 19)} ${text}\n`); };
const ids = (process.env.IDS ?? "26").split(",").map(Number);
const dist = Number(process.env.DIST ?? 3);
const shots = Number(process.env.SHOTS ?? 4);
const gap = Number(process.env.GAP ?? 250);

const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true,
  args: ["--window-size=1280,720", "--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-webgl"],
  defaultViewport: { width: 1280, height: 720 },
});
try {
  const page = await browser.newPage();
  const problems: string[] = [];
  page.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warn") && !m.text().includes("AudioContext")) problems.push(`${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => problems.push(`pageerror: ${String(e)}`));
  await page.evaluateOnNewDocument((v: string) => localStorage.setItem("mm3-seed-rpg:settings:v1", v), JSON.stringify({ environment: process.env.ENV ?? "flat", pack: "fantastic" }));
  await page.goto(`${process.env.GAME_URL ?? "http://localhost:5173/"}?seed=test&autostart=1&pack=fantastic`, { waitUntil: "load" });
  await page.waitForFunction("window.__game && window.__game.state", { timeout: 90000 });
  step("booted");
  await page.waitForFunction("window.__game.game.internals.interior", { timeout: 120000 });
  step("interior");
  await sleep(5000);
  await page.evaluate(`(async () => { await __game.leave(); await __game.enter("showcase"); })()`);
  step("showcase entered");
  await sleep(7000);
  // the hall is dark and its monsters stand in rows that hide each other: clear them and show one at a time in front of the party, the hall lit as by day (BRIGHT=0 leaves it dark)
  await page.evaluate(`(() => { __game.game.internals.monsters.clear(); __game.game.internals.monsters.showcase = true; if (${process.env.BRIGHT !== "0"}) __game.scene.lights.forEach((l) => { l.intensity = Math.max(l.intensity, 1.6); }); })()`);
  // NOFX=1 stops the effects of the monsters (`MonsterEffects.tick`): what is still to be seen is the model itself
  if (process.env.NOFX === "1") await page.evaluate(`(() => { __game.game.internals.monsterFx.tick = () => {}; })()`);
  // EVAL="<js>" runs a script in the page first (an async function body, `__game` at hand): to try a table entry against the old one
  if (process.env.EVAL) await page.evaluate(`(async () => { ${process.env.EVAL} })()`);
  for (const id of ids) {
    // the monster stands one cell (3 units) in front of the party's eyes, as in the fight (DIST); its floor is the interior's own (`standLift`)
    await page.evaluate(
      `(async () => { const g = __game.game.internals; const c = __game.camera; const f = { x: Math.sin(c.rotation.y), z: Math.cos(c.rotation.y) }; const s = { x: f.z, z: -f.x };
        await g.monsters.add("m", ${id}, c.position.x + f.x * ${dist} + s.x * ${process.env.DX ?? 0}, 0, c.position.z + f.z * ${dist} + s.z * ${process.env.DX ?? 0}); })()`,
    );
    await sleep(Number(process.env.WAIT ?? 1500));
    if (process.env.MARK === "1") {
      await page.evaluate(
        `(async () => {
          const mod = await import("/src/render/monsterEmitters.ts");
          const g = __game.game.internals;
          const spots = [];
          const add = (s) => { if (s && typeof s === "object" && ("joint" in s || "x" in s || "y" in s || "z" in s)) spots.push(s); };
          for (const e of mod.MONSTER_EMITTERS[${id}] ?? []) { if (Array.isArray(e.at)) e.at.forEach(add); else if (e.at !== "feet" && e.at !== "skin") add(e.at); add(e.to); }
          for (const s of mod.MONSTER_STRIKES[${id}] ?? []) { if (s.from) (Array.isArray(s.from) ? s.from : [s.from]).forEach(add); if (s.at) s.at.forEach(add); }
          const { MeshBuilder, StandardMaterial, Color3 } = window.__bjs;
          window.__marks = (window.__marks ?? []);
          window.__marks.forEach((m) => m.dispose());
          window.__marks = [];
          spots.forEach((s, i) => { const m = MeshBuilder.CreateSphere("mark" + i, { diameter: 0.07 }, __game.scene); const mat = new StandardMaterial("mm" + i, __game.scene); mat.emissiveColor = new Color3(0, 1, 0.2); mat.disableLighting = true; m.material = mat; m.renderingGroupId = 1; window.__marks.push(m); });
          window.__markSpots = spots;
          g.monsters.__markTick = () => {};
          __game.scene.onBeforeRenderObservable.add(() => { window.__markSpots.forEach((s, i) => { const p = g.monsters.spotWorld("m", s); if (p) window.__marks[i].position.set(p.x, p.y, p.z); }); });
        })()`,
      );
    }
    if (process.env.FULL === "1") await page.screenshot({ path: join(outDir, `fx_${id}_full.png`) });
    const pickText = (JSON.parse(process.env.PICKS ?? "{}") as Record<string, string>)[String(id)] ?? process.env.PICK;
    if (pickText) {
      // PICK="x,y;x,y" (or PICKS='{"21":"x,y;x,y"}' for several monsters): pixels of the full picture; prints the points of the monster's surface under them in its model units (x to its left, y up, z forward, from the model's origin)
      const spots = JSON.parse(
        (await page.evaluate(
          `(() => { const g = __game.game.internals; const v = g.monsters.views.get("m"); const sc = __game.scene; const out = [];
            const sin = Math.sin(v.holder.rotation.y), cos = Math.cos(v.holder.rotation.y), s = v.holder.scaling.x;
            for (const px of ${JSON.stringify(pickText.split(";"))}) { const [x, y] = px.split(",").map(Number); const hit = sc.pick(x, y, (m) => m.isDescendantOf(v.holder) && !/:(right|left):/.test(m.name));
              if (!hit || !hit.hit) { out.push({ px, hit: false }); continue; }
              const p = hit.pickedPoint; const dx = p.x - v.holder.position.x, dz = p.z - v.holder.position.z;
              out.push({ px, x: +((dx * cos - dz * sin) / s).toFixed(3), y: +((p.y - v.holder.position.y) / s).toFixed(3), z: +((dx * sin + dz * cos) / s).toFixed(3) }); }
            return JSON.stringify(out); })()`,
        )) as string,
      );
      console.log(id, JSON.stringify(spots));
      // JOINT=head,rhand: where the joints of the skeleton are, in the same model units (a point on a joint is the offset between the two)
      for (const j of (process.env.JOINT ?? "").split(",").filter(Boolean)) {
        console.log(id, "joint", j, await page.evaluate(`(() => { const m = __game.game.internals.monsters; const v = m.views.get("m"); const p = m.spotWorld("m", { joint: ${JSON.stringify(j)} }); if (!p) return "none";
          const dx = p.x - v.holder.position.x, dz = p.z - v.holder.position.z, sin = Math.sin(v.holder.rotation.y), cos = Math.cos(v.holder.rotation.y), s = v.holder.scaling.x;
          return JSON.stringify({ x: +((dx * cos - dz * sin) / s).toFixed(3), y: +((p.y - v.holder.position.y) / s).toFixed(3), z: +((dx * sin + dz * cos) / s).toFixed(3) }); })()`));
      }
    }
    const frames: Buffer[] = [];
    if (process.env.STRIKE === "1") {
      for (let b = 0; b < Number(process.env.BLOWS ?? 1); b++) {
        await page.evaluate(`(() => { const g = __game.game; g.monsterBlow ? g.monsterBlow("m", ${id}) : (g.internals.monsters.attack("m"), g.internals.monsterFx.strike("m", ${id})); })()`);
        for (let n = 0; n < shots; n++) {
          const t0 = Date.now();
          frames.push((await page.screenshot({ clip: { x: 240, y: 70, width: 800, height: 560 }, type: "jpeg", quality: 70 })) as Buffer);
          if (process.env.TIMES) console.log(`shot ${n}: ${Date.now() - t0} ms`);
          await sleep(gap);
        }
        await sleep(Number(process.env.REST ?? 600));
      }
    } else {
      for (let n = 0; n < shots; n++) {
        frames.push((await page.screenshot({ clip: { x: 240, y: 70, width: 800, height: 560 } })) as Buffer);
        await sleep(gap);
      }
    }
    const w = Number(process.env.TW ?? 400);
    const h = Math.round(w * 0.7);
    const cols = Math.min(Number(process.env.COLS ?? 4), frames.length);
    const rows = Math.ceil(frames.length / cols);
    const comps = await Promise.all(frames.map(async (f, i) => ({ input: await sharp(f).resize(w, h).png().toBuffer(), left: (i % cols) * w, top: Math.floor(i / cols) * h })));
    const file = join(outDir, `fx_${id}${process.env.TAG ? `_${process.env.TAG}` : ""}.png`);
    await sharp({ create: { width: cols * w, height: rows * h, channels: 3, background: "#222" } }).composite(comps).png().toFile(file);
    console.log("wrote", file);
    await page.evaluate(`__game.game.internals.monsters.remove("m")`);
  }
  console.log(problems.length ? problems.slice(0, 30).join("\n") : "no errors or warnings logged");
} finally {
  await browser.close();
}
