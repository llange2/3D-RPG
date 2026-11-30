/**
 * Splits one single-mesh glb that holds several separate objects into one glb per object (the user's `Towerwall_and_broken_wall.glb` holds the tower wall and its broken variant).
 * Triangles are grouped by connected component over *welded* positions (UV seams duplicate vertices, so plain index connectivity falls apart into hundreds of islands);
 * components are then merged into groups by their bounding boxes (a stray rubble stone belongs to the group whose box it touches).
 *
 * Usage: tsx tools/assets/split-glb.ts <in.glb> [--probe] [--out=<dir>] [--names=a,b] [--axis=x|y|z]
 *   --probe       only print the groups (size, triangles, box), write nothing
 *   --axis        order of the output files along this axis (default x, lowest first), --names gives them names in that order
 * Materials, textures and all other vertex attributes are kept as they are; each output holds a copy of the material and is re-centred on its own x and z.
 */
import { readFileSync, mkdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { prune, dedup } from "@gltf-transform/functions";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"))!;
const flag = (n: string) => args.find((a) => a.startsWith(`--${n}=`))?.split("=")[1];
const probe = args.includes("--probe");
const axis = { x: 0, y: 1, z: 2 }[flag("axis") ?? "x"] ?? 0;
const outDir = flag("out") ?? dirname(file);
const names = (flag("names") ?? "").split(",").filter(Boolean);

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.readBinary(new Uint8Array(readFileSync(file)));
const root = doc.getRoot();
const mesh = root.listMeshes()[0]!;
if (root.listMeshes().length !== 1 || mesh.listPrimitives().length !== 1) throw new Error("expects exactly one mesh with one primitive");
const prim = mesh.listPrimitives()[0]!;
const pos = prim.getAttribute("POSITION")!;
const idx = prim.getIndices()!;
const ia = idx.getArray()!;
const n = pos.getCount();

// weld by quantised position
const key = (i: number) => {
  const p = pos.getElement(i, [0, 0, 0]);
  return `${Math.round(p[0]! * 1e5)},${Math.round(p[1]! * 1e5)},${Math.round(p[2]! * 1e5)}`;
};
const weld = new Map<string, number>();
const rep = new Int32Array(n);
for (let i = 0; i < n; i++) {
  const k = key(i);
  const w = weld.get(k);
  if (w === undefined) { weld.set(k, i); rep[i] = i; } else rep[i] = w;
}
const parent = Int32Array.from({ length: n }, (_, i) => i);
const find = (a: number): number => { while (parent[a] !== a) { parent[a] = parent[parent[a]!]!; a = parent[a]!; } return a; };
const union = (a: number, b: number) => { const x = find(rep[a]!), y = find(rep[b]!); if (x !== y) parent[y] = x; };
for (let i = 0; i < ia.length; i += 3) { union(ia[i]!, ia[i + 1]!); union(ia[i]!, ia[i + 2]!); }

type Comp = { id: number; tris: number[]; min: number[]; max: number[] };
const comps = new Map<number, Comp>();
for (let t = 0; t < ia.length / 3; t++) {
  const r = find(rep[ia[t * 3]!]!);
  let c = comps.get(r);
  if (!c) { c = { id: r, tris: [], min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] }; comps.set(r, c); }
  c.tris.push(t);
  for (let k = 0; k < 3; k++) {
    const p = pos.getElement(ia[t * 3 + k]!, [0, 0, 0]);
    for (let a = 0; a < 3; a++) { c.min[a] = Math.min(c.min[a]!, p[a]!); c.max[a] = Math.max(c.max[a]!, p[a]!); }
  }
}

