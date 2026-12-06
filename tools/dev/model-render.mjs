// Renders glb files as textured orthographic views (no GPU: a small z-buffer rasteriser) and lays them side by side on one sheet, to see how a wall piece is cut and what its texture shows.
// Usage: node tools/dev/model-render.mjs <out.png> <view> <pixelsPerUnit> <file.glb>...
//   view: front (looking at the piece from +z, x right, y up), back (from -z), top (from +y, x right, z down), side (from +x, the front of the piece to the left)
// A label with the file name and the size of the piece is drawn above each view; a thin grid line every 0.1 unit (strong at 0.5) helps to read the cut.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import sharp from "sharp";
import { basename } from "node:path";

const [out, view, ppuArg, ...files] = process.argv.slice(2);
const ppu = Number(ppuArg);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

/** @returns {Promise<{ tris: { p: number[][]; uv: number[][]; tex: any; factor: number[] }[]; lo: number[]; hi: number[] }>} */
async function load(file) {
  const doc = await io.read(file);
  const tris = [];
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  const texCache = new Map();
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getWorldMatrix();
    const tf = (x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute("POSITION").getArray();
      const uvAttr = prim.getAttribute("TEXCOORD_0");
      const uv = uvAttr ? uvAttr.getArray() : null;
      const idx = prim.getIndices()?.getArray() ?? Array.from({ length: pos.length / 3 }, (_, i) => i);
      const mat = prim.getMaterial();
      const texture = mat?.getBaseColorTexture();
      let tex = null;
      if (texture) {
        if (!texCache.has(texture)) {
          const { data, info } = await sharp(Buffer.from(texture.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
          texCache.set(texture, { data, w: info.width, h: info.height });
        }
        tex = texCache.get(texture);
      }
      const factor = mat ? mat.getBaseColorFactor() : [0.7, 0.7, 0.7, 1];
      for (let i = 0; i < idx.length; i += 3) {
        const p = [0, 1, 2].map((k) => tf(pos[idx[i + k] * 3], pos[idx[i + k] * 3 + 1], pos[idx[i + k] * 3 + 2]));
        const t = uv ? [0, 1, 2].map((k) => [uv[idx[i + k] * 2], uv[idx[i + k] * 2 + 1]]) : [[0, 0], [0, 0], [0, 0]];
        for (const q of p) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); }
        tris.push({ p, uv: t, tex, factor });
      }
    }
  }
  return { tris, lo, hi };
}

let loaded = [];
for (const f of files) loaded.push({ name: basename(f), ...(await load(f)) });
// OVERLAY=a,b: the files whose names are listed are drawn into one tile (a piece in its frame); `+` in the list means the next file joins the one before it
if (process.env.OVERLAY) {
  const groups = process.env.OVERLAY.split(";").map((g) => g.split(",").map(Number));
  loaded = groups.map((g) => {
    const parts = g.map((i) => loaded[i]);
    return { name: parts.map((p) => p.name.replace(/\.glb$/, "")).join(" + "), tris: parts.flatMap((p) => p.tris), lo: [0, 1, 2].map((a) => Math.min(...parts.map((p) => p.lo[a]))), hi: [0, 1, 2].map((a) => Math.max(...parts.map((p) => p.hi[a]))) };
  });
}

