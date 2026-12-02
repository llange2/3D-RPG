/**
 * Runs the equipment buttons of the grip editor (`grip-editor.html`: upload, rename, delete) in Chrome against a dev server: uploads a model as a throw-away item, puts it into the Castle Guard's hand, saves,
 * renames it, deletes it, and checks after each step what the lists, the pack and `monster-grips.json` say. Everything is put back at the end (the grip file from a copy, the item through the delete button).
 *
 * **It changes `src/data/monster-grips.json`, `pack-equipment.json`, the pack and the sources while it runs** (and restores them): do not run it next to somebody's editing.
 *
 * Usage: GAME_URL=http://localhost:<port>/ MODEL=<a .glb file> npx tsx tools/dev/check-grip-equipment.ts <folder for the pictures>
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import puppeteer, { type ElementHandle, type Page } from "puppeteer-core";

const base = process.env.GAME_URL ?? "http://localhost:5174/";
const model = process.env.MODEL ?? ".ignore/equipment/wand2.glb";
const outDir = process.argv[2] ?? "grip-equipment-shots";
mkdirSync(outDir, { recursive: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const GRIPS = "src/data/monster-grips.json";
const backup = join(outDir, "monster-grips.backup.json");
copyFileSync(GRIPS, backup);
const grips = (): Record<string, Record<string, { item?: string } | null>> => (JSON.parse(readFileSync(GRIPS, "utf8")) as { monsters: Record<string, Record<string, { item?: string } | null>> }).monsters;
const items = (): Record<string, unknown> => (JSON.parse(readFileSync("src/data/pack-equipment.json", "utf8")) as { items: Record<string, unknown> }).items;

let failed = 0;
const check = (what: string, ok: boolean): void => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed++;
};

const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true,
  protocolTimeout: 240000,
  args: ["--window-size=1280,760", "--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-webgl"],
  defaultViewport: { width: 1280, height: 760 },
});

async function started(page: Page): Promise<void> {
  await page.waitForFunction("window.__grip", { timeout: 150000 });
  await sleep(1500);
}

try {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${(e as Error).message}`));
  await page.goto(`${base}grip-editor.html?monster=8`, { waitUntil: "load", timeout: 60000 });
  await started(page);
  check("built-in items cannot be renamed or deleted", (await page.evaluate(`document.getElementById("eq-rename").disabled && document.getElementById("eq-delete").disabled`)) === true);

  // upload through the dialog
  await page.click("#eq-upload");
  await ((await page.$("#eq-file")) as ElementHandle<HTMLInputElement>).uploadFile(model);
  await page.evaluate(`document.getElementById("eq-file").dispatchEvent(new Event("change"))`);
  await page.$eval("#eq-name", (el) => ((el as HTMLInputElement).value = "tmp wand"));
  await page.screenshot({ path: join(outDir, "1-upload-dialog.png") });
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 180000 }), page.click("#eq-ok")]);
  await started(page);
  check("the upload added the item to pack-equipment.json", "wpn_tmp_wand" in items());
  check("the page came back with the item in the hand", (await page.evaluate(`window.__grip.states.right.item`)) === "wpn_tmp_wand");
  check("the item can be renamed now", (await page.evaluate(`!document.getElementById("eq-rename").disabled`)) === true);
  await page.screenshot({ path: join(outDir, "2-after-upload.png") });

  // saved with the item, renamed, the grip follows
  await page.click("#save");
  await sleep(800);
  check("the saved grip names the item", grips()["8"]?.right?.item === "wpn_tmp_wand");
  await page.click("#eq-rename");
  await page.$eval("#eq-name", (el) => ((el as HTMLInputElement).value = "tmp stab"));
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 180000 }), page.click("#eq-ok")]);
  await started(page);
  check("the rename is in the list", "wpn_tmp_stab" in items() && !("wpn_tmp_wand" in items()));
  check("the saved grip follows the new name", grips()["8"]?.right?.item === "wpn_tmp_stab");
  check("the new item is in the hand", (await page.evaluate(`window.__grip.states.right.item`)) === "wpn_tmp_stab");
  check("a name that is taken is refused", await (async () => {
    await page.click("#eq-rename");
    await page.$eval("#eq-name", (el) => ((el as HTMLInputElement).value = "axe"));
    await page.click("#eq-ok");
    await sleep(1500);
    const text = (await page.$eval("#eq-error", (el) => el.textContent)) ?? "";
    await page.click("#eq-cancel");
    return text.includes("schon");
  })());

  // delete: the dialog names the monster, the grip goes
  await page.click("#eq-delete");
  const text = (await page.$eval("#eq-text", (el) => el.textContent)) ?? "";
  check("the delete dialog names the monster that holds it", text.includes("Castle Guard (8)"));
  await page.screenshot({ path: join(outDir, "3-delete-dialog.png") });
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 180000 }), page.click("#eq-ok")]);
  await started(page);
  check("the item is gone from the list", !("wpn_tmp_stab" in items()));
  check("the grip that named it is gone", grips()["8"]?.right === undefined);
  check("its files are gone", !existsSync("tools/assets/sources-packs/fantastic/models/tmp_stab.glb") && !existsSync("public/assets-packs/fantastic/models-original/wpn_tmp_stab.glb"));
  console.log(errors.length ? `console errors:\n${errors.join("\n")}` : "no console problems");
} finally {
  await browser.close();
  copyFileSync(backup, GRIPS);
}
console.log(failed ? `${failed} FAILED` : "all ok");
process.exit(failed ? 1 : 0);