// merge components whose boxes overlap (with a small margin) into groups, repeating until stable
const MARGIN = 0.005;
const overlap = (a: { min: number[]; max: number[] }, b: { min: number[]; max: number[] }) => [0, 1, 2].every((k) => a.min[k]! <= b.max[k]! + MARGIN && b.min[k]! <= a.max[k]! + MARGIN);
let groups: Comp[] = [...comps.values()];
for (let changed = true; changed;) {
  changed = false;
  outer: for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      if (!overlap(groups[i]!, groups[j]!)) continue;
      const a = groups[i]!, b = groups[j]!;
      a.tris.push(...b.tris);
      for (let k = 0; k < 3; k++) { a.min[k] = Math.min(a.min[k]!, b.min[k]!); a.max[k] = Math.max(a.max[k]!, b.max[k]!); }
      groups.splice(j, 1);
      changed = true;
      break outer;
    }
  }
}
groups.sort((a, b) => a.min[axis]! - b.min[axis]!);
const fmt = (v: number[]) => v.map((x) => x.toFixed(3)).join(", ");
console.log(`${basename(file)}: ${comps.size} welded components -> ${groups.length} groups (ordered by ${"xyz"[axis]})`);
groups.forEach((g, i) => console.log(`  [${i}] tris=${g.tris.length} min=(${fmt(g.min)}) max=(${fmt(g.max)})`));
if (probe) process.exit(0);

const attrs = prim.listSemantics();
for (const [gi, g] of groups.entries()) {
  const out = new Document();
  const buf = out.createBuffer();
  const used = new Map<number, number>();
  const order: number[] = [];
  const newIdx: number[] = [];
  for (const t of g.tris) for (let k = 0; k < 3; k++) {
    const v = ia[t * 3 + k]!;
    let m = used.get(v);
    if (m === undefined) { m = order.length; used.set(v, m); order.push(v); }
    newIdx.push(m);
  }
  const p = out.createPrimitive();
  for (const sem of attrs) {
    const src = prim.getAttribute(sem)!;
    const size = src.getElementSize();
    const arr = new (src.getArray()!.constructor as new (n: number) => Float32Array<ArrayBuffer>)(order.length * size);
    const tmp = new Array<number>(size).fill(0);
    // the parts sit side by side in the file: each is centred on its own x and z (y stays, the pieces are about as high as they are low), as the game places a model by its origin
    const shift = sem === "POSITION" ? [(g.min[0]! + g.max[0]!) / 2, 0, (g.min[2]! + g.max[2]!) / 2] : [0, 0, 0];
    order.forEach((v, o) => { src.getElement(v, tmp); for (let k = 0; k < size; k++) tmp[k] = tmp[k]! - (shift[k] ?? 0); arr.set(tmp, o * size); });
    p.setAttribute(sem, out.createAccessor().setType(src.getType()).setArray(arr).setBuffer(buf).setNormalized(src.getNormalized()));
  }
  p.setIndices(out.createAccessor().setType("SCALAR").setArray(new Uint32Array(newIdx)).setBuffer(buf));
  const srcMat = prim.getMaterial();
  if (srcMat) {
    // clone the material and its textures into the new document
    const m = out.createMaterial(srcMat.getName())
      .setBaseColorFactor(srcMat.getBaseColorFactor()).setMetallicFactor(srcMat.getMetallicFactor()).setRoughnessFactor(srcMat.getRoughnessFactor())
      .setEmissiveFactor(srcMat.getEmissiveFactor()).setAlphaMode(srcMat.getAlphaMode()).setAlphaCutoff(srcMat.getAlphaCutoff()).setDoubleSided(srcMat.getDoubleSided());
    const tex = (t: ReturnType<typeof srcMat.getBaseColorTexture>) => t ? out.createTexture(t.getName()).setImage(t.getImage()!).setMimeType(t.getMimeType()) : null;
    m.setBaseColorTexture(tex(srcMat.getBaseColorTexture()));
    m.setNormalTexture(tex(srcMat.getNormalTexture()));
    m.setMetallicRoughnessTexture(tex(srcMat.getMetallicRoughnessTexture()));
    m.setOcclusionTexture(tex(srcMat.getOcclusionTexture()));
    m.setEmissiveTexture(tex(srcMat.getEmissiveTexture()));
    p.setMaterial(m);
  }
  const me = out.createMesh(`part${gi}`).addPrimitive(p);
  const node = out.createNode(`part${gi}`).setMesh(me);
  out.createScene("Scene").addChild(node);
  await out.transform(prune(), dedup());
  const name = names[gi] ?? `${basename(file, ".glb")}_${gi}`;
  mkdirSync(outDir, { recursive: true });
  await io.write(join(outDir, `${name}.glb`), out);
  console.log(`wrote ${join(outDir, `${name}.glb`)}`);
}
