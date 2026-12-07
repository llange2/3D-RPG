/**
 * Pre-processing of the half-timbered town wall of Fantastic Islands (1.3.10, 6. 12. 2026, the user's files `.ignore/Town_Walls`).
 *
 * The wall is built from a frame (`frame.glb`: a round log on the right, a beam on top and one below, so that pieces stand side by side with one log between two of them) and an
 * infill that sits in it. The user delivers the infills as whole blocks with a frame of their own (`*_unprocessed.glb`); only the inside must stay, cut the way the user cut `cracked_1.glb`.
 * This tool does that once and writes the files the pack builds from (`tools/assets/sources-packs/fantastic/models/Town_Wall_*.glb`), so nothing needs `.ignore` any more:
 *
 *   1. the logs are cut off: every triangle is clipped against the box of the plaster that the logs leave free (`CUTS`, measured on the wood of the texture, minus a hair so that no sliver of wood stays),
 *   2. the rest is fitted into the opening of the frame (`FIT`): it reaches under the log on the right, the beams and the log of the piece on the left a little, so that there is no gap, and no further than that
 *      (little of the infill is hidden), and its depth is pressed into the beams' (`DEPTH`): nothing reaches through the frame,
 *   3. the textures are cut down to 1024 pixels (the atlas holds the logs too, which are gone now).
 *
 * Usage: tsx tools/assets/cut-town-walls.ts <folder with the user's files> [--out <folder>]
 */
import { mkdirSync, copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Document, NodeIO, type Primitive } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import sharp from "sharp";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** The opening of `frame.glb` in its own units: the infill fills this box (x to the middle of the log, y to the middle of the beams, x to the left a hair over the end of the beams). */
export const FIT = { x0: -0.445, x1: 0.375, y0: -0.41, y1: 0.41 };
/** The depth of the beams of the frame (the log is deeper, the beams are the thinner part): the infill stays inside. */
export const DEPTH = { z0: -0.037, z1: 0.037 };

interface Cut {
  /** The file of the user and the file it becomes (in the pack's sources). */
  from: string;
  to: string;
  /** The plaster that the logs leave free, in the file's own units (null: the file is cut already, it is only fitted). */
  box: { x0: number; x1: number; y0: number; y1: number } | null;
  /** 1.3.14: the fitted piece moves this far along x (frame units): the door frame's opening lies on the cell's middle (`OPENING_CENTER_X` in `render/townWall.ts`), not on the middle of `FIT`. */
  shiftX?: number;
}

/** Measured on the wood of each texture (`tools/dev/model-render.mjs` shows the result); `standard_3` and `cracked_3` are one mesh with two textures. */
const CUTS: Cut[] = [
  { from: "standard_3_unprocessed.glb", to: "Town_Wall_Standard.glb", box: { x0: -0.385, x1: 0.405, y0: -0.365, y1: 0.345 } },
  { from: "cracked_3_unprocessed.glb", to: "Town_Wall_Cracked_3.glb", box: { x0: -0.385, x1: 0.405, y0: -0.365, y1: 0.345 } },
  { from: "cracked_2_unprocessed.glb", to: "Town_Wall_Cracked_2.glb", box: { x0: -0.405, x1: 0.375, y0: -0.355, y1: 0.35 } },
  { from: "2_windows_unprocessed.glb", to: "Town_Wall_Windows_2.glb", box: { x0: -0.322, x1: 0.33, y0: -0.32, y1: 0.32 } },
  { from: "cracked_1.glb", to: "Town_Wall_Cracked_1.glb", box: null },
  // 1.3.11: the wall that gave way (a hole through the plaster, its rim and rubble); it has no logs at the sides, only the plank that bears it at the foot
  { from: "broken_unprocessed.glb", to: "Town_Wall_Broken.glb", box: { x0: -0.474, x1: 0.47, y0: -0.388, y1: 0.466 } },
  // 1.3.14 (7. 12. 2026, `.ignore/Fantastic_Islands_Door_Frame_unprocessed.glb`): the plaster with the frame of a door, for the doors of the shops and the way out. Measured on the wood of the texture like the others
  // (the logs' inner rims run from -0.379 to -0.355 on the left and 0.355 to 0.385 on the right, the beams' from 0.362 to 0.372 above and -0.358 to -0.368 below); its opening (x -0.134 to 0.135, y from the cut up to
  // 0.179) is centred on x = 0 of the file, so after the fit it lies at `FIT` x0 + 0.352 * sx; `shiftX` brings it to the middle of the block's opening (OPENING_CENTER_X = -0.0559)
  { from: "Fantastic_Islands_Door_Frame_unprocessed.glb", to: "Town_Wall_Doorframe.glb", box: { x0: -0.352, x1: 0.352, y0: -0.357, y1: 0.36 }, shiftX: -0.0209 },
];
/**
 * 1.3.12: the beams of the frame begin in the log of the block on the left. The frame's beams end on their left at x = -0.4358, the rim of that log (a block is one log-to-log period wide, the log's
 * middle lies at x = -0.4897 of the next block), where the round log leaves a sliver open at the corners of the beams; the user's sketch `fehler3`: the end of the beam must stick in the vertical log
 * and be covered completely, so that there is no gap round the corners of the walls either. The left end is stretched into the log by `BEAM_EXTEND`; the beams end in their own log on the right already.
 */
