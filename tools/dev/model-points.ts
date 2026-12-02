import { readFileSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import type { Vec3 } from "../../src/data/equipment-detect";

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });

/** All vertices of a model file in its own frame (every node's world matrix applied), as the registry loads it. Used by `detect-sockets.ts` and `tests/unit/equipment-geometry.test.ts`. */
export async function readPoints(file: string): Promise<Vec3[]> {
  await MeshoptDecoder.ready;
  const doc = await io.readBinary(new Uint8Array(readFileSync(file)));
  const pts: Vec3[] = [];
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
        const [x, y, z] = v as Vec3;
        pts.push([m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!]);
      }
    }
  }
  return pts;
}
