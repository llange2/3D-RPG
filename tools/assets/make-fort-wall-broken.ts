/**
 * Builds `tools/assets/sources/models/Fort_wall_broken.glb`: the hole in the wall of the castles and the towers, made from the brick layout of the wall's own texture
 * (`public/assets/tex/tex_fortress_wall.webp`) so that it sits flush in the flat walls round it. The user's own broken-wall files carry a sculpted stone relief with baked grey joints;
 * the stones of that relief never line up with the painted ones of the walls beside them (30. 11. 2026: wrong colour, joints that do not run on).
 *
 * The front face is the texture tile itself: every brick is cut out of the tile at its painted position (UV = the position on the tile), so the courses and joints run on into the
 * neighbouring walls, and the colour is the wall's colour because it is the same image. The hole is subtracted from the bricks; stones round it stand a hand's breadth proud or
 * sunk, the cut faces get a patch of plain stone, and a few loose stones (each a whole brick of the tile) lie in front of the wall.
 *
 * Model space (glTF): x 3 wide, y 0 to 4.2 (the wall's height in a castle), the wall's face towards the party at z = -FACE and the back at z = +FACE, rubble on the -z side (as the
 * file it replaces: the view turns the piece by half a circle). Bounds are centred in x and z.
 *
 * Usage: npx tsx tools/assets/make-fort-wall-broken.ts
 */
import { join } from "node:path";
import { Document, NodeIO } from "@gltf-transform/core";
import sharp from "sharp";
import { ROOT } from "./lib";

type P = [number, number];
type Poly = P[];

const W = 3;
const H = 4.2;
const PXW = 357;
const PXH = 512;
/** World size of one texel (the tile is stretched over 3 x 4.2). */
const TEXEL = W / PXW;
const FACE = 0.12;
const BACK = 0.12;

// the courses of the tile (rows from the top, px) and the joints of each course, measured on the texture
const ROW_Y = [0, 60, 127, 191, 256, 321, 385, 448, 512];
const JOINTS: number[][] = [[109, 215], [66, 165, 261], [126, 219], [71, 174, 276], [111, 220], [64, 165, 267], [110, 218], [62, 179, 281]];

/**
 * The hole (px, in the view of the party), drawn along the courses of the wall: whole bricks missing where a course is broken through (the rim steps along the joints, as in a real breach)
 * and a few diagonal chips where a stone broke across. Every piece is convex and is subtracted from the bricks on its own, so the union may be any shape.
 */
const HOLES: Poly[] = [
  // course 1 (60 to 127): the top of the breach, a corner of a stone gone
  [[165, 127], [165, 100], [200, 127]],
  // course 2 (127 to 191): the stone in the middle gone with a slanted top, chips left and right
  [[126, 191], [126, 150], [158, 127], [219, 127], [219, 191]],
  [[219, 127], [219, 191], [252, 191], [238, 150]],
  [[126, 150], [126, 191], [100, 191]],
  // course 3 (191 to 256): the widest bay, two stones gone
  [[71, 225], [95, 191], [276, 191], [276, 256], [71, 256]],
  [[276, 215], [276, 256], [300, 256]],
  // course 4 (256 to 321)
  [[111, 256], [111, 321], [286, 321], [262, 256]],
  [[80, 256], [111, 256], [111, 285]],
  // course 5 (321 to 385)
  [[110, 321], [267, 321], [267, 385], [135, 385]],
  // course 6 (385 to 448): down to the threshold, which stays
  [[110, 385], [218, 385], [218, 448], [110, 448]],
  [[218, 385], [258, 385], [218, 430]],
  [[110, 420], [110, 448], [88, 448]],
  // course 7 (448 to 512): a corner of the threshold knocked off
  [[150, 448], [179, 448], [179, 468]],
];

/** Plain stone of the tile for the cut faces (px: x0, y0, x1, y1), away from the painted bevels. */
const PATCHES: [number, number, number, number][] = [[232, 12, 340, 50], [122, 12, 203, 50], [232, 140, 345, 178], [122, 268, 210, 308]];

let seed = 0x6d2b79f5;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};