export const BEAM_LEFT_END = -0.4358;
export const BEAM_STRETCH_FROM = -0.32;
export const BEAM_EXTEND = 0.03;

/**
 * 1.3.12: the horizontal bar of the right window of `2_windows` (the user's `2_windows_unprocessed.glb`) is broken (the user: "N, right window, horizontal strut"). Both bars are boxes whose back is a fan
 * round one middle vertex. (1) The left window's middle vertex lies behind the bar (z -0.0053), the right one in front of its face (z +0.0068): the back faces of the bar stood up through its front.
 * (2) The left bar's face lies a hair in front of the vertical bar's (0.0059 to 0.0083 against 0.0068: the bar runs across the cross), the right bar's tilts from 0.0059 to 0.0068 and so lies behind it
 * on the middle: the cross of the right window showed the vertical bar across the horizontal one. The middle vertex goes back, the face of the right bar becomes level and in front of the vertical bar.
 * Coordinates are those of the fitted file (`Town_Wall_Windows_2.glb`).
 */
export const STRUT_RIGHT = { x0: 0.0535, x1: 0.2595, y0: 0.03, y1: 0.05, centreX: 0.1565, centreY: 0.0396, tolerance: 2e-4, frontFrom: 0.004, frontTo: 0.0095, front: 0.0078, back: -0.0053 };

/** The files that need no work (the two single elements): copied under the names of the pack. */
const COPIES: [string, string][] = [
  ["1_window.glb", "Town_Wall_Window.glb"],
  ["door.glb", "Town_Wall_Door.glb"],
];

type Vertex = Record<string, number[]>;
type Box = { x0: number; x1: number; y0: number; y1: number };

/** Clips a convex polygon against one half plane (`axis` is 0 for x, 1 for y; keeps what is on the `keep` side of `at`), interpolating every attribute. */
function clip(poly: Vertex[], axis: number, at: number, keepGreater: boolean): Vertex[] {
  const out: Vertex[] = [];
  const inside = (v: Vertex): boolean => (keepGreater ? v.POSITION![axis]! >= at : v.POSITION![axis]! <= at);
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    if (inside(a)) out.push(a);
    if (inside(a) !== inside(b)) {
      const t = (at - a.POSITION![axis]!) / (b.POSITION![axis]! - a.POSITION![axis]!);
      const mixed: Vertex = {};
      for (const k of Object.keys(a)) mixed[k] = a[k]!.map((v, n) => v + (b[k]![n]! - v) * t);
      out.push(mixed);
    }
  }
  return out;
}

