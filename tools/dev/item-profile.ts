/**
 * Prints the shape of the weapons and shields (`wpn_*` of the registry, the models the editor's auto position needs sockets for): bounds and, along the long axis, the widest extent in x and z per slice,
 * so that the grip (the thin part), the head and the tip can be told apart. Usage: npx tsx tools/dev/item-profile.ts [key ...]
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";

const wanted = process.argv.slice(2);
// a path to a .glb is profiled as it is (a source file that is not in the registry yet); keys name the built models of the registry
const files = wanted.filter((a) => a.endsWith(".glb"));
const roots = files.length ? [""] : ["public/assets/models-original", "public/assets-packs/fantastic/models-original"];
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
await MeshoptDecoder.ready;
const SLICES = 16;
for (const root of roots) {
  for (const file of files.length ? files : readdirSync(root).filter((f) => f.startsWith("wpn_") && f.endsWith(".glb"))) {
    const key = file.replace(/^.*[\/]/, "").slice(0, -4);
    if (!files.length && wanted.length && !wanted.includes(key)) continue;
    const doc = await io.readBinary(new Uint8Array(readFileSync(files.length ? file : join(root, file))));
    const pts: [number, number, number][] = [];
    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh();
      if (!mesh) continue;
      const m = node.getWorldMatrix();
      for (const prim of mesh.listPrimitives()) {
        const pos = prim.getAttribute("POSITION");
        if (!pos) continue;
        const v = [0, 0, 0];
        for (let i = 0; i < pos.getCount(); i++) {
          pos.getElement(i, v);
          const [x, y, z] = v as [number, number, number];
          pts.push([m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!]);
        }
      }
    }
    const lo = [0, 1, 2].map((a) => Math.min(...pts.map((p) => p[a]!)));
    const hi = [0, 1, 2].map((a) => Math.max(...pts.map((p) => p[a]!)));
    console.log(`\n${root.includes("packs") ? "[fantastic] " : ""}${key}: ${pts.length} vertices, min ${lo.map((n) => n!.toFixed(2)).join(" ")}, max ${hi.map((n) => n!.toFixed(2)).join(" ")}`);
    // the long axis is the one with the largest extent; slices along it show width (the larger of the other two extents) and the offset of the slice's middle from the axis
    const ext = [0, 1, 2].map((a) => hi[a]! - lo[a]!);
    const axis = ext.indexOf(Math.max(...ext));
    const others = [0, 1, 2].filter((a) => a !== axis);
    const lines: string[] = [];
    for (let s = 0; s < SLICES; s++) {
      const a = lo[axis]! + ((hi[axis]! - lo[axis]!) * s) / SLICES;
      const b = lo[axis]! + ((hi[axis]! - lo[axis]!) * (s + 1)) / SLICES;
      const inSlice = pts.filter((p) => p[axis]! >= a && p[axis]! <= b);
      if (!inSlice.length) {
        lines.push(`  ${a.toFixed(2)}..${b.toFixed(2)} empty`);
        continue;
      }
      const w = others.map((o) => {
        const l = Math.min(...inSlice.map((p) => p[o]!));
        const h = Math.max(...inSlice.map((p) => p[o]!));
        return `${"xyz"[o]} ${l.toFixed(2)}..${h.toFixed(2)}`;
      });
      lines.push(`  ${"xyz"[axis]} ${a.toFixed(2)}..${b.toFixed(2)}  ${w.join("   ")}  (${inSlice.length})`);
    }
    console.log(`long axis ${"xyz"[axis]}`);
    console.log(lines.join("\n"));
  }
}