// ---- convex polygon cutting -------------------------------------------------------------------------------------------------------------------------
const area = (p: Poly) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]!; return s + (a[0] * b[1] - b[0] * a[1]); }, 0) / 2;
/** Keeps the part of `poly` on the positive side (side > 0) of the line a to b. */
function clip(poly: Poly, a: P, b: P, side: 1 | -1): Poly {
  const d = (p: P) => side * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
  const out: Poly = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const dp = d(p);
    const dq = d(q);
    if (dp >= 0) out.push(p);
    if ((dp > 0 && dq < 0) || (dp < 0 && dq > 0)) {
      const t = dp / (dp - dq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}
/** `poly` without the convex `hole`: disjoint convex pieces. */
function subtract(poly: Poly, hole: Poly): Poly[] {
  // the clip's "inside" is the positive side for a polygon that runs counter-clockwise in these coordinates
  const ccw = area(hole) > 0 ? 1 : -1;
  const pieces: Poly[] = [];
  let rest = poly;
  for (let i = 0; i < hole.length && rest.length >= 3; i++) {
    const a = hole[i]!;
    const b = hole[(i + 1) % hole.length]!;
    const outside = clip(rest, a, b, (-ccw) as 1 | -1);
    if (outside.length >= 3 && Math.abs(area(outside)) > 3) pieces.push(outside);
    rest = clip(rest, a, b, ccw as 1 | -1);
  }
  return pieces;
}
const inside = (poly: Poly, p: P): boolean => {
  const s = Math.sign(area(poly));
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    if (s * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) < -1e-9) return false;
  }
  return true;
};

// ---- the bricks ---------------------------------------------------------------------------------------------------------------------------------------
interface Brick { id: number; rect: [number, number, number, number]; off: number; edge: boolean }
const bricks: Brick[] = [];
for (let r = 0; r < 8; r++) {
  const xs = [0, ...JOINTS[r]!, PXW];
  for (let i = 0; i + 1 < xs.length; i++) {
    bricks.push({ id: bricks.length, rect: [xs[i]!, ROW_Y[r]!, xs[i + 1]!, ROW_Y[r + 1]!], off: 0, edge: r === 0 || r === 7 || i === 0 || i === xs.length - 2 });
  }
}
interface Piece { poly: Poly; brick: Brick }
const pieces: Piece[] = [];
for (const b of bricks) {
  const [x0, y0, x1, y1] = b.rect;
  let parts: Poly[] = [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]];
  for (const h of HOLES) parts = parts.flatMap((p) => subtract(p, h));
  // stones that touch the hole stand proud or sunk by a few centimetres (never on the tile's border: that stays flush with the walls beside it)
  const touches = parts.length > 0 && (parts.length > 1 || Math.abs(area(parts[0]!)) < (x1 - x0) * (y1 - y0) - 4);
  if (touches && !b.edge) b.off = (rnd() < 0.55 ? 1 : -0.6) * (0.025 + rnd() * 0.045);
  for (const poly of parts) pieces.push({ poly, brick: b });
}
const solidAt = (p: P): Piece | undefined => pieces.find((q) => inside(q.poly, p));

// ---- the mesh -------------------------------------------------------------------------------------------------------------------------------------------
const pos: number[] = [];
const uvs: number[] = [];
const idx: number[] = [];
function tri(a: [number, number, number], b: [number, number, number], c: [number, number, number], ua: P, ub: P, uc: P, want: [number, number, number]): void {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
  const n = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
  const flip = n[0]! * want[0] + n[1]! * want[1] + n[2]! * want[2] < 0;
  const v: [[number, number, number], P][] = flip ? [[a, ua], [c, uc], [b, ub]] : [[a, ua], [b, ub], [c, uc]];
  for (const [p, uv] of v) {
    idx.push(pos.length / 3);
    pos.push(...p);
    uvs.push(...uv);
  }
}
/** The world x of a point of the tile as the party sees it from -z (its right hand is -x). */
const wx = (X: number) => (0.5 - X / PXW) * W;
const wy = (Y: number) => (1 - Y / PXH) * H;

