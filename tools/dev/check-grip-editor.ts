/**
 * Opens the grip editor (`grip-editor.html`) in Chrome and takes pictures of it; prints the console errors. With STEPS it also runs the drag maths and the navigation guard.
 *
 * Usage: GAME_URL=http://localhost:<port>/ MONSTER=8 [STEPS=1] npx tsx tools/dev/check-grip-editor.ts <folder>
 */
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import puppeteer from "puppeteer-core";

const base = process.env.GAME_URL ?? "http://localhost:5174/";
const outDir = process.argv[2] ?? "grip-editor-shots";
const monster = process.env.MONSTER ?? "8";
mkdirSync(outDir, { recursive: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true,
  protocolTimeout: 240000,
  args: ["--window-size=1280,760", "--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-webgl"],
  defaultViewport: { width: 1280, height: 760 },
});
try {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warn") errors.push(`${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${(e as Error).message}`));
  await page.goto(`${base}grip-editor.html?monster=${monster}`, { waitUntil: "load", timeout: 60000 });
  try {
    await page.waitForFunction("window.__grip", { timeout: Number(process.env.WAIT ?? 90000) });
  } catch (e) {
    await page.screenshot({ path: join(outDir, "failed.png") });
    console.log(`the editor did not start:\n${errors.join("\n")}`);
    throw e;
  }
  await sleep(2500);
  await page.screenshot({ path: join(outDir, "open.png") });
  console.log("who:", await page.evaluate(`document.getElementById("who").textContent + " | " + document.getElementById("badge").textContent`));
  console.log("states:", await page.evaluate(`JSON.stringify(window.__grip.states.right.item) + " " + JSON.stringify(window.__grip.states.left.item)`));
  if (process.env.ITEM) {
    // puts ITEM into the hand HAND (default right) of the opened monster, as the item list of the editor does, and takes the picture "item.png" (front and side)
    await page.evaluate(`window.__grip.selectItem("${process.env.HAND ?? "right"}", "${process.env.ITEM}")`);
    await sleep(2500);
    await page.screenshot({ path: join(outDir, "item.png") });
    if (process.env.ZOOM) {
      // a close-up of the item (ZOOM = camera distance in metres) and what the first mesh of it measures
      console.log(await page.evaluate(`(() => { const g = window.__grip; const m = g.scene.meshes.find((x) => x.name.startsWith("m:${process.env.HAND ?? "right"}:") && x.parent); const w = m.getBoundingInfo().boundingBox.extendSizeWorld; g.camera.target = m.getAbsolutePosition().clone(); g.camera.radius = ${process.env.ZOOM}; return JSON.stringify({ scaling: m.scaling.x, worldHalfExtent: [w.x, w.y, w.z].map((n) => +n.toFixed(3)), verts: m.getTotalVertices() }); })()`));
      await sleep(400);
      await page.screenshot({ path: join(outDir, "item-zoom.png") });
    }
    await page.evaluate("window.__grip.camera.alpha = 0");
    await sleep(300);
    await page.screenshot({ path: join(outDir, "item-side.png") });
  }
  if (process.env.STEPS) {
    // the drag maths: turn the proxy half a right angle about the world's y axis and see where the item's long axis (its local y) goes in the world
    const result = await page.evaluate(`(() => {
      const g = window.__grip;
      const m = g.scene.meshes.find((x) => x.name.startsWith("m:right:") && x.parent);
      const V = m.position.constructor;
      const Q = m.rotationQuaternion.constructor;
      const axis = () => { m.computeWorldMatrix(true); const w = m.getWorldMatrix(); return V.TransformNormal(new V(0, 1, 0), w).normalize(); };
      const before = axis();
      const posBefore = m.getAbsolutePosition().clone();
      g.applyDrag("rotate", () => { const hand = g.proxy.rotationQuaternion; hand.copyFrom(Q.RotationAxis(new V(0, 1, 0), Math.PI / 4).multiply(hand)); });
      const after = axis();
      const posAfter = m.getAbsolutePosition().clone();
      const angleY = (v) => Math.atan2(v.x, v.z) * 180 / Math.PI;
      return JSON.stringify({ before: [before.x, before.y, before.z].map((n) => +n.toFixed(3)), after: [after.x, after.y, after.z].map((n) => +n.toFixed(3)), turnedDeg: +(angleY(after) - angleY(before)).toFixed(1), moved: +posAfter.subtract(posBefore).length().toFixed(4) });
    })()`);
    console.log("rotate about world y by 45:", result);
    await page.screenshot({ path: join(outDir, "rotated.png") });
  }
  if (process.env.DRAG) {
    // a real mouse drag on the position gizmo's red arrow (DRAG=x,y of its tip, then 60 pixels to the right) and then on its green one, with the numbers before and after
    let [x, y] = process.env.DRAG.split(",").map(Number) as [number, number];
    if (process.env.DRAG === "auto") {
      // the gizmo's centre on the page, then 70 pixels along the red arrow (world +x runs to the left on the screen for the front view)
      const c = await page.evaluate(`(() => { const g = window.__grip; const P = g.proxy.position; const M = g.scene.getTransformMatrix(); const cv = document.getElementById("view"); const r = cv.getBoundingClientRect(); const v = P.constructor.Project(P, M.constructor.Identity(), M, { x: 0, y: 0, width: 1, height: 1 }); return [r.left + v.x * r.width, r.top + v.y * r.height]; })()`);
      [x, y] = [(c as number[])[0]! - 70, (c as number[])[1]!];
    }
    const read = () => page.evaluate(`(() => { const s = window.__grip.states.right; return JSON.stringify({ p: [s.position.x, s.position.y, s.position.z].map((n) => +n.toFixed(2)), dirty: document.getElementById("badge").textContent }); })()`);
    console.log("before drag:", await read());
    await page.mouse.move(x, y);
    await sleep(200);
    await page.mouse.down();
    await sleep(100);
    console.log("while down:", await page.evaluate(`(() => { const g = window.__grip.gizmos.pos; return JSON.stringify({ dragging: g.xGizmo.dragBehavior.dragging }); })()`));
    await page.mouse.move(x + 30, y, { steps: 6 });
    await page.mouse.move(x + 60, y, { steps: 6 });
    await page.mouse.up();
    await sleep(300);
    console.log("after drag:", await read());
    await page.screenshot({ path: join(outDir, "dragged.png") });
  }
  if (process.env.SAVE) {
    // saves the monster with Ctrl+S, reloads the page (the file must come back as it was written), then deletes the entry again: the file ends as it began
    const file = new URL("../../src/data/monster-grips.json", import.meta.url);
    const before = readFileSync(file, "utf8");
    const state = () => page.evaluate(`JSON.stringify({ badge: document.getElementById("badge").textContent, right: window.__grip.states.right, reference: window.__grip.states.right.reference })`);
    await page.evaluate(`(() => { const el = document.getElementById("reference"); el.checked = true; el.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    console.log("marked as reference:", (await state()) as string);
    await page.evaluate("window.__stay = true");
    await page.keyboard.down("Control");
    await page.keyboard.press("s");
    await page.keyboard.up("Control");
    await sleep(3000);
    console.log("page kept (no reload after the save):", await page.evaluate("window.__stay === true"));
    const after = readFileSync(file, "utf8");
    console.log("file changed:", after !== before, "| has monster:", after.includes(`"${monster}": {`), "| reference in file:", after.includes('"reference": true'));
    console.log("badge:", await page.evaluate(`document.getElementById("badge").textContent`), "|", await page.evaluate(`document.getElementById("msg").textContent`));
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction("window.__grip", { timeout: 60000 });
    await sleep(2500);
    console.log("after reload:", (await state()) as string);
    await page.click("#clear");
    await sleep(2500);
    console.log("after clear:", await page.evaluate(`document.getElementById("badge").textContent`), "| file restored:", readFileSync(file, "utf8") === before);
  }
  if (process.env.SIZE) {
    // the monster's size (1.3.7): typed into the number field, the holder follows at once; saved, it comes back after a reload; "Tabelle" and a second save leave nothing of it; the file ends as it began
    const file = new URL("../../src/data/monster-grips.json", import.meta.url);
    const before = readFileSync(file, "utf8");
    const read = () => page.evaluate(`JSON.stringify({ scale: window.__grip.scene.transformNodes.find((n) => n.name.startsWith("monster:"))?.scaling.x, field: document.getElementById("mscale-n").value, hint: document.getElementById("mscale-hint").textContent, badge: document.getElementById("badge").textContent, table: document.getElementById("mscale-table").disabled })`);
    console.log("size before:", await read());
    await page.evaluate(`(() => { const el = document.getElementById("mscale-n"); el.value = "${process.env.SIZE}"; el.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await sleep(500);
    console.log("size typed:", await read());
    await page.screenshot({ path: join(outDir, "size.png") });
    await page.keyboard.down("Control");
    await page.keyboard.press("s");
    await page.keyboard.up("Control");
    await sleep(2500);
    const saved = readFileSync(file, "utf8");
    console.log("file has scale:", new RegExp(`"${monster}": \\{[^}]*?"scale": ${process.env.SIZE}`, "s").test(saved) || saved.includes(`"scale": ${process.env.SIZE}`), "| badge:", await page.evaluate(`document.getElementById("badge").textContent`));
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction("window.__grip", { timeout: 60000 });
    await sleep(2500);
    console.log("after reload:", await read());
    await page.click("#mscale-table");
    await sleep(400);
    console.log("after Tabelle:", await read());
    await page.keyboard.down("Control");
    await page.keyboard.press("s");
    await page.keyboard.up("Control");
    await sleep(2500);
    console.log("scale gone from the file:", !readFileSync(file, "utf8").includes('"scale"'));
    await page.click("#clear");
    await sleep(2500);
    console.log("file restored:", readFileSync(file, "utf8") === before);
  }
  if (process.env.FLOOR) {
    // 1.3.8: the floor of each kind of monster, the height that belongs to one monster only, and the fixed party view. FLOOR = ids, e.g. 50,93,22 (a sea monster, a land monster, a robot)
    const feet = () => page.evaluate(`(() => { const g = window.__grip; const h = g.scene.getTransformNodeByName("monster:m"); const b = h.getHierarchyBoundingVectors(true, (m) => !m.name.startsWith("m:left:") && !m.name.startsWith("m:right:")); return JSON.stringify({ who: document.getElementById("who").textContent, floor: document.getElementById("floor-kind").textContent, holderY: +h.position.y.toFixed(3), lowestPoint: +b.min.y.toFixed(3), lift: document.getElementById("mlift-n").value }); })()`);
    const ids = process.env.FLOOR.split(",");
    for (const id of ids) {
      await page.evaluate(`window.__grip.open(${id})`);
      await sleep(2500);
      console.log("floor:", await feet());
      await page.screenshot({ path: join(outDir, `floor-${id}.png`) });
    }
    // a height set on one monster does not follow to the next one
    await page.evaluate(`window.__grip.open(${ids[0]})`);
    await sleep(2000);
    await page.evaluate(`(() => { const el = document.getElementById("mlift-n"); el.value = "-0.4"; el.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await sleep(300);
    console.log("lifted:", await feet());
    void page.evaluate(`window.__grip.open(${ids[1]})`);
    await sleep(400);
    await page.click("#d-discard");
    await sleep(2500);
    console.log("next monster:", await feet());
    // a turn given to one monster does not follow to the next one (1.3.7: the Bog Toad's turn went to the Bone Dog)
    await page.click("#frame-monster");
    await page.click("#mode-rotate");
    const turn = () => page.evaluate(`(() => { const h = window.__grip.scene.getTransformNodeByName("monster:m"); const q = h.rotationQuaternion; return JSON.stringify({ who: document.getElementById("who").textContent, yawDeg: +(2 * Math.atan2(q.y, q.w) * 180 / Math.PI).toFixed(1), x: +h.position.x.toFixed(2), z: +h.position.z.toFixed(2) }); })()`);
    await page.evaluate(`(() => { const g = window.__grip; const V = g.proxy.position.constructor; const Q = g.proxy.rotationQuaternion.constructor; g.applyDrag("rotate", () => { g.proxy.rotationQuaternion.copyFrom(Q.RotationAxis(new V(0, 1, 0), Math.PI / 2).multiply(g.proxy.rotationQuaternion)); }); })()`);
    console.log("turned:", await turn());
    // (1.3.17: the turn about the vertical axis is saved with the monster, so leaving it unsaved asks; the next one stands at 0)
    void page.evaluate(`window.__grip.open(${ids[2]})`);
    await sleep(400);
    await page.click("#d-discard");
    await sleep(2800);
    console.log("next monster after a turn (must face 0):", await turn());
    // the party view: a switch; on, nothing moves the view
    await page.click("label.switch");
    const view = () => page.evaluate(`JSON.stringify({ on: document.getElementById("party").checked, alpha: +window.__grip.camera.alpha.toFixed(3), beta: +window.__grip.camera.beta.toFixed(3), radius: +window.__grip.camera.radius.toFixed(3), fov: +window.__grip.camera.fov.toFixed(2) })`);
    console.log("party on:", await view());
    await page.mouse.move(640, 380);
    await page.mouse.down();
    await page.mouse.move(760, 300, { steps: 6 });
    await page.mouse.up();
    await page.mouse.wheel({ deltaY: 400 });
    await page.keyboard.press("ArrowUp");
    await sleep(500);
    console.log("party after drag, wheel and a key (must be the same):", await view());
    await page.screenshot({ path: join(outDir, "party.png") });
    await page.click("label.switch");
    await page.mouse.move(640, 380);
    await page.mouse.down();
    await page.mouse.move(760, 300, { steps: 6 });
    await page.mouse.up();
    await sleep(400);
    console.log("party off, after a drag (the view moves):", await view());
  }
  if (process.env.NAV) {
    const who = () => page.evaluate(`document.getElementById("who").textContent + " | " + document.getElementById("badge").textContent + " | " + document.getElementById("count").textContent`);
    // an edit makes the page dirty: the next step asks first
    await page.evaluate(`(() => { const el = document.getElementById("size-n"); el.value = "47"; el.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    console.log("after an edit:", await who());
    await page.keyboard.press("ArrowRight");
    await sleep(500);
    console.log("dialog open:", await page.evaluate(`document.getElementById("dialog").classList.contains("open")`), "| still on:", await who());
    await page.screenshot({ path: join(outDir, "dialog.png") });
    await page.click("#d-cancel");
    await sleep(300);
    console.log("after cancel:", await who());
    await page.keyboard.press("ArrowRight");
    await sleep(300);
    await page.click("#d-discard");
    await sleep(2500);
    console.log("after discard:", await who());
    // the shield of the Castle Guard (8) swapped for a bow
    await page.evaluate(`window.__grip.open(8)`);
    await sleep(2500);
    await page.evaluate(`window.__grip.selectItem("left", "wpn_bow")`);
    await sleep(2000);
    console.log("left bow:", await page.evaluate(`JSON.stringify([window.__grip.states.left.item, window.__grip.scene.meshes.filter((m) => m.name.startsWith("m:left:") && m.isEnabled()).length])`));
    await page.screenshot({ path: join(outDir, "bow.png") });
  }
  console.log(errors.length ?`console problems:\n${errors.join("\n")}` : "no console problems");
} finally {
  await browser.close();
}
