/**
 * bug_fix_88, point 1: a crystal of quest_8 that is set down, or that lies on the floor after the party has left the place, shows a question mark on the maps and the word "Crystal" in the pointer's text.
 * Sets one down, looks at the small map and the big map (the pointer over the crystal's cell), leaves the place with a second crystal in the backpack (it stays on the floor), comes back and looks again.
 * Needs a dev server (`VITE_FROZEN=1 VITE_PORT=<free port> npx vite --port <free port> --strictPort`).
 *
 * Usage: GAME_URL=http://localhost:<port>/ npx tsx tools/dev/check-bug88.ts <folder> [<seed> <place name>]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
import { buildMapContent } from "../../src/actions";
import { generateInterior } from "../../src/interiors";
import { CELL, FACING_DELTA, type Facing } from "../../src/interiors/types";
import { World } from "../../src/world/world";

const base = process.env.GAME_URL ?? "http://localhost:5191/";
const [outDir = "bug88", seed = "birch-reach-493", name = "Sepulchre of Dunora"] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const world = new World(seed, "default", (process.env.DUNGEONS ?? "default") as never);
const poi = world.allPois().find((p) => p.name.toLowerCase() === name.toLowerCase() || p.id === name);
if (!poi) throw new Error(`no place named ${name}`);
const map = generateInterior(world, poi, 0);
const content = buildMapContent(world, poi, map);
const first = content.actions.find((a) => a.kind === "crystal" && typeof a.params.solution === "string");
if (!first) throw new Error("no crystal paths here");
const [cx, cy] = String(first.params.solution).split(";")[0]!.split(",").map(Number) as [number, number];
const dirs: Facing[] = ["N", "E", "S", "W"];
const stand = dirs.map((f) => ({ f, x: cx - FACING_DELTA[f].dx, y: cy - FACING_DELTA[f].dy })).find((s) => map.cells[s.y * map.width + s.x] === CELL.FLOOR)!;
console.log(`${poi.name}: crystal cell ${cx}/${cy}, the party stands at ${stand.x}/${stand.y} looking ${stand.f}`);

const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true,
  protocolTimeout: 240000,
  args: ["--window-size=1280,720", "--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-webgl", "--autoplay-policy=no-user-gesture-required"],
  defaultViewport: { width: 1280, height: 720 },
});
try {
  const page = await browser.newPage();
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`[pageerror] ${(e as Error).message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/403|Failed to load resource/.test(m.text())) problems.push(`[console ${m.type()}] ${m.text().slice(0, 300)}`);
  });
  await page.goto(`${base}?autostart=1&seed=${seed}&size=default&dungeons=${process.env.DUNGEONS ?? "default"}&outside=1`, { waitUntil: "load", timeout: 60000 });
  await page.waitForFunction("window.__game !== undefined", { timeout: 60000 });
  await sleep(5000);
  const crystalItem = `{ id: "", name: "Crystal", type: "quest_crystal_holder", material: 0, texture: "quest_crystal_holder", value: -1, quest: true, spellId: 0, bonus: {} }`;
  const minimap = async (name: string): Promise<void> => {
    const url = String(await page.evaluate("__game.game.internals.ui.minimap.toDataURL('image/png')"));
    writeFileSync(join(outDir, name), Buffer.from(url.split(",")[1]!, "base64"));
  };
  /** Opens the big map, puts the pointer over a cell next to the party (`dx`, `dy` cells from the middle) and says what the tip says. */
  const bigMap = async (name: string, dx: number, dy: number): Promise<string> => {
    await page.evaluate("__game.state.party.talents.includes('talent_cartographer') || __game.state.party.talents.push('talent_cartographer')");
    // (whatever window is still open goes first: the character screen closes by itself after the right click, a menu would swallow the key)
    await page.evaluate("[...document.querySelectorAll('.btn')].find((b) => /^(Back|Resume|Close)$/i.test((b.textContent ?? '').trim()))?.click()");
    await sleep(500);
    await page.keyboard.press("m");
    await sleep(1500);
    const box = (await page.evaluate(`(() => { const c = document.querySelector('.map-stage canvas:not(.map-marks)'); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`)) as { x: number; y: number; w: number; h: number } | null;
    if (!box) {
      await page.screenshot({ path: join(outDir, "no-map.png") });
      throw new Error(`no map canvas; the page says: ${String(await page.evaluate("document.body.innerText.slice(0, 300)"))}`);
    }
    // the big map opens with 25 cells across, the party in the middle one
    const cell = box.w / 25;
    await page.mouse.move(box.x + box.w / 2 + dx * cell, box.y + box.h / 2 + dy * cell);
    await sleep(600);
    await page.screenshot({ path: join(outDir, name) });
    const tip = String(await page.evaluate("document.querySelector('.map-tip')?.textContent ?? ''"));
    await page.keyboard.press("Escape");
    await sleep(800);
    return tip;
  };

  await page.evaluate(`(async () => { await __game.enter(${JSON.stringify(poi.id)}); })()`);
  await sleep(4500);
  await page.evaluate("__game.game.enc.monsters.splice(0)");
  await page.evaluate(`__game.teleport(${stand.x}, ${stand.y}, ${JSON.stringify(stand.f)})`);
  await sleep(1500);
  await page.evaluate(`(() => { const inv = __game.state.party.characters[0].inventory; inv.slot1 = ${crystalItem}; inv.slot2 = ${crystalItem}; __game.game.refresh(); })()`);

  // set one down with a right click in the character screen
  await page.keyboard.press("c");
  await sleep(1200);
  const slot = await page.$(".slots .slot");
  if (!slot) throw new Error("no slot in the character screen");
  await slot.click({ button: "right" });
  await sleep(1800);
  const flags = String(await page.evaluate("JSON.stringify([...__game.state.opened].filter((k) => k.startsWith('crystal:')))"));
  console.log("set down:", flags);
  await minimap("1-minimap-standing.png");
  const [fx, fy] = [FACING_DELTA[stand.f].dx, FACING_DELTA[stand.f].dy];
  console.log("big map, pointer over the crystal:", JSON.stringify(await bigMap("2-bigmap-standing.png", fx, fy)));

  // leave with the second crystal in the backpack: it stays on the floor where the party stood
  const leaving = page.evaluate("__game.leave()");
  for (let i = 0; i < 6; i++) {
    await sleep(1500);
    const labels = await page.$$eval(".btn", (bs) => bs.map((b) => b.textContent ?? ""));
    const yes = labels.find((l) => ["OK", "Leave", "Yes"].includes(l.trim()));
    if (!yes) break;
    await page.evaluate(`[...document.querySelectorAll('.btn')].find((b) => b.textContent.trim() === ${JSON.stringify(yes.trim())})?.click()`);
  }
  await Promise.race([leaving, sleep(15000)]);
  await sleep(3000);
  console.log("outside, mode:", await page.evaluate("__game.game.mode"));
  await page.evaluate(`(async () => { await __game.enter(${JSON.stringify(poi.id)}); })()`);
  await sleep(4500);
  await page.evaluate("__game.game.enc.monsters.splice(0)");
  await page.evaluate(`__game.teleport(${stand.x}, ${stand.y}, ${JSON.stringify(stand.f)})`);
  await sleep(1500);
  const piles = String(await page.evaluate(`JSON.stringify(Object.entries(__game.state.loot).map(([k, v]) => [k, v.map((p) => ({ x: p.x, y: p.y, items: p.items.map((i) => i.type) }))]))`));
  console.log("loot:", piles);
  // the pile lies on the cell the party stood on; the party steps to a free cell next to it, so that the pointer can rest on the pile
  const side = dirs.map((f) => ({ f, x: stand.x + FACING_DELTA[f].dx, y: stand.y + FACING_DELTA[f].dy })).find((n) => (n.x !== cx || n.y !== cy) && map.cells[n.y * map.width + n.x] === CELL.FLOOR)!;
  await page.evaluate(`__game.teleport(${side.x}, ${side.y}, ${JSON.stringify(side.f)})`);
  await sleep(1500);
  await minimap("3-minimap-after.png");
  console.log("big map, pointer over the pile:", JSON.stringify(await bigMap("4-bigmap-after.png", -FACING_DELTA[side.f].dx, -FACING_DELTA[side.f].dy)));
  console.log("big map, pointer over the crystal that stands:", JSON.stringify(await bigMap("5-bigmap-after-standing.png", cx - side.x, cy - side.y)));
  if (problems.length > 0) console.log("PROBLEMS:\n" + problems.join("\n"));
  console.log("done");
} finally {
  await browser.close();
}