/** The mesh of a document as triangles of vertices with the node's transform baked in; replaced by `rebuild`. */
function trianglesOf(doc: Document): { tris: Vertex[][]; prim: Primitive; semantics: string[] } {
  const root = doc.getRoot();
  const node = root.listNodes().find((n) => n.getMesh());
  if (!node) throw new Error("no mesh");
  const prim = node.getMesh()!.listPrimitives()[0]!;
  const m = node.getWorldMatrix();
  const semantics = prim.listSemantics();
  const idx = prim.getIndices()!.getArray()!;
  const tris: Vertex[][] = [];
  const attr = (s: string, i: number): number[] => {
    const acc = prim.getAttribute(s)!;
    const size = acc.getElementSize();
    const arr = acc.getArray()!;
    return Array.from({ length: size }, (_, k) => arr[i * size + k]!);
  };
  // the transform is a scale and a shift (the user's pieces carry a scale on the node); the normals follow the inverse scale
  const sx = Math.hypot(m[0]!, m[1]!, m[2]!);
  const sy = Math.hypot(m[4]!, m[5]!, m[6]!);
  const sz = Math.hypot(m[8]!, m[9]!, m[10]!);
  for (let t = 0; t < idx.length; t += 3) {
    const tri: Vertex[] = [];
    for (let k = 0; k < 3; k++) {
      const i = idx[t + k]!;
      const v: Vertex = {};
      for (const s of semantics) v[s] = attr(s, i);
      const p = v.POSITION!;
      v.POSITION = [p[0]! * sx + m[12]!, p[1]! * sy + m[13]!, p[2]! * sz + m[14]!];
      if (v.NORMAL) {
        const n = v.NORMAL;
        const q = [n[0]! / sx, n[1]! / sy, n[2]! / sz];
        const len = Math.hypot(q[0]!, q[1]!, q[2]!) || 1;
        v.NORMAL = q.map((c) => c / len);
      }
      tri.push(v);
    }
    tris.push(tri);
  }
  return { tris, prim, semantics };
}

async function shrinkTextures(doc: Document, size: number): Promise<void> {
  for (const tex of doc.getRoot().listTextures()) {
    const image = tex.getImage();
    if (!image) continue;
    const mime = tex.getMimeType();
    const pipeline = sharp(Buffer.from(image)).resize(size, size, { fit: "inside", withoutEnlargement: true });
    const data = mime === "image/jpeg" ? await pipeline.jpeg({ quality: 88 }).toBuffer() : await pipeline.png().toBuffer();
    tex.setImage(new Uint8Array(data));
  }
}

export async function cutOne(io: NodeIO, source: string, target: string, box: Box | null, shiftX = 0): Promise<{ tris: number; bounds: number[] }> {
  const doc = await io.read(source);
  const { tris, prim, semantics } = trianglesOf(doc);
  // 1. the cut
  const kept: Vertex[][] = [];
  for (const tri of tris) {
    let poly: Vertex[] = tri;
    if (box) {
      poly = clip(poly, 0, box.x0, true);
      if (poly.length >= 3) poly = clip(poly, 0, box.x1, false);
      if (poly.length >= 3) poly = clip(poly, 1, box.y0, true);
      if (poly.length >= 3) poly = clip(poly, 1, box.y1, false);
    }
    if (poly.length < 3) continue;
    // (copies: the fit below changes every corner, and a corner of the fan is shared by several triangles)
    const copy = (v: Vertex): Vertex => Object.fromEntries(Object.entries(v).map(([k, a]) => [k, [...a]]));
    for (let k = 1; k + 1 < poly.length; k++) kept.push([copy(poly[0]!), copy(poly[k]!), copy(poly[k + 1]!)]);
  }
  if (kept.length === 0) throw new Error(`${source}: nothing is left of the cut`);
  // 2. the fit: x and y to the opening, z into the beams' depth
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const tri of kept) for (const v of tri) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a]!, v.POSITION![a]!); hi[a] = Math.max(hi[a]!, v.POSITION![a]!); }
  const sx = (FIT.x1 - FIT.x0) / (hi[0]! - lo[0]!);
  const sy = (FIT.y1 - FIT.y0) / (hi[1]! - lo[1]!);
  // (the depth is only pressed when it does not fit: the relief of the cracks keeps its shape where it is shallow already)
  const depth = hi[2]! - lo[2]!;
  const sz = depth > DEPTH.z1 - DEPTH.z0 ? (DEPTH.z1 - DEPTH.z0) / depth : 1;
  const midZ = (lo[2]! + hi[2]!) / 2;
  const zShift = (DEPTH.z0 + DEPTH.z1) / 2;
  for (const tri of kept) {
    for (const v of tri) {
      const p = v.POSITION!;
      v.POSITION = [FIT.x0 + shiftX + (p[0]! - lo[0]!) * sx, FIT.y0 + (p[1]! - lo[1]!) * sy, zShift + (p[2]! - midZ) * sz];
      if (v.NORMAL) {
        const q = [v.NORMAL[0]! / sx, v.NORMAL[1]! / sy, v.NORMAL[2]! / sz];
        const len = Math.hypot(q[0]!, q[1]!, q[2]!) || 1;
        v.NORMAL = q.map((c) => c / len);
      }
    }
  }
  // 3. write the mesh back (one vertex per triangle corner: the build of the pack welds and simplifies)
  const count = kept.length * 3;
  for (const s of semantics) {
    const acc = prim.getAttribute(s)!;
    const size = acc.getElementSize();
    const arr = new Float32Array(count * size);
    let n = 0;
    for (const tri of kept) for (const v of tri) for (let k = 0; k < size; k++) arr[n++] = v[s]![k]!;
    acc.setArray(arr);
  }
  prim.getIndices()!.setArray(Uint32Array.from({ length: count }, (_, i) => i));
  for (const node of doc.getRoot().listNodes()) {
    node.setTranslation([0, 0, 0]);
    node.setRotation([0, 0, 0, 1]);
    node.setScale([1, 1, 1]);
  }
  await shrinkTextures(doc, 1024);
  await io.write(target, doc);
  return { tris: kept.length, bounds: [FIT.x0, FIT.y0, DEPTH.z0, FIT.x1, FIT.y1, DEPTH.z1] };
}

