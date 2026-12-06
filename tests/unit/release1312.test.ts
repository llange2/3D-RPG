import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { describe, expect, it } from "vitest";
import { CELL_SIZE } from "../../src/render/interiorMesher";
import { FRAME_PERIOD, GATE_SCALE, INFILL_BACK, LOG_CENTER_X, LOG_INNER_X, OPENING_CENTER_X, WINDOW_DEPTH, WINDOW_FIT, WINDOW_FORWARD, WINDOW_GLASS_GAP, WINDOW_GLASS_Z } from "../../src/render/townWall";
import { BEAM_EXTEND, BEAM_LEFT_END, STRUT_RIGHT } from "../../tools/assets/cut-town-walls";

const root = join(__dirname, "../..");
const json = <T>(...path: string[]): T => JSON.parse(readFileSync(join(root, ...path), "utf-8")) as T;
const sources = join(root, "tools", "assets", "sources-packs", "fantastic", "models");

/** 6. 12. 2026 (release 1.3.12): the half-timbered town wall of Fantastic Islands after the user's third list (gate and doors in the middle, windows half as deep, logs on the corners, the bar of a window). */
describe("release 1.3.12", () => {
  const statics = json<Record<string, { file: string; bounds: number[] }>>("public", "assets-packs", "fantastic", "models.static.original.json");
  const sx = CELL_SIZE / FRAME_PERIOD;

  it("stands a block with the middle of its log on the cell's corner and the middle of its opening on the cell's middle", () => {
    const frame = statics["tw_frame"]!.bounds;
    // the log's outer edge is the frame's right edge, its inner edge is `LOG_INNER_X`: the middle between them is `LOG_CENTER_X`
    expect((LOG_INNER_X + frame[3]!) / 2).toBeCloseTo(LOG_CENTER_X, 3);
    // the block is shifted to the right by `edge` (`townBlockInstances`): the log lies on the corner, the opening on the cell's middle
    const edge = -OPENING_CENTER_X * sx;
    expect(edge + LOG_CENTER_X * sx).toBeCloseTo(CELL_SIZE / 2, 6);
    expect(OPENING_CENTER_X).toBeCloseTo(LOG_CENTER_X - FRAME_PERIOD / 2, 9);
  });

  it("lets the beams of a block end inside the log of its neighbour, round a corner too (the user's sketch fehler3)", () => {
    const frame = statics["tw_frame"]!.bounds;
    const previousLog = LOG_CENTER_X - FRAME_PERIOD;
    // the beam's left end was the rim of the log (-0.4358); it reaches into the log by `BEAM_EXTEND` now, and not past the log's middle
    expect(frame[0]!).toBeCloseTo(BEAM_LEFT_END - BEAM_EXTEND, 2);
    expect(frame[0]!).toBeGreaterThan(previousLog);
    // the log is about 0.045 wide on each side of its middle at the depth of the beam: the end is covered
    expect(frame[0]!).toBeLessThan(previousLog + 0.045 - 0.01);
    // the frame's width as a block (log to log) is the file's own width before the beams were trimmed
    expect(frame[3]! - BEAM_LEFT_END).toBeCloseTo(FRAME_PERIOD, 4);
    // the source of the pack has the same frame
    expect(existsSync(join(sources, "Town_Wall_Frame.glb"))).toBe(true);
  });

  it("gives the gate 90 % of its size, and the windows half the depth with the glass in front of the plaster", () => {
    expect(GATE_SCALE).toBe(0.9);
    expect(WINDOW_DEPTH).toBe(0.5);
    const window = statics["tw_window"]!.bounds;
    const k = WINDOW_FIT / (window[3]! - window[0]!);
    const glassZ = WINDOW_FORWARD + WINDOW_GLASS_Z * k * sx * WINDOW_DEPTH;
    // the plain infill that the window stands on: its front lies `INFILL_BACK` behind the wall's plane, less half its depth
    const infill = statics["tw_standard"]!.bounds;
    const infillFront = -INFILL_BACK + infill[5]! * sx;
    expect(glassZ).toBeGreaterThanOrEqual(infillFront + WINDOW_GLASS_GAP - 0.005);
    // the window does not stand out of the wall by more than half of what it did (the shutters were 0.85 in front of it)
    const front = WINDOW_FORWARD + window[5]! * k * sx * WINDOW_DEPTH;
    expect(front).toBeLessThan(0.6);
  });

  it("has the same bar in both windows of the block with two windows: the bar of the right one lies in front of the vertical bar, its middle vertex behind it", async () => {
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
    const doc = await io.read(join(sources, "Town_Wall_Windows_2.glb"));
    const prim = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
    const pos = prim.getAttribute("POSITION")!;
    const r = STRUT_RIGHT;
    const p = [0, 0, 0];
    let front = 0;
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, p);
      if (p[0]! < r.x0 || p[0]! > r.x1 || p[1]! < r.y0 || p[1]! > r.y1) continue;
      // no vertex of the bar stands between the back and the front but the ones the repair put there: the middle one is behind the bar, the others in front of the vertical bar (z 0.0068)
      if (Math.abs(p[0]! - r.centreX) <= r.tolerance && Math.abs(p[1]! - r.centreY) <= r.tolerance) expect(p[2]!).toBeLessThan(0);
      else if (p[2]! > 0) {
        front++;
        expect(p[2]!).toBeCloseTo(r.front, 4);
      }
    }
    expect(front).toBeGreaterThan(0);
    expect(r.front).toBeGreaterThan(0.0068);
  });
});