// front and back: every piece as a fan, UV = the position on the tile (mirrored on the back, which is seen from the other side)
for (const { poly, brick } of pieces) {
  const zf = -FACE - brick.off;
  for (let i = 1; i + 1 < poly.length; i++) {
    const [a, b, c] = [poly[0]!, poly[i]!, poly[i + 1]!];
    tri([wx(a[0]), wy(a[1]), zf], [wx(b[0]), wy(b[1]), zf], [wx(c[0]), wy(c[1]), zf], [a[0] / PXW, a[1] / PXH], [b[0] / PXW, b[1] / PXH], [c[0] / PXW, c[1] / PXH], [0, 0, -1]);
    tri([wx(a[0]), wy(a[1]), BACK], [wx(b[0]), wy(b[1]), BACK], [wx(c[0]), wy(c[1]), BACK], [1 - a[0] / PXW, a[1] / PXH], [1 - b[0] / PXW, b[1] / PXH], [1 - c[0] / PXW, c[1] / PXH], [0, 0, 1]);
  }
}

// the faces between a stone and the hole (or a stone that stands less proud): plain stone of the tile, so that no painted bevel runs over the cut
for (const piece of pieces) {
  const { poly, brick } = piece;
  const s = Math.sign(area(poly));
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len < 1) continue;
    // the outward normal of this edge in the tile
    const n: P = [s * (q[1] - p[1]) / len, -s * (q[0] - p[0]) / len];
    const m: P = [(p[0] + q[0]) / 2 + n[0] * 0.7, (p[1] + q[1]) / 2 + n[1] * 0.7];
    if (m[0] <= 0 || m[0] >= PXW || m[1] <= 0 || m[1] >= PXH) continue;
    const other = solidAt(m);
    if (other && other.brick === brick) continue;
    const zf = -FACE - brick.off;
    const zEnd = other ? -FACE - other.brick.off : BACK;
    if (other && !(zf < zEnd - 1e-6)) continue;
    const patch = PATCHES[Math.floor(rnd() * PATCHES.length)]!;
    const depthPx = (zEnd - zf) / TEXEL;
    // long edges are cut in pieces of up to 100 px so that the patch is not stretched
    const parts = Math.max(1, Math.ceil(len / 100));
    for (let k = 0; k < parts; k++) {
      const t0 = k / parts;
      const t1 = (k + 1) / parts;
      const a: P = [p[0] + (q[0] - p[0]) * t0, p[1] + (q[1] - p[1]) * t0];
      const b: P = [p[0] + (q[0] - p[0]) * t1, p[1] + (q[1] - p[1]) * t1];
      const lenPx = len / parts;
      const u0 = patch[0] + rnd() * Math.max(0, patch[2] - patch[0] - Math.min(lenPx, patch[2] - patch[0]));
      const u1 = u0 + Math.min(lenPx, patch[2] - patch[0]);
      const v0 = patch[1];
      const v1 = patch[1] + Math.min(depthPx, patch[3] - patch[1]);
      // the face looks away from the stone, into the hole: the normal in the world (x is mirrored)
      const want: [number, number, number] = [-n[0], -n[1], 0];
      tri([wx(a[0]), wy(a[1]), zf], [wx(b[0]), wy(b[1]), zf], [wx(b[0]), wy(b[1]), zEnd], [u0 / PXW, v0 / PXH], [u1 / PXW, v0 / PXH], [u1 / PXW, v1 / PXH], want);
      tri([wx(a[0]), wy(a[1]), zf], [wx(b[0]), wy(b[1]), zEnd], [wx(a[0]), wy(a[1]), zEnd], [u0 / PXW, v0 / PXH], [u1 / PXW, v1 / PXH], [u0 / PXW, v1 / PXH], want);
    }
  }
}