/** Repairs the bar of the right window (see `STRUT_RIGHT`); returns how many vertices moved. */
export async function repairWindowStruts(io: NodeIO, file: string): Promise<number> {
  const doc = await io.read(file);
  const r = STRUT_RIGHT;
  let moved = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute("POSITION")!;
      const p = [0, 0, 0];
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, p);
        if (p[0]! < r.x0 || p[0]! > r.x1 || p[1]! < r.y0 || p[1]! > r.y1 || p[2]! < r.frontFrom || p[2]! > r.frontTo) continue;
        const centre = Math.abs(p[0]! - r.centreX) <= r.tolerance && Math.abs(p[1]! - r.centreY) <= r.tolerance;
        pos.setElement(i, [p[0]!, p[1]!, centre ? r.back : r.front]);
        moved++;
      }
    }
  }
  if (moved > 0) await io.write(file, doc);
  return moved;
}

/** The frame with its beams' left ends stretched into the log of the block on the left (see `BEAM_EXTEND`): the vertices from `BEAM_STRETCH_FROM` to the end move by up to `BEAM_EXTEND`, the rest stays. */
export async function trimFrame(io: NodeIO, source: string, target: string): Promise<void> {
  const doc = await io.read(source);
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute("POSITION")!;
      const p = [0, 0, 0];
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, p);
        if (p[0]! >= BEAM_STRETCH_FROM) continue;
        const t = Math.min(1, (BEAM_STRETCH_FROM - p[0]!) / (BEAM_STRETCH_FROM - BEAM_LEFT_END));
        pos.setElement(i, [p[0]! - BEAM_EXTEND * t, p[1]!, p[2]!]);
      }
    }
  }
  await io.write(target, doc);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const src = process.argv[2];
  if (!src) throw new Error("usage: tsx tools/assets/cut-town-walls.ts <folder with the user's files> [--out <folder>] [--only <file of the pack, e.g. Town_Wall_Doorframe.glb>]");
  // 1.3.14: `--only` cuts one piece (the user's first files are not at hand any more): no copies, no frame, no repair of the others
  const onlyAt = process.argv.indexOf("--only");
  const only = onlyAt >= 0 ? process.argv[onlyAt + 1]! : null;
  const outAt = process.argv.indexOf("--out");
  const out = outAt >= 0 ? process.argv[outAt + 1]! : join(ROOT, "tools", "assets", "sources-packs", "fantastic", "models");
  mkdirSync(out, { recursive: true });
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  if (!only) {
    for (const [from, to] of COPIES) copyFileSync(join(src, from), join(out, to));
    await trimFrame(io, join(src, "frame.glb"), join(out, "Town_Wall_Frame.glb"));
  }
  for (const cut of CUTS) {
    if (only && cut.to !== only) continue;
    const r = await cutOne(io, join(src, cut.from), join(out, cut.to), cut.box, cut.shiftX ?? 0);
    console.log(`${cut.to}: ${r.tris} triangles`);
    if (cut.to === "Town_Wall_Windows_2.glb") console.log(`  strut: ${await repairWindowStruts(io, join(out, cut.to))} vertices put back`);
  }
}
