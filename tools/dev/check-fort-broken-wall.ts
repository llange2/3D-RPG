/**
 * Browser check of the broken wall of a tower (the castle wall's stone, `blk_fort_wall_broken`, 1.3.2: the broken half of the user's `Towerwall_and_broken_wall.glb`): takes the party to the brittle
 * wall of a tower, breaks it and takes pictures from the room, from along the wall, from the pocket and from inside the wall's cell. The slab must stand flush with the walls beside it, with its hole
 * open to the room and no gap or step at its sides.
 *
 * Usage: GAME_URL=http://localhost:<port>/ npx tsx tools/dev/check-fort-broken-wall.ts <screenshot folder> [flat|floor|full] [seed] [place name] [x,y,F]
 *   (default: the wall at 38/17 of the Tower of Silura in birch-reach-493, the party stands east of it in the room and looks west)
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
import { World } from "../../src/world/world";

const base = process.env.GAME_URL ?? "http://localhost:5174/";
const [outDir = "fort-broken-shots", environment = "full", seed = "birch-reach-493", name = "Tower of Silura", at = "39,17,W"] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const world = new World(seed, "default", "default");
const poi = world.allPois().find((p) => p.name.toLowerCase() === name.toLowerCase() || p.id === name);
if (!poi) throw new Error(`no place named ${name}`);
const [sx, sy, face] = at.split(",") as [string, string, string];
const FACING: Record<string, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const [dx, dy] = FACING[face!]!;
const x = Number(sx);
const y = Number(sy);
const opposite = { N: "S", S: "N", E: "W", W: "E" } as Record<string, string>;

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
    if ((m.type() === "error" || m.type() === "warn") && !/403|Failed to load resource/.test(m.text())) problems.push(`[console ${m.type()}] ${m.text().slice(0, 300)}`);
  });
  await page.evaluateOnNewDocument((v: string) => localStorage.setItem("mm3-seed-rpg:settings:v1", v), JSON.stringify({ environment }));
  const evalJs = <T>(code: string) => page.evaluate(code) as Promise<T>;
  const shot = (n: string) => page.screenshot({ path: join(outDir, `${environment}-${n}.png`) });
  const press = (label: string) => evalJs<boolean>(`(() => { const b = [...document.querySelectorAll("button")].find((e) => e.textContent.trim() === ${JSON.stringify(label)}); if (b) b.click(); return !!b; })()`);
  await page.goto(`${base}?autostart=1&seed=${seed}&size=default&dungeons=default&outside=1`, { waitUntil: "load", timeout: 60000 });
  await page.waitForFunction("window.__game !== undefined", { timeout: 60000 });
  await sleep(5000);
  await evalJs(`(async () => { await __game.enter(${JSON.stringify(poi.id)}); })()`);
  await sleep(4500);
  await evalJs(`__game.teleport(${x}, ${y}, "${face}")`);
  await sleep(1500);
  await shot("0-before");
  await evalJs(`__game.state.party.talents.push("talent_perceptive")`);
  await page.keyboard.press("w");
  await sleep(1000);
  await press("Yes");
  await sleep(2500);
  await shot("1-front");
  // along the wall, two cells to each side, looking at the wall's column
  const side = [-dy, dx] as const;
  const sideFace = (sx2: number, sy2: number) => (sx2 === 1 ? "E" : sx2 === -1 ? "W" : sy2 === 1 ? "S" : "N");
  for (const sign of [1, -1]) {
    const px = x + side[0] * sign * 2;
    const py = y + side[1] * sign * 2;
    await evalJs(`__game.teleport(${px}, ${py}, "${sideFace(-side[0] * sign, -side[1] * sign)}")`);
    await sleep(1000);
    await shot(`2-side-${sign}`);
  }
  // from the pocket, looking back at the room
  await evalJs(`__game.teleport(${x + dx * 2}, ${y + dy * 2}, "${opposite[face!]}")`);
  await sleep(1000);
  await shot("3-from-pocket");
  // in the wall's cell
  await evalJs(`__game.teleport(${x + dx}, ${y + dy}, "${face}")`);
  await sleep(1000);
  await shot("4-in-wall");
  if (problems.length > 0) console.log("PROBLEMS:\n" + problems.join("\n"));
} finally {
  await browser.close();
}
console.log("done");