// loose stones: each is a whole brick of the tile on a jittered box, lying in front of the wall (and a few behind it, which keeps the bounds centred)
function stone(cx: number, cz: number, w: number, h: number, d: number, yaw: number, base: number, brick: Brick): void {
  const [x0, y0, x1, y1] = brick.rect;
  const hw = w / 2;
  const hd = d / 2;
  const jit = () => (rnd() - 0.5) * 0.12;
  const corners: [number, number, number][] = [];
  for (const [sx, sy, sz] of [[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1], [-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]] as const) {
    const lx = sx * hw * (1 + jit()) + (sy ? jit() * 0.2 : 0);
    const lz = sz * hd * (1 + jit());
    const ly = sy * h * (1 + jit() * 0.5);
    corners.push([cx + lx * Math.cos(yaw) + lz * Math.sin(yaw), base + ly, cz - lx * Math.sin(yaw) + lz * Math.cos(yaw)]);
  }
  const ctr: [number, number, number] = [0, 0, 0];
  for (const c of corners) { ctr[0] += c[0] / 8; ctr[1] += c[1] / 8; ctr[2] += c[2] / 8; }
  const faces = [[0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
  const uv: P[] = [[x0 / PXW, y1 / PXH], [x1 / PXW, y1 / PXH], [x1 / PXW, y0 / PXH], [x0 / PXW, y0 / PXH]];
  // every face shows the whole brick, painted joint included, so a loose stone reads as one of the wall's own
  for (const f of faces) {
    const q = f.map((i) => corners[i]!);
    const mid = [0, 1, 2].map((k) => q.reduce((s, c) => s + c[k]! / 4, 0));
    const want: [number, number, number] = [mid[0]! - ctr[0], mid[1]! - ctr[1], mid[2]! - ctr[2]];
    tri(q[0]!, q[1]!, q[2]!, uv[0]!, uv[1]!, uv[2]!, want);
    tri(q[0]!, q[2]!, q[3]!, uv[0]!, uv[2]!, uv[3]!, want);
  }
}
const brickAt = (row: number, i: number) => bricks.find((b) => b.rect[1] === ROW_Y[row] && b.rect[0] === [0, ...JOINTS[row]!][i])!;
stone(0.55, -0.25, 0.84, 0.46, 0.2, 0.3, 0, brickAt(1, 1));
stone(-0.35, -0.27, 0.78, 0.4, 0.2, -0.45, 0, brickAt(3, 1));
stone(0.05, -0.3, 0.6, 0.34, 0.18, 0.15, 0, brickAt(5, 2));
stone(0.5, -0.25, 0.52, 0.3, 0.18, -0.35, 0.44, brickAt(2, 0));
stone(-0.95, -0.2, 0.5, 0.3, 0.18, 0.7, 0, brickAt(6, 0));
stone(1.0, -0.22, 0.45, 0.26, 0.18, -0.6, 0, brickAt(4, 2));
let zmin = 0;
for (let i = 2; i < pos.length; i += 3) zmin = Math.min(zmin, pos[i]!);
const back = -zmin - BACK;
stone(-0.4, BACK + back / 2, 0.5, 0.3, back * 0.9, 0.2, 0, brickAt(6, 1));
stone(0.6, BACK + back / 2, 0.42, 0.26, back * 0.9, -0.2, 0, brickAt(4, 0));

// ---- write ----------------------------------------------------------------------------------------------------------------------------------------------
const doc = new Document();
const buffer = doc.createBuffer();
const png = await sharp(join(ROOT, "public", "assets", "tex", "tex_fortress_wall.webp")).removeAlpha().png().toBuffer();
const texture = doc.createTexture("tex_fortress_wall").setImage(new Uint8Array(png)).setMimeType("image/png");
const material = doc.createMaterial("fort_wall").setBaseColorTexture(texture).setMetallicFactor(0).setRoughnessFactor(1).setDoubleSided(false);
const prim = doc.createPrimitive()
  .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(new Float32Array(pos)).setBuffer(buffer))
  .setAttribute("TEXCOORD_0", doc.createAccessor().setType("VEC2").setArray(new Float32Array(uvs)).setBuffer(buffer))
  .setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(idx)).setBuffer(buffer))
  .setMaterial(material);
const mesh = doc.createMesh("fort_wall_broken").addPrimitive(prim);
doc.createScene("scene").addChild(doc.createNode("fort_wall_broken").setMesh(mesh));
const out = join(ROOT, "tools", "assets", "sources", "models", "Fort_wall_broken.glb");
await new NodeIO().write(out, doc);
let zmax = -1e9;
zmin = 1e9;
for (let i = 2; i < pos.length; i += 3) { zmin = Math.min(zmin, pos[i]!); zmax = Math.max(zmax, pos[i]!); }
console.log(`wrote ${out}: ${idx.length / 3} triangles, ${pieces.length} pieces, z ${zmin.toFixed(3)} to ${zmax.toFixed(3)}`);