// view axes: h = screen x, v = screen y (up), d = depth (towards the viewer)
const AXES = {
  front: { h: 0, v: 1, d: 2, sh: 1, sv: 1, sd: 1 },
  back: { h: 0, v: 1, d: 2, sh: -1, sv: 1, sd: -1 },
  top: { h: 0, v: 2, d: 1, sh: 1, sv: -1, sd: 1 },
  side: { h: 2, v: 1, d: 0, sh: -1, sv: 1, sd: 1 },
};
const ax = AXES[view];
if (!ax) throw new Error("view: front | back | top | side");
const pad = 0.12;
const tiles = [];
for (const m of loaded) {
  const hMin = ax.sh > 0 ? m.lo[ax.h] : -m.hi[ax.h];
  const hMax = ax.sh > 0 ? m.hi[ax.h] : -m.lo[ax.h];
  const vMin = ax.sv > 0 ? m.lo[ax.v] : -m.hi[ax.v];
  const vMax = ax.sv > 0 ? m.hi[ax.v] : -m.lo[ax.v];
  tiles.push({ m, hMin, hMax, vMin, vMax });
}
const spanH = Math.max(...tiles.map((t) => t.hMax - t.hMin)) + 2 * pad;
const spanV = Math.max(...tiles.map((t) => t.vMax - t.vMin)) + 2 * pad;
const tw = Math.ceil(spanH * ppu);
const th = Math.ceil(spanV * ppu);
const labelH = 34;
const W = tw * tiles.length;
const H = th + labelH;
const buf = Buffer.alloc(W * H * 3);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 3; const c = ((x >> 4) + (y >> 4)) & 1 ? 150 : 165; buf[o] = c; buf[o + 1] = c + 6; buf[o + 2] = c + 12; }
const labels = [];
tiles.forEach((t, ti) => {
  const z = new Float32Array(tw * th).fill(-Infinity);
  const ox = ti * tw;
  const sx = (h) => (h - t.hMin + pad + (spanH - 2 * pad - (t.hMax - t.hMin)) / 2) * ppu;
  const sy = (v) => (t.vMax - v + pad + (spanV - 2 * pad - (t.vMax - t.vMin)) / 2) * ppu;
  for (const tri of t.m.tris) {
    const P = tri.p.map((q) => ({ x: sx(ax.sh * q[ax.h]), y: sy(ax.sv * q[ax.v]), z: ax.sd * q[ax.d] }));
    const minX = Math.max(0, Math.floor(Math.min(P[0].x, P[1].x, P[2].x)));
    const maxX = Math.min(tw - 1, Math.ceil(Math.max(P[0].x, P[1].x, P[2].x)));
    const minY = Math.max(0, Math.floor(Math.min(P[0].y, P[1].y, P[2].y)));
    const maxY = Math.min(th - 1, Math.ceil(Math.max(P[0].y, P[1].y, P[2].y)));
    const den = (P[1].y - P[2].y) * (P[0].x - P[2].x) + (P[2].x - P[1].x) * (P[0].y - P[2].y);
    if (Math.abs(den) < 1e-9) continue;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const a = ((P[1].y - P[2].y) * (px - P[2].x) + (P[2].x - P[1].x) * (py - P[2].y)) / den;
        const b = ((P[2].y - P[0].y) * (px - P[2].x) + (P[0].x - P[2].x) * (py - P[2].y)) / den;
        const c = 1 - a - b;
        if (a < -0.001 || b < -0.001 || c < -0.001) continue;
        const depth = a * P[0].z + b * P[1].z + c * P[2].z;
        if (depth <= z[y * tw + x]) continue;
        z[y * tw + x] = depth;
        let r = 180;
        let g = 180;
        let bl = 180;
        if (tri.tex) {
          const u = a * tri.uv[0][0] + b * tri.uv[1][0] + c * tri.uv[2][0];
          const v = a * tri.uv[0][1] + b * tri.uv[1][1] + c * tri.uv[2][1];
          const tx = Math.min(tri.tex.w - 1, Math.max(0, Math.floor((u - Math.floor(u)) * tri.tex.w)));
          const ty = Math.min(tri.tex.h - 1, Math.max(0, Math.floor((v - Math.floor(v)) * tri.tex.h)));
          const o = (ty * tri.tex.w + tx) * 4;
          r = tri.tex.data[o];
          g = tri.tex.data[o + 1];
          bl = tri.tex.data[o + 2];
        } else {
          r = tri.factor[0] * 255;
          g = tri.factor[1] * 255;
          bl = tri.factor[2] * 255;
        }
        const o = (y * W + ox + x) * 3;
        buf[o] = r;
        buf[o + 1] = g;
        buf[o + 2] = bl;
      }
    }
  }
  // grid (0.1 dim, 0.5 strong) and the origin, drawn over the piece
  const mark = (x, y, r, g, b) => { if (x >= 0 && y >= 0 && x < tw && y < th) { const o = (y * W + ox + x) * 3; buf[o] = r; buf[o + 1] = g; buf[o + 2] = b; } };
  for (let u = Math.ceil(t.hMin * 10) / 10; u <= t.hMax + 1e-9; u += 0.1) {
    const strong = Math.abs(u * 2 - Math.round(u * 2)) < 1e-6;
    const x = Math.round(sx(u));
    for (let y = 0; y < th; y += strong ? 2 : 6) mark(x, y, strong ? 255 : 255, strong ? 0 : 200, strong ? 0 : 0);
  }
  for (let u = Math.ceil(t.vMin * 10) / 10; u <= t.vMax + 1e-9; u += 0.1) {
    const strong = Math.abs(u * 2 - Math.round(u * 2)) < 1e-6;
    const y = Math.round(sy(u));
    for (let x = 0; x < tw; x += strong ? 2 : 6) mark(x, y, strong ? 255 : 255, strong ? 0 : 200, strong ? 0 : 0);
  }
  const f = (v) => v.toFixed(2);
  labels.push(`<text x="${ox + 6}" y="22" font-size="17" fill="#fff" font-family="Arial">${t.m.name}  ${f(t.m.hi[0] - t.m.lo[0])} x ${f(t.m.hi[1] - t.m.lo[1])} x ${f(t.m.hi[2] - t.m.lo[2])}</text>`);
});
const label = Buffer.from(`<svg width="${W}" height="${labelH}"><rect width="${W}" height="${labelH}" fill="#222"/>${labels.join("")}</svg>`);
await sharp(buf, { raw: { width: W, height: H, channels: 3 } }).composite([{ input: label, left: 0, top: 0 }]).png().toFile(out);
console.log(`${out}: ${W}x${H}`);
