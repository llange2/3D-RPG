/**
 * bug_fix_88, point 3: the loading screen of a new world no longer stands at 0 % while the rewards of the world are measured (ten to forty seconds). Starts a game through the title screen like a
 * player and writes the percentage on the loading screen every 100 ms as `<ms since the click>: <percent>`, then the longest time the number stood still.
 *
 * Usage: GAME_URL=http://localhost:<port>/ tsx tools/dev/check-new-world-progress.ts [size]      (default size default; needs a dev server and Chrome)
 */
import puppeteer from "puppeteer-core";

const size = process.argv[2] ?? "default";
const base = process.env.GAME_URL ?? "http://localhost:5173/";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true,
  args: ["--window-size=1280,720", "--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-webgl"],
  defaultViewport: { width: 1280, height: 720 },
});
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("[pageerror]", (e as Error).message));
  await page.goto(`${base}?seed=progress-check`, { waitUntil: "load", timeout: 120000 });
  await page.waitForSelector(".title .btn");
  const click = (text: string) => page.evaluate(`(() => { const b = [...document.querySelectorAll(".title .btn")].find((e) => e.textContent.trim() === ${JSON.stringify(text)}); if (b) b.click(); return !!b; })()`);
  await click("New game");
  await sleep(300);
  await click(size[0]!.toUpperCase() + size.slice(1));
  // the observer runs in the page (the work of the world blocks the page's own timers only between the steps, `setInterval` still gets its turns)
  await page.evaluate(`(() => {
    window.__seen = [];
    const t0 = performance.now();
    const read = () => { const p = document.querySelector(".loading .percent"); const up = document.querySelector(".loading")?.classList.contains("on"); window.__seen.push([Math.round(performance.now() - t0), up ? p?.textContent : "down"]); };
    window.__timer = setInterval(read, 100);
  })()`);
  await click("New game");
  await page.waitForFunction("window.__game && window.__game.state && window.__game.state.at", { timeout: 240000 });
  await page.waitForFunction("!document.querySelector('.loading').classList.contains('on') && !window.__game.game.ui.loading.active", { timeout: 240000 });
  await page.evaluate("clearInterval(window.__timer)");
  const seen = (await page.evaluate("window.__seen")) as [number, string][];
  let last = "";
  let still = 0;
  let longest = { text: "", ms: 0 };
  let since = 0;
  for (const [ms, text] of seen) {
    if (text !== last) {
      if (last !== "" && ms - since > longest.ms) longest = { text: last, ms: ms - since };
      console.log(`${String(ms).padStart(6)} ms: ${text}`);
      last = text;
      since = ms;
    } else still++;
  }
  console.log(`\nthe number stood still at most ${longest.ms} ms (at ${longest.text}); ${seen.length} readings, ${still} unchanged`);
} finally {
  await browser.close();
}
