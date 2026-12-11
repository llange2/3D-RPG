/**
 * Model stage of the asset pipeline. Reads the original glb/obj models, keeps only the base colour texture
 * (WebP), decimates the geometry to a triangle budget and writes small glb files plus a registry (models.json).
 * OBJ files are converted by a small parser here because their .mtl files in the old project are broken;
 * the texture is the image with the same name next to the OBJ.
 *
 * One profile, `original`: no triangle budget and no texture downscale (~470 MB, `public/assets/models-original`). The low-poly set and the profile that
 * wrote it are gone (bug_fix_68).
 */
import { existsSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { Document, Logger, NodeIO, getBounds, type Primitive, type TypedArray } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTTextureWebP } from "@gltf-transform/extensions";
import { dedup, prune, resample, simplify, weld } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import { FANTASTIC_MONSTER_MODELS, FANTASTIC_REPLACEMENT_MODELS, USER_MONSTER_MODELS, type UserMonsterModel } from "../../src/data/monster-models";
import { PACK_EQUIPMENT } from "../../src/data/equipment";
import { FANTASTIC_PERSONAS, PERSONAS, personaModelId } from "../../src/data/personas";
import { OLD, OUT, PACK, PACK_SOURCES, ROOT, ensureDir, mb, pool, upToDate } from "./lib";

const OBJ_DIR = join(OLD, "objects");
/**
 * The user's own models (floors, ceilings, a wall, the village, the castle, the cottage, the pirate ship, the lantern), made after the old game: not part of
 * `old_code`. They are the sources of these models and live in the repository (the `.ignore/3D Models` folder they came from was only a hand-over folder).
 */
const NEW_DIR = PACK_SOURCES ? join(PACK_SOURCES, "models") : join(ROOT, "tools", "assets", "sources", "models");
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

/** `new:` in front of a source names a file of the user's own models folder, anything else lies in the old game's objects. */
const NEW_PREFIX = "new:";
const CLASSIC_NEW_DIR = join(ROOT, "tools", "assets", "sources", "models");
/** A pack build looks in its own folder first and then in Classic's (1.3.5: the Paladin's file is Classic's and is only built again with the grips of Fantastic Islands). */
const sourcePath = (source: string): string => {
  if (!source.startsWith(NEW_PREFIX)) return join(OBJ_DIR, source);
  const own = join(NEW_DIR, source.slice(NEW_PREFIX.length));
  return PACK_SOURCES && !existsSync(own) ? join(CLASSIC_NEW_DIR, source.slice(NEW_PREFIX.length)) : own;
};

export interface ModelSpec {
  key: string;
  /** Path relative to resources/objects (without folder prefix for the objects root), or `new:<file>` in the user's models folder (`tools/assets/sources/models`). */
  source: string;
  /**
   * Turns the model about the x axis (degrees) before anything else. The slabs of the user's floors and ceilings come out of the modelling tool
   * standing upright (the thin side along z); +90 lays one down with its z side facing down (a ceiling, whose relief hangs into the room), -90 with
   * its z side facing up (a floor).
   */
  rotateX?: number;
  /**
   * Keep the normal map (the pipeline drops it from every other model: flat matte look). For a slab whose relief is in the map and not in the mesh:
   * the city's floor tiles are flat triangles, their joints, bevels and engraved patterns are only in the normal map.
   */
  keepNormalMap?: boolean;
  /** Turns the model about the vertical axis (degrees), for a model that was made facing another way than the old one. */
  rotateY?: number;
  /** Grows the model about its origin by this factor (1.3.4: the user's weapon files come half as long as the old ones, 0.95 against 1.9 high, and the grips of the monsters are measured for the long ones). */
  scale?: number;
  /** Grows or shrinks the model about its origin until its longest side (after the turns) is this long; replaces `scale`. For the weapons the user uploads in the grip editor: nobody knows their size beforehand. */
  fitLength?: number;
  /** Moves the model along y (item units, after it is sized): a new model whose handle lies elsewhere than the old one's takes the old grips of the monsters over when its grip point is brought to the old place. */
  shiftY?: number;
  /** Turns the model about the z axis (degrees) first of all, before `rotateX` and `rotateY`: the bow of the Archer comes out of the modelling tool slanted by 45 degrees. */
  rotateZ?: number;
  /** Moves the model along x (item units, after it is sized): the new tavern sign is centred on its origin, the old one hung with its middle 2.0 out (1.3.15). */
  shiftX?: number;
  /**
   * 1.3.15: sizes a model for the item table of the old game. The table stretches a model per axis (`scale3`, the Large stone head 1.5 x 1.7 x 1.5), the files of the user are made for a uniform size: the
   * model is grown to `finalHeight` AFTER the table's stretch (`table`), i.e. its proportions stay those of the file whatever the table says.
   */
  finalHeight?: number;
  table?: readonly [number, number, number];
  /** The lowest point of the model (item units) after it is sized: the old models stand on the floor with their lowest point at the table's `y` minus the stretched half height, the new ones are put there too. */
  bottom?: number;
  /**
   * 1.3.15 (Fantastic Islands' chests): the file holds the lid lifted off the body (two groups of triangles with a gap between them in y). `body` keeps the body, `lid` keeps the lid with its origin on the hinge (the
   * back edge of its underside), lowered onto the body, `whole` keeps both with the lid lowered onto the body: a closed chest. The register of a lid carries `pivot`, the place of its hinge in the body's coordinates.
   */
  chest?: "body" | "lid" | "whole";
  /**
   * Base colour (linear 0 to 1) for a source that has no material at all: the lion of the decorations comes as bare geometry and would show in the engine's default grey.
   * Parts that do have a material keep it.
   */
  tint?: [number, number, number];
  /**
   * A texture of `public/assets/tex` (file name) whose average colour the model's colour texture is brought to, channel by channel (bug_fix_85: the user's broken walls came in a brown-grey
   * stone that stood out of the green walls round them). Only the colour changes, the relief of the stones stays.
   */
  matchColour?: string;
  /** Brightness and saturation factors of the colour texture (sharp's `modulate`): the scythe came brighter and redder than the Hollow Scarecrow it hangs in the hand of (bug_fix_85). */
  modulate?: { brightness?: number; saturation?: number };
  maxTris: number;
  texSize: number;
  /** Keep skins and animations (monsters, NPCs). */
  animated?: boolean;
  /** Take the rig and the clips out of a file that stands as a static prop: it keeps the shape of its bind pose. */
  dropSkin?: boolean;
  /** Renames clips of the file (`from` -> `to`) to the names the monster renderer looks for (`Walking`, `Running`, `Dead`, `Alert`, an attack name of `ATTACK_NAMES`): the Rime Wolf's file comes with `dog_walk` and `wolf_dead`. */
  renameClips?: Readonly<Record<string, string>>;
  /** Lifts the figure so that its lowest point (in the bind pose) is at 0: for an animated file whose origin is its middle, not its feet. */
  groundIt?: boolean;
  /**
   * Shading of the rebuilt normals. `crease` (the default) smooths what bends gently and keeps edges sharper than `CREASE_ANGLE`, so statues
   * and trees lose the faceted look of the reduced meshes while walls and boxes stay crisp. `flat` shows every triangle, `smooth` averages
   * everything (the default for animated models).
   */
  normals?: "flat" | "smooth" | "crease";
  /** OBJ only: texture file (relative to resources) for models whose .mtl and image next to the file are missing. */
  texture?: string;
  /** Names of glTF nodes to leave out (a model that carries a floor slab the game draws itself). */
  drop?: string[];
  /**
   * Leave out the triangles that lie flat at the bottom or the top of the model. The rounded inner corner of the spaceship has a cap there over the room's side of its
   * arc, and the floor quad and the ceiling quad of its cell lie in the same planes: the cap showed the wall's texture in the ceiling (and the floor) of the curve.
   */
  dropFlat?: boolean;
  /** Keep the triangle budget in the `original` profile too (models the game instances by the hundred). */
  capped?: boolean;
  /**
   * Thin double-sided sheets (the petals of a flower): keep the source's own normals, simplify with the borders locked and a small error, and leave the winding alone. The generic path drops the normals,
   * collapses the open petals (holes) and rebuilds the normals and the winding from a volume that a flat sheet does not have (black patches on the petals, bug_fix_81).
   */
  plant?: boolean;
  /**
   * Rebuild the model as a grid of `cells` x `cells` squares whose heights are averaged from the source (a bumpy slab such as the
   * old dirt tile) and whose texture coordinates run flat over a window of `uvSpan` of the texture. For models whose texture is a
   * baked atlas, one island per lump: no simplifier keeps those together, triangles end up on the wrong island.
   */
  heightfield?: { cells: number; uvSpan: number };
}

export type ModelProfile = "original";

/**
 * Where a profile writes. The registry names must match `registryFile` in src/render/modelSet.ts (tests/unit/assets.test.ts
 * compares them); `file` in the registries is relative to the asset root, so the game needs nothing else to tell the sets apart.
 */
export const PROFILES: Record<ModelProfile, { dir: string; staticRegistry: string; monsterRegistry: string; webpQuality: number }> = {
  original: { dir: "models-original", staticRegistry: "models.static.original.json", monsterRegistry: "models.monsters.original.json", webpQuality: 90 },
};

export interface ModelInfo {
  file: string;
  tris: number;
  bytes: number;
  /** Bounding box of the default scene: [minX,minY,minZ,maxX,maxY,maxZ]. */
  bounds: [number, number, number, number, number, number];
  animations: string[];
  /** Top of the slab a tile model stands on (model units); 0 for animated models. */
  groundTop: number;
  /** A chest's lid (`ModelSpec.chest`): where its hinge lies in the coordinates of the chest's body (the lid's own origin is the hinge), in model units. */
  pivot?: [number, number, number];
  /**
   * Height (model units) of the upward facing plane that holds most of the area: the face of a floor tile, as opposed to `bounds[4]`, which is the
   * tip of its highest engraving. A floor tile is set by this height, or its face lies under the flat floor quad and only the engravings show.
   */
  surface?: number;
  /** Converted from OBJ: these render inside-out in Babylon and need their faces flipped at load time. */
  fromObj: boolean;
  /**
   * Mean brightness of the colour texture(s), 0 to 1 (luma of the stored values). The old textures are painted dark, a sapphire
   * chest averages 0.04 and a fountain 0.26, and the game draws a model with the factor that brings it to a common brightness.
   */
  mean?: number;
}

/**
 * The mean colour of the brighter half of the pixels of a picture (the faces of the stones, not the mortar between them: a wall texture is full of dark joints and the broken pieces are
 * nearly all stone, so the plain mean of the wall is too dark and too grey a target, bug_fix_86).
 */
async function brightMean(input: string | Buffer): Promise<[number, number, number]> {
  const { data, info } = await sharp(input).removeAlpha().resize(256, 256, { fit: "inside" }).raw().toBuffer({ resolveWithObject: true });
  const luma: number[] = [];
  for (let i = 0; i < data.length; i += info.channels) luma.push(0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!);
  const threshold = [...luma].sort((a, b) => a - b)[Math.floor(luma.length / 2)]!;
  const sum: [number, number, number] = [0, 0, 0];
  let n = 0;
  luma.forEach((l, k) => {
    if (l < threshold) return;
    for (let c = 0; c < 3; c++) sum[c]! += data[k * info.channels + c]!;
    n++;
  });
  return [sum[0] / n, sum[1] / n, sum[2] / n];
}

/** Mean luma (0 to 1) of the colour textures of a document, or undefined when it has none. */
async function meanBrightness(doc: Document, fromColour = false): Promise<number | undefined> {
  const means: number[] = [];
  for (const tex of doc.getRoot().listTextures()) {
    const image = tex.getImage();
    if (!image) continue;
    const { channels } = await sharp(Buffer.from(image)).removeAlpha().stats();
    means.push((0.299 * channels[0]!.mean + 0.587 * channels[1]!.mean + 0.114 * channels[2]!.mean) / 255);
  }
  // a model without textures is as bright as its base colours (the tinted lion; the other textureless models keep the default boost)
  if (means.length === 0 && fromColour) {
    for (const mat of doc.getRoot().listMaterials()) {
      const [r, g, b] = mat.getBaseColorFactor();
      means.push(0.299 * r! + 0.587 * g! + 0.114 * b!);
    }
  }
  return means.length > 0 ? Math.round((means.reduce((a, b) => a + b, 0) / means.length) * 1000) / 1000 : undefined;
}

// ---------------------------------------------------------------- OBJ reader

interface ObjMesh {
  positions: number[];
  uvs: number[];
  normals: number[];
  indices: number[];
}

function parseObj(text: string): ObjMesh {
  const pos: number[][] = [];
  const uv: number[][] = [];
  const nrm: number[][] = [];
  const out: ObjMesh = { positions: [], uvs: [], normals: [], indices: [] };
  const lookup = new Map<string, number>();
  const vertex = (token: string): number => {
    const hit = lookup.get(token);
    if (hit !== undefined) return hit;
    const [vi, ti, ni] = token.split("/").map((s) => (s === "" || s === undefined ? NaN : Number(s)));
    const p = pos[vi! < 0 ? pos.length + vi! : vi! - 1]!;
    out.positions.push(p[0]!, p[1]!, p[2]!);
    if (ti !== undefined && !Number.isNaN(ti)) {
      const t = uv[ti < 0 ? uv.length + ti : ti - 1]!;
      out.uvs.push(t[0]!, 1 - t[1]!); // OBJ origin is bottom-left, glTF top-left
    } else out.uvs.push(0, 0);
    if (ni !== undefined && !Number.isNaN(ni)) {
      const n = nrm[ni < 0 ? nrm.length + ni : ni - 1]!;
      out.normals.push(n[0]!, n[1]!, n[2]!);
    } else out.normals.push(0, 1, 0);
    const id = out.positions.length / 3 - 1;
    lookup.set(token, id);
    return id;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("v ")) pos.push(line.slice(2).trim().split(/\s+/).map(Number));
    else if (line.startsWith("vt ")) uv.push(line.slice(3).trim().split(/\s+/).map(Number));
    else if (line.startsWith("vn ")) nrm.push(line.slice(3).trim().split(/\s+/).map(Number));
    else if (line.startsWith("f ")) {
      const tokens = line.slice(2).trim().split(/\s+/);
      const ids = tokens.map(vertex);
      for (let i = 1; i < ids.length - 1; i++) out.indices.push(ids[0]!, ids[i]!, ids[i + 1]!);
    }
  }
  return out;
}

function findTexture(objPath: string): string | null {
  const base = objPath.slice(0, -extname(objPath).length);
  return [".jpg", ".png", ".jpeg"].map((e) => base + e).find((p) => existsSync(p)) ?? null;
}

async function docFromObj(objPath: string, textureFile?: string): Promise<Document> {
  const mesh = parseObj(readFileSync(objPath, "utf-8"));
  const doc = new Document();
  const buffer = doc.createBuffer();
  const prim = doc
    .createPrimitive()
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(new Float32Array(mesh.positions)).setBuffer(buffer))
    .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(new Float32Array(mesh.normals)).setBuffer(buffer))
    .setAttribute("TEXCOORD_0", doc.createAccessor().setType("VEC2").setArray(new Float32Array(mesh.uvs)).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(mesh.indices)).setBuffer(buffer));
  const material = doc.createMaterial(basename(objPath, ".obj")).setMetallicFactor(0).setRoughnessFactor(1);
  const texPath = textureFile ? join(OLD, textureFile) : findTexture(objPath);
  if (texPath && existsSync(texPath)) {
    const texture = doc.createTexture(basename(texPath)).setImage(new Uint8Array(readFileSync(texPath))).setMimeType(texPath.endsWith(".png") ? "image/png" : "image/jpeg");
    material.setBaseColorTexture(texture);
  }
  prim.setMaterial(material);
  const meshNode = doc.createMesh(basename(objPath, ".obj")).addPrimitive(prim);
  const node = doc.createNode(basename(objPath, ".obj")).setMesh(meshNode);
  doc.createScene().addChild(node);
  return doc;
}

// ---------------------------------------------------------------- processing

function triCount(doc: Document): number {
  let tris = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives() as Primitive[]) {
      tris += Math.floor((prim.getIndices()?.getCount() ?? prim.getAttribute("POSITION")?.getCount() ?? 0) / 3);
    }
  }
  return tris;
}

/** Removes every triangle whose three corners lie in the lowest or the highest horizontal plane of its primitive (`ModelSpec.dropFlat`). */
function dropFlatTriangles(doc: Document): void {
  const v: number[] = [];
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives() as Primitive[]) {
      const pos = prim.getAttribute("POSITION");
      const idx = prim.getIndices();
      if (!pos || !idx) continue;
      let min = Infinity;
      let max = -Infinity;
      for (let i = 0; i < pos.getCount(); i++) {
        const y = pos.getElement(i, v)[1]!;
        min = Math.min(min, y);
        max = Math.max(max, y);
      }
      const eps = 1e-4;
      const kept: number[] = [];
      for (let k = 0; k < idx.getCount(); k += 3) {
        const tri = [idx.getScalar(k), idx.getScalar(k + 1), idx.getScalar(k + 2)] as const;
        const ys = tri.map((i) => pos.getElement(i, v)[1]!);
        const flat = Math.abs(ys[0]! - ys[1]!) < eps && Math.abs(ys[0]! - ys[2]!) < eps && (Math.abs(ys[0]! - min) < eps || Math.abs(ys[0]! - max) < eps);
        if (!flat) kept.push(...tri);
      }
      idx.setArray(new Uint32Array(kept));
    }
  }
}

/** The hinge of every chest lid built in this run, in model units before the scale (`ModelSpec.chest`); `buildModel` writes it, scaled, into the lid's register entry. */
const hinges = new Map<string, [number, number, number]>();

/**
 * The chests of Fantastic Islands (1.3.15) come as one primitive whose lid hangs above the body with a gap between them. The largest gap in y between the triangles tells the two apart; the lid is lowered onto the
 * body (its lowest point on the body's highest) and, for `lid`, moved so that its origin is the hinge: the back edge (lowest z) of its underside.
 */
function splitChest(doc: Document, spec: ModelSpec): void {
  const part = spec.chest!;
  const v: number[] = [];
  const mesh = doc.getRoot().listMeshes()[0];
  const prim = mesh?.listPrimitives()[0];
  const pos = prim?.getAttribute("POSITION");
  const idx = prim?.getIndices();
  if (!mesh || !prim || !pos || !idx) throw new Error(`${spec.key}: no chest geometry`);
  // the gap: the largest empty stretch of y between the vertices that triangles use
  const used = [...new Set(Array.from({ length: idx.getCount() }, (_, k) => idx.getScalar(k)))];
  const ys = used.map((i) => pos.getElement(i, v)[1]!).sort((a, b) => a - b);
  let gap = 0;
  let split = 0;
  for (let k = 1; k < ys.length; k++) if (ys[k]! - ys[k - 1]! > gap) [gap, split] = [ys[k]! - ys[k - 1]!, (ys[k]! + ys[k - 1]!) / 2];
  if (gap < 0.05) throw new Error(`${spec.key}: no gap between lid and body (${gap.toFixed(3)})`);
  const lidTris: number[] = [];
  const bodyTris: number[] = [];
  for (let k = 0; k < idx.getCount(); k += 3) {
    const tri = [idx.getScalar(k), idx.getScalar(k + 1), idx.getScalar(k + 2)];
    (pos.getElement(tri[0]!, v)[1]! > split ? lidTris : bodyTris).push(...tri);
  }
  // the rims, not the extremes: the Sapphire chest's latch hangs 0.02 under the lid's rim, and the lid, lowered by that, stood 0.04 (in the end) over the body; the rim is where many vertices lie in a thin band (1.3.16)
  const bodyPts = [...new Set(bodyTris)].map((i) => [...pos.getElement(i, v)]);
  const lidPts = [...new Set(lidTris)].map((i) => [...pos.getElement(i, v)]);
  const rimEdge = (ys: number[], dir: 1 | -1): number => {
    const first = dir > 0 ? Math.min(...ys) : Math.max(...ys);
    const bins = new Map<number, number>();
    for (const y of ys) bins.set(Math.floor(Math.abs(y - first) / 0.005), (bins.get(Math.floor(Math.abs(y - first) / 0.005)) ?? 0) + 1);
    for (let b = 0; b < 40; b++) if ((bins.get(b) ?? 0) >= 30) return first + dir * b * 0.005;
    return first;
  };
  const bodyTop = rimEdge(bodyPts.map((p) => p[1]!), -1);
  const lidBottom = rimEdge(lidPts.map((p) => p[1]!), 1);
  const lidBack = Math.min(...lidPts.filter((p) => p[1]! < lidBottom + 0.03).map((p) => p[2]!));
  const semantics = prim.listSemantics();
  const make = (tris: number[], offset: readonly [number, number, number]): Primitive => {
    const keep = [...new Set(tris)].sort((a, b) => a - b);
    const at = new Map(keep.map((old, n) => [old, n]));
    const out = doc.createPrimitive().setMaterial(prim.getMaterial());
    for (const s of semantics) {
      const a = prim.getAttribute(s)!;
      const size = a.getElementSize();
      const arr = new Float32Array(keep.length * size);
      const e: number[] = [];
      keep.forEach((old, n) => {
        a.getElement(old, e);
        for (let c = 0; c < size; c++) arr[n * size + c] = e[c]! + (s === "POSITION" ? offset[c]! : 0);
      });
      out.setAttribute(s, doc.createAccessor().setType(a.getType()).setArray(arr));
    }
    return out.setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(tris.map((t) => at.get(t)!))));
  };
  const down = bodyTop - lidBottom;
  const keepBody = part === "body" || part === "whole";
  const keepLid = part === "lid" || part === "whole";
  const made: Primitive[] = [];
  if (keepBody) made.push(make(bodyTris, [0, 0, 0]));
  // the lid: onto the body (`whole`), or with its origin on the hinge (`lid`)
  if (keepLid) made.push(make(lidTris, part === "lid" ? [0, -lidBottom, -lidBack] : [0, down, 0]));
  for (const p of mesh.listPrimitives()) mesh.removePrimitive(p);
  for (const p of made) mesh.addPrimitive(p);
  prim.dispose();
  if (part === "lid") hinges.set(spec.key, [0, bodyTop, lidBack]);
}

async function processDoc(doc: Document, spec: ModelSpec, profile: ModelProfile): Promise<void> {
  doc.setLogger(new Logger(Logger.Verbosity.WARN));
  for (const node of doc.getRoot().listNodes()) if (spec.drop?.includes(node.getName())) node.dispose();
  if (spec.chest) splitChest(doc, spec);
  if (spec.dropFlat) dropFlatTriangles(doc);
  if (spec.renameClips) for (const anim of doc.getRoot().listAnimations()) anim.setName(spec.renameClips[anim.getName()] ?? anim.getName());
  if (spec.dropSkin) {
    // a figure that stands as a static prop (the Capybara of Fantastic Islands comes with a rig and an idle clip the prop renderer does not play): it keeps its shape as the bind pose has it
    for (const anim of doc.getRoot().listAnimations()) anim.dispose();
    for (const node of doc.getRoot().listNodes()) if (node.getSkin()) node.setSkin(null);
    for (const skin of doc.getRoot().listSkins()) skin.dispose();
    for (const mesh of doc.getRoot().listMeshes()) {
      for (const prim of mesh.listPrimitives()) {
        prim.setAttribute("JOINTS_0", null);
        prim.setAttribute("WEIGHTS_0", null);
      }
    }
  }
  // (an explicit `rotateY: 0` counts: it replaces the turn the file carries on its root node, which a missing one keeps)
  if (spec.rotateX || spec.rotateY !== undefined || spec.rotateZ) {
    // a rotation on the nodes that hang directly under the scene: the geometry stays as it is, bounds and ground top read the world matrix
    const half = (deg: number) => [Math.sin((deg * Math.PI) / 360), Math.cos((deg * Math.PI) / 360)] as const;
    const [sx, cx] = half(spec.rotateX ?? 0);
    const [sy, cy] = half(spec.rotateY ?? 0);
    const [sz, cz] = half(spec.rotateZ ?? 0);
    // qy * qx * qz: first about z, then about x, then about the vertical axis (without rotateZ this is the old [cy * sx, sy * cx, -sy * sx, cy * cx])
    const mul = (a: readonly [number, number, number, number], b: readonly [number, number, number, number]): [number, number, number, number] => [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ];
    const q = mul([0, sy, 0, cy], mul([sx, 0, 0, cx], [0, 0, sz, cz]));
    for (const scene of doc.getRoot().listScenes()) for (const node of scene.listChildren()) node.setRotation(q);
  }
  let scale = spec.scale;
  if (spec.fitLength !== undefined) {
    // (the bounds read the world matrices, so the turns above are in)
    const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]!;
    const b = getBounds(scene);
    const longest = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
    if (longest > 0) scale = Math.round((spec.fitLength / longest) * 10000) / 10000;
  }
  if (scale !== undefined && scale !== 1) {
    // the nodes under the scene grow about the origin (translation and scale both), so the model keeps its shape and the grip point of a weapon stays where its own origin is
    for (const scene of doc.getRoot().listScenes()) {
      for (const node of scene.listChildren()) {
        const [tx, ty, tz] = node.getTranslation();
        const [kx, ky, kz] = node.getScale();
        node.setTranslation([tx * scale, ty * scale, tz * scale]);
        node.setScale([kx * scale, ky * scale, kz * scale]);
      }
    }
  }
  if (spec.finalHeight !== undefined) {
    // the item table stretches the model per axis afterwards: the factors that undo it are folded in, so that the height of the file's proportions ends up `finalHeight` high
    const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]!;
    const b = getBounds(scene);
    const k = spec.finalHeight / (b.max[1] - b.min[1]);
    const t = spec.table ?? [1, 1, 1];
    const f = [k / t[0], k / t[1], k / t[2]] as const;
    for (const node of scene.listChildren()) {
      const [tx, ty, tz] = node.getTranslation();
      const [kx, ky, kz] = node.getScale();
      node.setTranslation([tx * f[0], ty * f[1], tz * f[2]]);
      node.setScale([kx * f[0], ky * f[1], kz * f[2]]);
    }
  }
  if (spec.shiftY || spec.shiftX) {
    for (const scene of doc.getRoot().listScenes()) {
      for (const node of scene.listChildren()) {
        const [x, y, z] = node.getTranslation();
        node.setTranslation([x + (spec.shiftX ?? 0), y + (spec.shiftY ?? 0), z]);
      }
    }
  }
  if (spec.bottom !== undefined) {
    for (const scene of doc.getRoot().listScenes()) {
      const lowest = getBounds(scene).min[1];
      for (const node of scene.listChildren()) {
        const [x, y, z] = node.getTranslation();
        node.setTranslation([x, y + spec.bottom - lowest, z]);
      }
    }
  }
  if (spec.groundIt) {
    // an animated figure stands with its feet at the origin (the renderer lifts only the static ones): a file that is centred on its middle sinks half into the floor, so its lowest point is brought to 0
    for (const scene of doc.getRoot().listScenes()) {
      const lowest = getBounds(scene).min[1];
      for (const node of scene.listChildren()) {
        const [x, y, z] = node.getTranslation();
        node.setTranslation([x, y - lowest, z]);
      }
    }
  }
  if (spec.heightfield) heightfieldDoc(doc, spec.heightfield.cells, spec.heightfield.uvSpan);
  if (spec.tint) {
    const tinted = doc.createMaterial(`${spec.key}_tint`).setBaseColorFactor([...spec.tint, 1]).setMetallicFactor(0).setRoughnessFactor(1);
    for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) if (!prim.getMaterial()) prim.setMaterial(tinted);
  }
  doc.createExtension(EXTTextureWebP).setRequired(false);
  // flat matte look: drop normal, roughness, occlusion and emissive maps, keep the colour
  for (const mat of doc.getRoot().listMaterials()) {
    if (!spec.keepNormalMap) mat.setNormalTexture(null);
    mat.setOcclusionTexture(null).setMetallicRoughnessTexture(null).setEmissiveTexture(null);
    mat.setMetallicFactor(0).setRoughnessFactor(1).setEmissiveFactor([0, 0, 0]);
  }
  await doc.transform(prune());

  // scale every base colour texture to the budget and convert to WebP
  const reference = spec.matchColour ? await brightMean(join(ROOT, "public", "assets", "tex", spec.matchColour)) : null;
  for (const tex of doc.getRoot().listTextures()) {
    const image = tex.getImage();
    if (!image) continue;
    let pipeline = sharp(Buffer.from(image)).resize(spec.texSize, spec.texSize, { fit: "inside", withoutEnlargement: true }).removeAlpha();
    if (reference) {
      const own = await brightMean(Buffer.from(image));
      pipeline = pipeline.linear([0, 1, 2].map((i) => reference[i]! / Math.max(1, own[i]!)), [0, 0, 0]);
    }
    if (spec.modulate) pipeline = pipeline.modulate(spec.modulate);
    const out = await pipeline
      .webp({ quality: PROFILES[profile].webpQuality, effort: 4 })
      .toBuffer();
    tex.setImage(new Uint8Array(out)).setMimeType("image/webp");
  }

  await MeshoptSimplifier.ready;
  // Flat-shaded sources have one normal per face, which splits every vertex and leaves the simplifier nothing to
  // collapse. Normals are therefore dropped first and rebuilt after simplification.
  if (!spec.plant) for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) prim.setAttribute("NORMAL", null);
  await doc.transform(weld());
  const before = triCount(doc);
  const steps = [];
  // error is the largest tolerated deviation relative to the model size; a generous value lets the triangle budget decide
  if (before > spec.maxTris) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio: spec.maxTris / before, error: spec.plant ? 0.02 : 0.35, lockBorder: !!spec.plant }));
  steps.push(dedup(), prune());
  await doc.transform(...steps.splice(0));
  // The simplifier stops short of the target on models with loose parts (bone piles, rubble). Models up to HEAVY triangles
  // are accepted as they come out; only the outliers above that are asked again for what is left.
  const HEAVY = 4500;
  for (let pass = 0; pass < 3 && !spec.animated; pass++) {
    const now = triCount(doc);
    if (now <= Math.max(HEAVY, spec.maxTris * 1.25)) break;
    await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: spec.maxTris / now, error: 0.5 + pass * 0.25, lockBorder: false }), prune());
  }
  // last resort for noisy organic meshes: the sloppy simplifier ignores UV seams and always reaches its target
  if (!spec.animated && triCount(doc) > Math.max(HEAVY, spec.maxTris * 1.5)) {
    const total = triCount(doc);
    console.log(`  ${spec.key}: ${total} triangles after normal passes, budget ${spec.maxTris}: sloppy pass`);
    for (const mesh of doc.getRoot().listMeshes()) {
      for (const prim of mesh.listPrimitives()) {
        const idx = prim.getIndices();
        const pos = prim.getAttribute("POSITION");
        if (!idx || !pos) continue;
        const own = Math.floor(idx.getCount() / 3);
        const target = Math.max(12, Math.floor((own / total) * spec.maxTris)) * 3;
        const [simpler] = MeshoptSimplifier.simplifySloppy(Uint32Array.from(idx.getArray() as ArrayLike<number>), pos.getArray() as Float32Array, 3, null, target, 0.9);
        idx.setArray(new Uint32Array(simpler));
      }
    }
    await doc.transform(prune());
  }
  if (spec.animated) steps.push(resample({ tolerance: 0.001 }));
  await doc.transform(...steps);
  // a height grid is an open surface: its signed volume says nothing about which way it faces, and it was built facing up
  if (!spec.animated && !spec.heightfield && !spec.plant) {
    const flipped = fixWinding(doc);
    if (flipped > 0) console.log(`  ${spec.key}: flipped winding of ${flipped} primitive(s)`);
  }
  if (spec.plant) return;
  const mode = spec.normals ?? (spec.animated ? "smooth" : "crease");
  computeNormals(doc, mode);
  // the creased normals were written per triangle corner: vertices that came out identical are one again
  if (mode === "crease") await doc.transform(weld());
}

/**
 * Replaces the first primitive by a height grid (see `ModelSpec.heightfield`): every vertex of the source falls into one cell of the
 * grid and the cell takes the mean height, empty cells take their neighbours', one pass of blur takes the grain out. The tile keeps its
 * footprint and its relief, loses the pebbles that were smaller than a cell. The grid faces up in glTF's right-handed system.
 */
function heightfieldDoc(doc: Document, cells: number, uvSpan: number): void {
  const prim = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
  const src = prim.getAttribute("POSITION")!.getArray() as Float32Array;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < src.length; i += 3) {
    minX = Math.min(minX, src[i]!);
    maxX = Math.max(maxX, src[i]!);
    minZ = Math.min(minZ, src[i + 2]!);
    maxZ = Math.max(maxZ, src[i + 2]!);
  }
  const n = cells + 1;
  const sum = new Float64Array(n * n);
  const count = new Uint32Array(n * n);
  for (let i = 0; i < src.length; i += 3) {
    const gx = Math.round(((src[i]! - minX) / (maxX - minX)) * cells);
    const gz = Math.round(((src[i + 2]! - minZ) / (maxZ - minZ)) * cells);
    sum[gz * n + gx]! += src[i + 1]!;
    count[gz * n + gx]!++;
  }
  let h = Float64Array.from(sum, (s, i) => (count[i]! > 0 ? s / count[i]! : NaN));
  // vertices without a source vertex: the mean of the neighbours that have one, repeated until the grid is full
  for (let pass = 0; pass < 8 && h.some(Number.isNaN); pass++) {
    const next = h.slice();
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        if (!Number.isNaN(h[z * n + x]!)) continue;
        let s = 0, c = 0;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const v = h[(z + dz) * n + x + dx];
          if (x + dx >= 0 && x + dx < n && z + dz >= 0 && z + dz < n && v !== undefined && !Number.isNaN(v)) (s += v), c++;
        }
        if (c > 0) next[z * n + x] = s / c;
      }
    }
    h = next;
  }
  const smooth = h.slice();
  for (let z = 1; z < n - 1; z++) for (let x = 1; x < n - 1; x++) smooth[z * n + x] = (h[z * n + x]! * 4 + h[z * n + x - 1]! + h[z * n + x + 1]! + h[(z - 1) * n + x]! + h[(z + 1) * n + x]!) / 8;
  const pos = new Float32Array(n * n * 3);
  const uv = new Float32Array(n * n * 2);
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const i = z * n + x;
      pos.set([minX + ((maxX - minX) * x) / cells, smooth[i]!, minZ + ((maxZ - minZ) * z) / cells], i * 3);
      uv.set([0.3 + (x / cells) * uvSpan, 0.3 + (z / cells) * uvSpan], i * 2);
    }
  }
  const index: number[] = [];
  for (let z = 0; z < cells; z++) {
    for (let x = 0; x < cells; x++) {
      const a = z * n + x, b = a + 1, c = a + n, d = c + 1;
      index.push(a, c, b, b, c, d); // (x,z) -> (x,z+1) -> (x+1,z): the cross product points up
    }
  }
  prim.getAttribute("POSITION")!.setArray(pos);
  prim.getAttribute("TEXCOORD_0")!.setArray(uv);
  prim.setAttribute("NORMAL", null);
  prim.getIndices()!.setArray(new Uint32Array(index));
}

/**
 * Some source meshes (Meshy exports) have clockwise winding, so their faces point inward and light them from behind.
 * A closed mesh has a positive signed volume when its winding is counter-clockwise; flip primitives where it is negative.
 */
function fixWinding(doc: Document): number {
  let flipped = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      const pos = prim.getAttribute("POSITION");
      if (!idx || !pos) continue;
      const i = idx.getArray()!;
      const p = pos.getArray()!;
      let volume = 0;
      for (let t = 0; t < i.length; t += 3) {
        const a = i[t]! * 3, b = i[t + 1]! * 3, c = i[t + 2]! * 3;
        volume +=
          p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) -
          p[a + 1]! * (p[b]! * p[c + 2]! - p[b + 2]! * p[c]!) +
          p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!);
      }
      if (volume < 0) {
        const copy = i.slice();
        for (let t = 0; t < copy.length; t += 3) {
          copy[t + 1] = i[t + 2]!;
          copy[t + 2] = i[t + 1]!;
        }
        idx.setArray(copy);
        flipped++;
      }
    }
  }
  return flipped;
}

/**
 * Height (model units) of the upward facing plane with the most area, in bins of 2.5 mm so that the slight unevenness of a hand-made tile stays in one
 * bin (the three bins around a level count together). Unlike `groundTopOf` it does not look for the lowest plateau: a floor tile has only one.
 */
function surfaceOf(doc: Document): number {
  const bins = new Map<number, number>();
  const step = 0.0025;
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getWorldMatrix();
    const world = (p: TypedArray, o: number): [number, number, number] => [
      m[0]! * p[o]! + m[4]! * p[o + 1]! + m[8]! * p[o + 2]! + m[12]!,
      m[1]! * p[o]! + m[5]! * p[o + 1]! + m[9]! * p[o + 2]! + m[13]!,
      m[2]! * p[o]! + m[6]! * p[o + 1]! + m[10]! * p[o + 2]! + m[14]!,
    ];
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute("POSITION");
      if (!pos) continue;
      const p = pos.getArray()!;
      const idx = prim.getIndices()?.getArray() ?? Uint32Array.from({ length: p.length / 3 }, (_, k) => k);
      for (let t = 0; t < idx.length; t += 3) {
        const a = world(p, idx[t]! * 3), b = world(p, idx[t + 1]! * 3), c = world(p, idx[t + 2]! * 3);
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const area = Math.hypot(nx, ny, nz) / 2;
        if (area === 0 || ny / (2 * area) < 0.9) continue;
        const bin = Math.round(((a[1] + b[1] + c[1]) / 3) / step);
        bins.set(bin, (bins.get(bin) ?? 0) + area);
      }
    }
  }
  let best = 0;
  let bestArea = -1;
  for (const bin of bins.keys()) {
    const area = (bins.get(bin - 1) ?? 0) + (bins.get(bin) ?? 0) + (bins.get(bin + 1) ?? 0);
    if (area > bestArea) {
      best = bin;
      bestArea = area;
    }
  }
  return Math.round(best * step * 10000) / 10000;
}

/**
 * Height (in model units) of the largest upward facing flat area. Tile models (trees, mountains, buildings) stand on a
 * slab whose top is that plateau; the game sinks the slab into the terrain so only what grows out of it shows.
 */
function groundTopOf(doc: Document): number {
  const bins = new Map<number, number>();
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getWorldMatrix(); // column-major 4x4
    const world = (p: TypedArray, o: number): [number, number, number] => [
      m[0]! * p[o]! + m[4]! * p[o + 1]! + m[8]! * p[o + 2]! + m[12]!,
      m[1]! * p[o]! + m[5]! * p[o + 1]! + m[9]! * p[o + 2]! + m[13]!,
      m[2]! * p[o]! + m[6]! * p[o + 1]! + m[10]! * p[o + 2]! + m[14]!,
    ];
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute("POSITION");
      if (!pos) continue;
      const p = pos.getArray()!;
      const idx = prim.getIndices()?.getArray() ?? Uint32Array.from({ length: p.length / 3 }, (_, k) => k);
      for (let t = 0; t < idx.length; t += 3) {
        const a = world(p, idx[t]! * 3), b = world(p, idx[t + 1]! * 3), c = world(p, idx[t + 2]! * 3);
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const area = Math.hypot(nx, ny, nz) / 2;
        if (area === 0 || ny / (2 * area) < 0.85) continue; // clearly upward facing only
        const bin = Math.round(((a[1] + b[1] + c[1]) / 3) * 20) / 20;
        bins.set(bin, (bins.get(bin) ?? 0) + area);
      }
    }
  }
  // the slab top is the lowest height that holds a sizeable horizontal area (canopies and roofs lie higher)
  const levels = [...bins.keys()].sort((x, y) => x - y);
  for (const y of levels) {
    const window = (bins.get(y) ?? 0) + (bins.get(Math.round((y + 0.05) * 20) / 20) ?? 0) + (bins.get(Math.round((y - 0.05) * 20) / 20) ?? 0);
    if (window >= 0.7) return y;
  }
  return levels[0] ?? 0;
}

/** Edges sharper than this stay hard in the `crease` mode (degrees between the two faces' normals). */
const CREASE_ANGLE = 75;

/**
 * Rebuilds vertex normals: `flat` gives every triangle its own normal, `smooth` averages over shared positions, `crease` averages over the
 * faces at a position whose normals lie within `CREASE_ANGLE` of the corner's own face (area-weighted), so curved surfaces come out smooth and
 * sharp edges survive.
 */
function computeNormals(doc: Document, mode: "flat" | "smooth" | "crease"): void {
  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute("POSITION")!;
      const p = pos.getArray() as Float32Array;
      const idx = prim.getIndices()?.getArray() ?? Uint32Array.from({ length: p.length / 3 }, (_, i) => i);
      const normals = new Float32Array(p.length);
      const face = (a: number, b: number, c: number): [number, number, number] => {
        const ux = p[b * 3]! - p[a * 3]!, uy = p[b * 3 + 1]! - p[a * 3 + 1]!, uz = p[b * 3 + 2]! - p[a * 3 + 2]!;
        const vx = p[c * 3]! - p[a * 3]!, vy = p[c * 3 + 1]! - p[a * 3 + 1]!, vz = p[c * 3 + 2]! - p[a * 3 + 2]!;
        return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; // length = 2 x area, so larger faces weigh more
      };
      if (mode !== "smooth") {
        // unweld: every triangle gets three own vertices, so each can carry its own normal
        const attrs = prim.listSemantics().filter((s) => s !== "NORMAL");
        const newAttrs = new Map<string, TypedArray>();
        for (const s of attrs) {
          const acc = prim.getAttribute(s)!;
          const size = acc.getElementSize();
          const src = acc.getArray()! as TypedArray;
          const dst = new (src.constructor as new (n: number) => TypedArray)(idx.length * size);
          for (let i = 0; i < idx.length; i++) for (let k = 0; k < size; k++) dst[i * size + k] = src[idx[i]! * size + k]!;
          newAttrs.set(s, dst);
        }
        const flat = new Float32Array(idx.length * 3);
        const faceNormals: [number, number, number][] = [];
        for (let t = 0; t < idx.length; t += 3) {
          const [nx, ny, nz] = face(idx[t]!, idx[t + 1]!, idx[t + 2]!);
          const len = Math.hypot(nx, ny, nz) || 1;
          faceNormals.push([nx, ny, nz]);
          for (let k = 0; k < 3; k++) flat.set([nx / len, ny / len, nz / len], (t + k) * 3);
        }
        if (mode === "crease") {
          // the faces around every position (vertices are grouped by position, so UV seams do not break the shading)
          const posKey = (i: number) => `${Math.round(p[i * 3]! * 1e4)},${Math.round(p[i * 3 + 1]! * 1e4)},${Math.round(p[i * 3 + 2]! * 1e4)}`;
          const around = new Map<string, number[]>();
          for (let t = 0; t < idx.length; t += 3) {
            for (let k = 0; k < 3; k++) {
              const kk = posKey(idx[t + k]!);
              const list = around.get(kk);
              if (list) list.push(t / 3);
              else around.set(kk, [t / 3]);
            }
          }
          const cos = Math.cos((CREASE_ANGLE * Math.PI) / 180);
          for (let t = 0; t < idx.length; t += 3) {
            const own = faceNormals[t / 3]!;
            const ownLen = Math.hypot(own[0], own[1], own[2]);
            if (ownLen === 0) continue; // a degenerate triangle keeps its zero-length fallback below
            for (let k = 0; k < 3; k++) {
              let sx = 0, sy = 0, sz = 0;
              for (const f of around.get(posKey(idx[t + k]!))!) {
                const n = faceNormals[f]!;
                const len = Math.hypot(n[0], n[1], n[2]);
                if (len === 0 || (n[0] * own[0] + n[1] * own[1] + n[2] * own[2]) / (len * ownLen) < cos) continue;
                sx += n[0];
                sy += n[1];
                sz += n[2];
              }
              const len = Math.hypot(sx, sy, sz) || 1;
              flat.set([sx / len, sy / len, sz / len], (t + k) * 3);
            }
          }
        }
        for (const s of attrs) {
          const acc = prim.getAttribute(s)!;
          const type = acc.getType();
          const normalized = acc.getNormalized();
          prim.setAttribute(s, doc.createAccessor().setType(type).setArray(newAttrs.get(s)!).setNormalized(normalized).setBuffer(buffer));
        }
        prim.setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(flat).setBuffer(buffer));
        prim.setIndices(null);
      } else {
        // smooth: group vertices by position so that UV seams do not show as shading cracks
        const key = (i: number) => `${Math.round(p[i * 3]! * 1e4)},${Math.round(p[i * 3 + 1]! * 1e4)},${Math.round(p[i * 3 + 2]! * 1e4)}`;
        const sum = new Map<string, [number, number, number]>();
        for (let t = 0; t < idx.length; t += 3) {
          const n = face(idx[t]!, idx[t + 1]!, idx[t + 2]!);
          for (let k = 0; k < 3; k++) {
            const kk = key(idx[t + k]!);
            const s = sum.get(kk) ?? [0, 0, 0];
            s[0] += n[0];
            s[1] += n[1];
            s[2] += n[2];
            sum.set(kk, s);
          }
        }
        for (let i = 0; i < p.length / 3; i++) {
          const s = sum.get(key(i)) ?? [0, 1, 0];
          const len = Math.hypot(s[0], s[1], s[2]) || 1;
          normals.set([s[0] / len, s[1] / len, s[2] / len], i * 3);
        }
        prim.setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(normals).setBuffer(buffer));
      }
    }
  }
}

export async function buildModel(spec: ModelSpec, profile: ModelProfile = "original"): Promise<ModelInfo | null> {
  const src = sourcePath(spec.source);
  if (!existsSync(src)) {
    console.warn(`  missing source: ${spec.source}`);
    return null;
  }
  const { dir } = PROFILES[profile];
  const out = join(OUT, dir, `${spec.key}.glb`);
  const stamp = join(import.meta.dirname, "build-models.ts");
  const cacheFile = join(ROOT, ".cache", PACK ?? "", dir, `${spec.key}.json`); // build cache, not served (a pack has its own: `obj_capybara` of a pack is not Classic's)
  if (upToDate(out, src, stamp) && existsSync(cacheFile)) {
    const cached = JSON.parse(readFileSync(cacheFile, "utf-8")) as ModelInfo;
    // a cache from before the brightness was recorded: read it from the built file instead of building the model again
    if (cached.mean === undefined) {
      cached.mean = await meanBrightness(await io.readBinary(new Uint8Array(readFileSync(out))), spec.tint !== undefined);
      if (cached.mean !== undefined) writeFileSync(cacheFile, JSON.stringify(cached));
    }
    return cached;
  }

  const doc = extname(src).toLowerCase() === ".obj" ? await docFromObj(src, spec.texture) : await io.readBinary(new Uint8Array(readFileSync(src)));
  // the originals ignore the budgets of the table below: Infinity switches every simplify step off, 4096 never shrinks a 2048 texture
  await processDoc(doc, { ...spec, maxTris: spec.capped ? spec.maxTris : Infinity, texSize: 4096 }, profile);
  ensureDir(out);
  await io.write(out, doc);
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]!;
  const b = getBounds(scene);
  const info: ModelInfo = {
    file: `${dir}/${spec.key}.glb`,
    tris: triCount(doc),
    bytes: statSync(out).size,
    bounds: [...b.min, ...b.max] as ModelInfo["bounds"],
    animations: doc.getRoot().listAnimations().map((a) => a.getName()),
    groundTop: spec.animated ? 0 : groundTopOf(doc),
    surface: spec.animated ? undefined : surfaceOf(doc),
    fromObj: extname(src).toLowerCase() === ".obj",
    mean: await meanBrightness(doc, spec.tint !== undefined),
    ...(hinges.has(spec.key) ? { pivot: hinges.get(spec.key)!.map((v) => Math.round(v * (spec.scale ?? 1) * 10000) / 10000) as [number, number, number] } : {}),
  };
  ensureDir(cacheFile);
  writeFileSync(cacheFile, JSON.stringify(info));
  return info;
}

/** Deletes model files in the profile's folder that no build step produces any more. */
function pruneStale(keys: Set<string>, profile: ModelProfile): void {
  const dir = join(OUT, PROFILES[profile].dir);
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const key = name.replace(/\.glb(\.json)?$/, "");
    if (name.endsWith(".json") || !keys.has(key)) {
      unlinkSync(join(dir, name));
      console.log(`  removed stale ${name}`);
    }
  }
}

// ---------------------------------------------------------------- what to build

const S = (key: string, source: string, maxTris: number, texSize = 512, animated = false): ModelSpec => ({ key, source, maxTris, texSize, animated });

/** Map decorations of the hand-built campaign: one model per item id of the old ITEMS table (see export_item_models.py). */
/**
 * Items of the old table whose model the user has replaced by one of their own (`tools/assets/sources/models`): the Castle (44), the Village (47), the
 * Rustic lantern (76), which the generated world uses as `poi_castle`, `poi_town` and `obj_lantern` too, and the Mermaid fountain (89). `rotateY` turns the new model to face as the old one did.
 */
const REPLACED_ITEMS: Record<number, Pick<ModelSpec, "source" | "rotateY" | "dropSkin">> = {
  // the rustic caravan, the dungeon entrance and the pyramid (51st playtest, point 12: the user's upgrades of the old models; `Rustic_Caravan.glb`, `Dungeon_entrance.glb` and `Pyramid.glb`)
  26: { source: "new:Rustic_Caravan.glb" },
  41: { source: "new:Dungeon_entrance.glb" },
  // the cave entrance (bug_fix_64, point 3: the user's `Cave_Entrance.glb`, 1.88 x 1.16 x 1.90 against the old 1.65 x 1.21 x 2.0; the old file carried a half turn in its node, the new one none)
  42: { source: "new:Cave_Entrance.glb" },
  43: { source: "new:Pyramid.glb" },
  44: { source: "new:Castle.glb" },
  47: { source: "new:Village (poi_town).glb" },
  76: { source: "new:Rustic lantern (obj_lantern).glb" },
  89: { source: "new:Mermaid_Fountain.glb" },
  // the Wolf mascot of 22. 11. 2026 (item 11: 0.60 x 1.49 x 1.90, 10 148 triangles, long along z). The Blue Mushroom mascot (item 79) keeps its old model: the new file is only the mushroom of the open country (`obj_mushroom_blue`, bug_fix_78)
  // (1.3.2: the new file comes with a rig and a squat clip; the mascot stands as a prop, so `dropSkin` keeps its bind pose)
  11: { source: "new:Mascot_Wolf.glb", dropSkin: true },
  // the cooking pot over a fire (item 71, 22. 11. 2026: 1.63 x 1.90 x 1.63, the fire burns and the pot is hot)
  71: { source: "new:Cauldron_over_campfire.glb" },
  // the power crystal of quest_7 (quest document 1.5): the file has the old model's bounds (0.87 x 2.0 x 0.86), so it takes its place without a size correction
  67: { source: "new:Power_crystal.glb" },
};

/**
 * 1.3.15, the chests of Fantastic Islands (items 1, 74, 72, 96): the factor that grows a file (0.89 to 0.96 wide, normalised) to about the width of the old chests (2.0; the file is a bit taller against its width,
 * 0.70 against 0.6 high with the lid on), and the lowest point of the old chest in the register (the table's `y` puts the old chest 0.1 above the floor).
 */
const CHEST_SCALE: Readonly<Record<number, number>> = { 1: 2.03, 74: 2.19, 72: 2.12, 96: 2.07 };
const CHEST_BOTTOM: Readonly<Record<number, number>> = { 1: -0.61, 74: -0.71, 72: -0.64, 96: -0.65 };

/**
 * Items whose model a pack replaces (built with `--pack=<id> --only=ci_<n>`; the pack's register is merged over Classic's, so Classic keeps its own): 1.3.4, Fantastic Islands' lion statue (27) and
 * obsidian dragon statue (34), the user's files of 30. 11. 2026.
 */
const PACK_ITEMS: Record<string, Record<number, Pick<ModelSpec, "source" | "rotateY" | "dropSkin" | "scale" | "finalHeight" | "bottom" | "chest">>> = {
  fantastic: {
    // 1.3.15 (7. 12. 2026, the user's files of that day): the chests (1, 74, 72, 96: closed, lid on the body; the interior view draws them in two parts, see `PACK_EXTRA_MODELS`), the Large stone head (33), the Amethyst altar
    // (35), the Skull on a spike (38), the Transporter (40), the statue head (29, variant A; B to D are `obj_statue_head_*`; 1.3.16: it was item 99, the support beam, by mistake) and the Orb of ultimate power (109). The files are normalised to 0.95 and centred on their middle,
    // the old models stood on the floor with their lowest point at the table's `y` less their stretched half height: `finalHeight` (after the table's stretch) and `bottom` (the old register's lowest point) put the new ones there
    1: { source: "new:Chest_Wooden.glb", chest: "whole", scale: CHEST_SCALE[1]!, bottom: CHEST_BOTTOM[1]! },
    74: { source: "new:Chest_Iron.glb", chest: "whole", scale: CHEST_SCALE[74]!, bottom: CHEST_BOTTOM[74]! },
    72: { source: "new:Chest_Noble.glb", chest: "whole", scale: CHEST_SCALE[72]!, bottom: CHEST_BOTTOM[72]! },
    96: { source: "new:Chest_Saphire.glb", chest: "whole", scale: CHEST_SCALE[96]!, bottom: CHEST_BOTTOM[96]! },
    33: { source: "new:Giant_Stone_Head.glb", finalHeight: 2.6, bottom: -1 },
    35: { source: "new:Amethyst_Altar.glb", finalHeight: 1.82, bottom: -0.91 },
    38: { source: "new:Skull_on_a_Spike.glb", finalHeight: 1.2, bottom: -1 },
    40: { source: "new:Transporter.glb", finalHeight: 2.5, bottom: -1 },
    // (1.3.16: the head is as high as the old one, 2.6 = 2 x 1.3 of the table; the Orb stands 0.12 over the floor: its base plate lay in the uneven dungeon floor)
    29: { source: "new:Statue_Head_A.glb", finalHeight: 2.6, bottom: -1 },
    109: { source: "new:Orb_of_Ultimate_Power.glb", finalHeight: 1, bottom: -0.8 },
    // (the new lion is 1.9 high against the old 1.6 and the new dragon 1.5 against 2.0 with its wings spread: grown or shrunk to the old height, as the item table's scales are made for it)
    // (1.3.6: the barrel (item 5, the one every level uses) of the user's `barrel.glb` of 2. 12. 2026: 1.64 x 1.91 x 1.61 like the old one, 1.72 x 2.0 x 1.72, so the item table's scale and height stay)
    5: { source: "new:Barrel.glb" },
    27: { source: "new:Lion_Statue.glb", scale: 0.85 },
    // (1.4.1: the file looks along +z where the old statue looked along -z, so with the rule "back to the wall, front to the room" it stood with its face to the wall: turned by half a circle)
    34: { source: "new:Obsidian_Dragon_Statue.glb", scale: 1.3, rotateY: 180 },
  },
};

/**
 * Static models whose file a pack replaces (built with `--pack=<id> --only=<key>`; the pack's register is merged over Classic's, so Classic keeps its own): Fantastic Islands' sword 1 (the user's `sword1.glb` of
 * 3. 12. 2026, 0.24 x 0.96 x 0.10 like the old one half as long: grown to the old length 1.9).
 */
const PACK_STATIC_OVERRIDES: Record<string, Record<string, Partial<ModelSpec>>> = {
  fantastic: {
    // (the hilt of the new sword is thin from -0.84 to -0.30 and its middle, where the fist lies, is at -0.58, that of the old one at -0.87: moved down by the difference, every grip made for the old sword
    // (Orc Warrior, Skeleton, Troll, the Hexed Jester's) puts the fist on the new hilt as well)
    wpn_sword1: { source: "new:Sword_1.glb", fitLength: 1.9, shiftY: -0.29 },
    // 1.3.8 (4. 12. 2026, `.ignore/Fantastic_Islands_Town_*`): the town in marble. The wall piece is 0.68 x 0.70 x 0.08 (the old one 0.95 x 0.95): the views stretch a piece to the cell's width and the wall's height by its
    // bounds, so the size needs no fix. The files have no floor slab to drop (`drop: []` replaces the old files' "Cube"); the broken wall lies where the old one did (the same bounds), the door frame fills the
    // same 3 x 3 x 0.4 box as `frame_city` (the user's `Brittle_Marble_Citywall`: a frame with an opening of 1.2 x 1.6, not a slab), and the column is 1.90 high against the old 2.0, grown to 2.0 (the town sets
    // the height of its columns by the model's height).
    // (1.3.10: the town's wall is no `blk_city_wall` of the pack any more: it is built of the `tw_*` pieces below, a frame, an infill and single elements; `render/townWall.ts`)
    blk_city_cracked: { source: "new:Town_Marble_Citywall_broken.glb", maxTris: 600, drop: [] },
    frame_city: { source: "new:Town_Brittle_Marble_Citywall.glb", maxTris: 300, texSize: 1024, drop: [] },
    blk_city_pillar: { source: "new:Town_Column.glb", scale: 1.05 },
    // 1.3.14 (7. 12. 2026, `.ignore/Fantastic_Islands_Town_Floor.glb`): the town's floor of the user's, 0.96 x 0.95 x 0.05 like the old tiles (upright in the file, laid down by `rotateX` of the register like those)
    blk_city_floor: { source: "new:Town_Floor.glb" },
    // 1.3.15: the interior view's chests are the bodies of the user's chests (the lid is a model of its own, `PACK_EXTRA_MODELS`, that opens), the altar of the shrines is the new Amethyst altar
    obj_chest: { source: "new:Chest_Wooden.glb", chest: "body", scale: CHEST_SCALE[1]! },
    obj_chest_iron: { source: "new:Chest_Iron.glb", chest: "body", scale: CHEST_SCALE[74]! },
    obj_chest_noble: { source: "new:Chest_Noble.glb", chest: "body", scale: CHEST_SCALE[72]! },
    obj_chest_sapphire: { source: "new:Chest_Saphire.glb", chest: "body", scale: CHEST_SCALE[96]! },
    obj_altar: { source: "new:Amethyst_Altar.glb", finalHeight: 1.9, bottom: -0.96 },
  },
};

/**
 * Static models that only a pack has (they need a source of the pack's own folder, Classic's build never sees them): 1.3.15, the lids of Fantastic Islands' chests (origin on the hinge, `pivot` in the register) and the
 * statue heads B to D (item 29 has A; the table's stretch of item 29 is folded in like in `PACK_ITEMS`, so the four stand alike).
 */
const PACK_EXTRA_MODELS: Record<string, ModelSpec[]> = {
  fantastic: [
    { ...S("obj_chest_lid", "new:Chest_Wooden.glb", 600, 256), chest: "lid", scale: CHEST_SCALE[1]! },
    { ...S("obj_chest_iron_lid", "new:Chest_Iron.glb", 600, 256), chest: "lid", scale: CHEST_SCALE[74]! },
    { ...S("obj_chest_noble_lid", "new:Chest_Noble.glb", 600, 256), chest: "lid", scale: CHEST_SCALE[72]! },
    { ...S("obj_chest_sapphire_lid", "new:Chest_Saphire.glb", 600, 256), chest: "lid", scale: CHEST_SCALE[96]! },
    ...(["b", "c", "d"] as const).map((v) => ({ ...S(`obj_statue_head_${v}`, `new:Statue_Head_${v.toUpperCase()}.glb`, 3000, 512), finalHeight: 2.6, table: [1.3, 1.3, 1.3] as const, bottom: -1 })),
  ],
};

function campaignItemModels(): ModelSpec[] {
  const path = join(ROOT, "src", "data", "item-models.json");
  if (!existsSync(path)) return [];
  const table = JSON.parse(readFileSync(path, "utf-8")) as Record<string, { source: string | null; persona: boolean; scale3: [number, number, number] }>;
  const specs: ModelSpec[] = [];
  for (const [id, item] of Object.entries(table)) {
    const n = Number(id);
    if (!item.source || n >= 200) continue;
    // buildings and big statues get a few more triangles than keys and signs; statues, heads and thrones are looked at from one cell away, where
    // 800 triangles show as facets (fountains, lion, pegasus, heads, thrones, dragon, metal and stone statues), and only a few stand in a level
    const big = [26, 41, 42, 43, 44, 45, 47, 101, 102].includes(n);
    const closeUp = [2, 6, 27, 28, 29, 30, 33, 34, 61, 95].includes(n);
    // the bone pile (70) keeps its 10 000 triangles: its texture is a baked atlas, any simplification (even to 3000) shatters it
    const spec = { ...S(`ci_${n}`, item.source, n === 70 ? 10000 : closeUp ? 3000 : big ? 1800 : 800, big || closeUp ? 512 : 256), ...REPLACED_ITEMS[n], ...(PACK ? PACK_ITEMS[PACK]?.[n] : undefined) };
    if (PACK && PACK_ITEMS[PACK]?.[n]?.finalHeight !== undefined) spec.table = item.scale3;
    // the rounded corners of the spaceship: their .mtl points at a path on the author's disk (the outer one at the dungeon ceiling by mistake); both wear the cyber wall
    // (the inner one without its flat caps: they lay in the ceiling and the floor of the curve and showed the wall's texture there)
    specs.push(n === 84 || n === 85 ? { ...spec, texture: "textures/tex_cyber_wall.jpg", ...(n === 84 ? { dropFlat: true } : {}) } : spec);
  }
  return specs;
}

/** Props, buildings, vegetation and terrain pieces used by the overworld and the interiors. */
export const STATIC_MODELS: ModelSpec[] = [
  // points of interest seen from the overworld
  { ...S("poi_castle", "new:Castle.glb", 9000, 1024), normals: "smooth", ...REPLACED_ITEMS[44] },
  { ...S("poi_town", "new:Village (poi_town).glb", 9000, 1024), normals: "smooth", ...REPLACED_ITEMS[47] },
  // the two castles that are left in ruins when one king holds the eleventh orb (bug_fix_64, point 4: `Castle_destroyed.glb`, 18 574 triangles, a little taller than the castle); it takes the castle's place on the overworld
  { ...S("poi_castle_ruin", "new:Castle_destroyed.glb", 9000, 1024), normals: "smooth" },
  // the cottage: a house that stands in the place of every third rustic caravan (`world/caravans.ts`, the caravan landmarks), and the pirate ship of ue_quest_4
  S("obj_cottage", "new:Cottage.glb", 3000, 1024),
  // the tower of the layout dungeon_5 (quest document 1.7, the user's models): the building on the overworld (2 x 2 tiles, 10 314 triangles) and the spiral staircase inside (9 372)
  { ...S("poi_tower", "new:Tower.glb", 6000, 1024), normals: "smooth" },
  // the straight wooden stairs of the tower (49th playtest, replaces the spiral staircase): 9 890 triangles (4 800 in the reduced set), 0.97 x 1.26 x 1.9, rising towards -z; the game stretches them to a cell and a storey
  S("obj_wooden_stairs", "new:Wooden_Stairs.glb", 4800, 1024),
  S("obj_pirate_ship", "new:Pirate Ship.glb", 4500, 1024),
  // the Capybara (7. 11. 2026, the user's model): the Easter egg mascot that waits behind a brittle wall of the start town (`world/mascots.ts`)
  // (the Capybara of Fantastic Islands, the user's newer file of 23. 11. 2026, has a rig and an idle clip: the prop stands still, so `dropSkin`; Classic's file has none, nothing changes there)
  { ...S("obj_capybara", "new:Capybara.glb", 3000, 1024), dropSkin: true },
  // the spaceship of quest_7 (quest document 1.5, the user's models): the futuristic crate of the storage bay, the broken power crystal that the new one mends
  // (the intact one is item 67) and the console of the bridge that starts the ending. The files are 10 424, 15 676 and 3 885 triangles with three 2048 to 4096 px textures each
  S("obj_futuristic_box", "new:Futuristic_Box.glb", 3000, 1024),
  S("obj_power_crystal_broken", "new:Power_crystal_broken.glb", 3000, 1024),
  S("obj_spaceship_console", "new:Spaceship_Console.glb", 3000, 1024),
  // quest_8, the crystal paths (quest document 1.10, the user's models of 16. 11. 2026: 6 932, 3 136 and 10 092 triangles with three 2048 px textures each): the crystal (0.69 x 1.9 x 0.68, white so that the
  // game tints it), the holder it stands in on the floor (1.9 x 1.4 x 1.9, a hollow ring) and the wall holder with its mouth (1.4 x 1.9 x 0.66, the back plate at the lowest z; it holds no crystal)
  S("obj_crystal", "new:Crystal.glb", 3000, 1024),
  S("obj_crystal_holder", "new:Crystal_Holder.glb", 3000, 1024),
  S("obj_wall_crystal_holder", "new:Wall_Crystal_Holder.glb", 4500, 1024),
  // the temporal field generator in the generator room of the bridge (quest document 1.9, the user's model of 15. 11. 2026: 20 472 triangles, 1.1 x 1.9 x 1.0 around its middle)
  S("obj_temporal_field_generator", "new:Temporal_field_generator.glb", 4800, 1024),
  // the sliding doors of the spaceship (6. 11. 2026): the user's lock (10 202 triangles, the doorway always there) and the two leaves, boxes with the halves of the user's picture
  // of a double door (`gen-space-doors.ts`)
  S("obj_space_lock", "new:Space_lock.glb", 3000, 1024),
  S("obj_space_door_left", "new:Space_door_left.glb", 100, 1024),
  S("obj_space_door_right", "new:Space_door_right.glb", 100, 1024),
  // the wall decorations of the dungeons (45th playtest, point 4, the user's models: reliefs of 1.3 x 1.9 x 0.3 around their middle, about 10 000 triangles and three 2048 px textures each);
  // (the lion once came without a material and got a grey-brown `tint`; the file of 7. 11. 2026 is textured like the others). Which dungeon hangs which: `data/wall-deco.ts`
  S("obj_deco_evil_wizard", "new:Decoration_evil_wizard.glb", 4000, 512),
  S("obj_deco_evil_witch", "new:Decoration_evil_witch.glb", 4000, 512),
  S("obj_deco_barbarian", "new:Decoration_barbarian.glb", 4000, 512),
  S("obj_deco_demon_1", "new:Decoration_demon_1.glb", 4000, 512),
  S("obj_deco_demon_2", "new:Decoration_demon_2.glb", 4000, 512),
  S("obj_deco_lion", "new:Decoration_lion.glb", 4000, 512),
  S("poi_hut", "Hut.obj", 1200),
  { ...S("poi_pyramid", "new:Pyramid.glb", 900), ...REPLACED_ITEMS[43] },
  { ...S("poi_dungeon", "new:Dungeon_entrance.glb", 1200), ...REPLACED_ITEMS[41] },
  { ...S("poi_cave", "new:Cave_Entrance.glb", 1200), ...REPLACED_ITEMS[42] },
  S("poi_gate", "Castle Gate.glb", 1500),
  S("poi_portal", "Portal.obj", 600),
  // vegetation and mountains (each covers one tile)
  S("veg_trees", "Trees.glb", 700),
  S("veg_snowy_forest", "Snowy Forest.obj", 700),
  S("veg_palms", "Desert with palm trees.glb", 700),
  S("veg_old_tree", "Old tree.obj", 500),
  S("veg_forest_tile", "Forest tile.obj", 700),
  S("mtn_mountain", "Mountain.glb", 650),
  S("mtn_snowy", "Snowy mountain.glb", 650),
  S("mtn_desert", "Desert mountain.glb", 500),
  S("mtn_swamp", "Swamp mountain.glb", 500),
  S("mtn_lava", "Lava Mountain.obj", 500),
  // the ground of the outside map (old blocks 8, 12, 24, 25 and 26): a slab with bushes, stones and tufts of grass on it, 2250 to 5800 triangles
  // each. The game stands them on the flat ground texture close to the party (hundreds at a time), so they keep about 200 triangles
  // (`capped`: also in the original set), smooth shaded because they are lumps, not buildings
  { ...S("gnd_grass", "Grass.glb", 220, 512), normals: "smooth", capped: true },
  { ...S("gnd_snow", "Snow.glb", 220, 512), normals: "smooth", capped: true },
  { ...S("gnd_swamp", "Swamp.glb", 220, 512), normals: "smooth", capped: true },
  { ...S("gnd_desert", "Desert.glb", 220, 512), normals: "smooth", capped: true },
  // the dirt tile's texture is a baked atlas that no simplifier keeps together: a 9 x 9 height grid with the texture laid flat over it
  { ...S("gnd_dirt", "Dirt.obj", 220, 512), normals: "smooth", capped: true, heightfield: { cells: 9, uvSpan: 0.34 } },
  // the small decoration of the open country (22. 11. 2026, the user's models, each normalised to 0.95 high around its middle: blades of grass 0.67 wide, the blue mushroom 0.81, the red flower 0.40,
  // the yellow flower 0.65): they replace the procedural tuft and mushroom and join the blue and the pink flower. A view holds hundreds of them, so every one keeps about 200 triangles (`capped`, also
  // in the original set, like the ground tiles) and smooth shading, because they are plants
  { ...S("obj_grass_blades", "new:Blades_of_grass.glb", 200, 512), normals: "smooth", capped: true },
  { ...S("obj_mushroom_blue", "new:Blue_mushroom.glb", 200, 512), normals: "smooth", capped: true },
  { ...S("obj_flower_red", "new:Red_flower.glb", 1000, 1024), plant: true },
  { ...S("obj_flower_yellow", "new:Yellow_flower.glb", 800, 1024), plant: true },
  // the torch of the castles and the caves (22. 11. 2026, the user's model: 0.22 x 0.95 x 0.26 around its middle, 4 207 triangles, the bracket at the lowest z): it hangs on a wall
  S("obj_torchlight", "new:Torchlight.glb", 1500, 512),
  // the cobblestone road (campaign block 9): 1500 triangles, kept whole, and only 90 cells of the outside map; flat shaded, so that every stone shows its facets (smooth normals made the road look flat)
  { ...S("gnd_cobble", "Cobblestone.obj", 1600, 1024), normals: "flat", capped: true },
  // the ground tiles in full, for the quality "ultra" (2250 to 5800 triangles each, 1024 px textures; the original set keeps 4096 px)
  ...["grass:Grass.glb", "snow:Snow.glb", "swamp:Swamp.glb", "desert:Desert.glb", "dirt:Dirt.obj"].map((e) => {
    const [name, file] = e.split(":") as [string, string];
    return { ...S(`gndx_${name}`, file, 1_000_000, 1024), normals: "smooth" as const };
  }),
  // small decoration (grass, flowers, mushrooms, rocks) is generated procedurally in the game: the original
  // floor decoration models have thousands of triangles each, far too many for hundreds of instances
  // interior objects
  S("obj_chest", "Chest.obj", 600, 256),
  S("obj_chest_iron", "Iron chest.obj", 600, 256),
  S("obj_chest_noble", "Noble chest.obj", 600, 256),
  S("obj_chest_sapphire", "Sapphire chest.obj", 600, 256),
  S("obj_loot", "Loot.obj", 500, 256),
  S("obj_spear_trap", "Spear Trap.obj", 500, 256),
  S("obj_pit", "Pit.glb", 500, 256),
  S("obj_guillotine", "Guillotine trap.obj", 700, 256),
  S("obj_well_red", "Magic well red.obj", 900, 256),
  S("obj_well_yellow", "Magic well yellow.obj", 900, 256),
  S("obj_altar", "Amethyst altar.obj", 900, 256),
  S("obj_fountain", "Fountain.obj", 1200, 256),
  S("obj_gravestone", "Gravestone.obj", 400, 256),
  { ...S("obj_lantern", "new:Rustic lantern (obj_lantern).glb", 400, 256), ...REPLACED_ITEMS[76] },
  S("obj_barrel", "Wooden_barrel.obj", 400, 256),
  S("obj_statue", "Statue.obj", 900, 256),
  S("obj_throne", "Evil throne.obj", 900, 256),
  S("obj_sign_inn", "Sign Inn.glb", 500, 256),
  S("obj_sign_bank", "Sign Bank.glb", 500, 256),
  S("obj_sign_guild", "Sign Guild.glb", 500, 256),
  S("obj_sign_smith", "Sign Smith.glb", 500, 256),
  // 1.3.15: the user's new tavern sign (`Tavern_Sign.glb`, both versions): 1.73 x 2.0 x 0.51 around its middle, the old one hung with its middle 2.0 out along x and 3.0 up (x 1.14 to 2.86, y 2 to 4)
  { ...S("obj_sign_tavern", "new:Tavern_Sign.glb", 500, 256), shiftX: 2, shiftY: 3 },
  S("obj_sign_temple", "Sign Temple.glb", 500, 256),
  S("obj_sign_training", "Sign Training.glb", 500, 256),
  S("obj_banner_good", "Good Banner.glb", 400, 256),
  S("obj_banner_evil", "Evil Banner.glb", 400, 256),
  S("obj_orb", "Orb.obj", 300, 256),
  // door frames of the campaign maps (old blocks 19, 41, 47): a wall piece with the doorway that the metal gates fit into
  // the frames carry a floor slab of their own (the gate's groove textured in, a different scale than the street): the cell draws its own floor
  { ...S("frame_city", "City door frame.glb", 300, 512), drop: ["Cube"] },
  // the user's frame (6. 11. 2026) is the old frame, now with its own file next to the door's: the doorway of the dungeons and of the campaign's block 47
  { ...S("frame_dungeon", "new:Dungeon_Door_Frame.glb", 3700, 512), drop: ["Mesh_0", "Cube"] },
  // the leaf of the dungeon door, a model of its own since 6. 11. 2026: it stands in the frame (same origin) and swings on its hinges (`render/interiorDoors.ts`)
  S("blk_dungeon_door", "new:Dungeon_Door.glb", 3000, 512),
  // the old game gave this one the fortress wall texture in code; its own .mtl points at a path on the author's disk
  { ...S("frame_fortress", "Fortress gate.obj", 400, 512), texture: "textures/tex_fortress_wall.jpg" },
  // dungeon blocks the old game built from models instead of textured cubes (add_block 15 to 18 and 20): the doors, the walls that
  // can be broken and what is left of them, and the gate frame. All are one cell big at the scale 1.5 x 1.473 x 1.5.
  // the door models carry a floor slab of 10 000 triangles (and a flat underlay) that the cells draw themselves; without them a
  // door stays under the triangle budget (the simplifier's "sloppy" pass, the only way to get lower otherwise, shatters them)
  { ...S("blk_door_closed", "Dungeon Door closed.glb", 3700, 512), drop: ["Mesh_0", "Cube"] },
  { ...S("blk_door_open", "Dungeon Door open.glb", 3700, 512), drop: ["Mesh_0", "Cube"] },
  // the same for the walls and the gate: only the wall piece stays, floor and ceiling come from the cell (flat or `blk_floor`)
  { ...S("blk_brittle_wall", "Dungeon brittle wall.glb", 1500, 512), drop: ["Mesh_0", "Cube"] },
  { ...S("blk_cracked_wall", "Dungeon cracked wall.glb", 1500, 512), drop: ["Mesh_0", "Cube"] },
  { ...S("blk_gate2", "Dungeon Gate 2.glb", 1500, 512), drop: ["Mesh_0", "Cube"] },
  // the pillars of the old fortress block 40 ("4 pillars": four columns at the corners of one cell), the only pillars the generated levels use. The
  // texture differs by kind of place: the dungeon gets the fortress wall's stone, a castle its pillar texture, a town its columns
  { ...S("blk_pillars_dungeon", "4 pillars.obj", 700, 512), texture: "textures/tex_fortress_wall.jpg" },
  { ...S("blk_pillars_castle", "4 pillars.obj", 700, 512), texture: "textures/tex_fortress_pillar.jpg" },
  // the town's pillars are the user's own single column (0.6 x 2.0 x 0.6, centred on its origin), four of them stand on the corners of a pillar cell
  { ...S("blk_city_pillar", "new:City_pillar.glb", 3000, 1024), keepNormalMap: true },
  // the city's walls that can be broken and what is left of them (blocks 5 and 6): they look like any other city wall until broken
  { ...S("blk_city_brittle", "City brittle wall.glb", 300, 1024), drop: ["Cube"] },
  { ...S("blk_city_cracked", "City cracked wall.glb", 600, 1024), drop: ["Cube"] },
  // the old floor of every dungeon cell: a cobbled mesh of 10 000 triangles whose texture is a baked atlas, one island per stone.
  // `capped`: even the original set gets the reduced triangle count (a view holds a few hundred of these); the UV islands of the stones keep the
  // simplifier at about 2760 triangles however low the budget, and the sloppy pass would shatter the cobbles
  { ...S("blk_floor", "Dungeon floor and ceiling.glb", 1400, 1024), drop: ["Cube"], capped: true },
  // the user's own 3D floors, ceilings and wall for the environments "3D Floor/Ceiling" and "Full 3D" (`render/environment.ts`): one slab per cell,
  // standing upright in the files and laid down here (the dungeon and cave ceilings hang their relief down into the room, the city floor lies up).
  // `capped`: a view holds a few hundred of them, so the original set gets the same triangle budget
  { ...S("blk_city_floor", "new:City Tiles (tex_city_floor).glb", 1400, 1024), rotateX: -90, capped: true, keepNormalMap: true },
  { ...S("blk_dungeon_ceiling", "new:Rustic Ceiling (tex_dungeon_ceiling).glb", 1400, 1024), rotateX: 90, capped: true },
  { ...S("blk_cave_ceiling", "new:Cave Ceiling (tex_cave_ceiling).glb", 1000, 1024), rotateX: 90, capped: true },
  // the castle's floor (it lies flat in the file already). The castle has no 3D wall and the spaceship no 3D floor and no 3D ceiling: all stay flat
  { ...S("blk_fortress_floor", "new:Castle_floor.glb", 1400, 1024), capped: true },
  // the tower's wooden floor (quest document 1.7, 1.9 x 0.15 x 1.9, lying flat in the file): one slab per cell like the castle's, drawn above the flat `tex_wooden_floor`
  { ...S("blk_wooden_floor", "new:Wooden_floor.glb", 1400, 1024), capped: true },
  // the wall pieces of "Full 3D", standing upright in the files (the thin side along z, the relief towards +z): one per wall face, the city's 0.94 x 0.96 and
  // 0.05 thick, the dungeon's 0.66 x 0.96 and 0.14 thick, and the dungeon's broken wall, 0.64 x 0.96 and 0.24 thick. Their relief has undercuts: a
  // reduction tears black cracks into it (it did in the castle's), so they keep what the source has, 2300 to 3200 triangles
  { ...S("blk_city_wall", "new:City wall (tex_city_wall).glb", 2400, 1024), capped: true, keepNormalMap: true },
  // 1.3.10 (6. 12. 2026, Fantastic Islands only, built with `--pack=fantastic --only=tw_`; Classic has no such sources and skips them): the half-timbered town wall in pieces. A frame (a log on its right, a
  // beam above and below: pieces stand side by side with one log between two of them), the infills that sit in it (cut and fitted by `cut-town-walls.ts`, so that they reach a little under the logs and
  // never through them) and the single elements that stand on a plain block (a window, a door). All share the frame's origin; the view scales them together (`render/townWall.ts`). `drop: []`: no floor slab.
  ...(["frame", "standard", "cracked_1", "cracked_2", "cracked_3", "windows2", "window", "door", "doorframe", "broken"] as const).map((k) => ({
    ...S(`tw_${k}`, `new:Town_Wall_${k === "windows2" ? "Windows_2" : k.replace(/(^|_)(\w)/g, (_, u: string, c: string) => `${u}${c.toUpperCase()}`)}.glb`, 3000, 2048),
    drop: [],
  })),
  { ...S("blk_dungeon_wall", "new:Dungeon wall (tex_dungeon_wall).glb", 3000, 1024), capped: true },
  { ...S("blk_dungeon_wall_broken", "new:Dungeon wall broken.glb", 3200, 1024), capped: true, matchColour: "tex_dungeon_wall.webp", modulate: { brightness: 0.85 } },
  // the castle's and the tower's broken wall (56th playtest, point 11): a hole in the fortress wall with its rubble, upright like the others. Since 1.3.3 it is built by
  // `tools/assets/make-fort-wall-broken.ts` out of the brick layout of the wall's own texture (3 x 4.2, 1.07 deep with the rubble, the wall's face at z = -0.12): the user's sculpted
  // files (`Broken_Fort_wall.glb`, `Tower_wall_broken*.glb`) have their own stones and joints, which never ran on into the flat walls beside them, and a colour of their own. No
  // `matchColour`: the texture is the wall's
  { ...S("blk_fort_wall_broken", "new:Fort_wall_broken.glb", 3200, 1024), capped: true },
  // the cave's walls and the way out (blocks 44 and 45): one rock model per wall cell, 10 000 triangles each in the original; a view holds
  // a few hundred of them, so the budget is low
  S("blk_cave_wall", "Cave wall.glb", 700, 512),
  S("blk_cave_exit", "Cave exit.glb", 1100, 512),
  // what flies at the target in a ranged attack (old items 9018 to 9023); the originals have 10 000 triangles each
  S("proj_arrow", "Arrow.obj", 500, 256),
  S("proj_fire", "Fireball.obj", 600, 256),
  S("proj_ice", "Ice attack.obj", 600, 256),
  S("proj_magic", "Magic attack.obj", 600, 256),
  S("proj_physical", "Physical attack.obj", 600, 256),
  S("proj_poison", "Poison Cloud.obj", 600, 256),
  // the missile of the Titanic Automato (monster 88) instead of the fireball (the user's file, 6. 11. 2026; 5 200 triangles, three 4k textures); its nose is at +y
  S("proj_missile", "new:Missile.glb", 2500, 512),
  // what the animated monsters hold in their hands (MONSTER_DATA `anim_weapon`, `anim_shield`; `src/data/equipment.ts`), 1 000 triangles each in the original
  // (Fantastic Islands' pack builds its own: `PACK_STATIC_OVERRIDES`)
  { ...S("wpn_sword1", "Sword 1.glb", 600, 256), ...(PACK ? PACK_STATIC_OVERRIDES[PACK]?.["wpn_sword1"] : undefined) },
  S("wpn_sword2", "Sword 2.glb", 600, 256),
  S("wpn_sword3", "Sword 3.glb", 600, 256),
  S("wpn_shield1", "Shield 1.glb", 600, 256),
  S("wpn_shield2", "Shield 2.glb", 600, 256),
  S("wpn_shield3", "Shield 3.glb", 600, 256),
  S("wpn_axe", "Axe.glb", 600, 256),
  // 1.3.4: the Mad Dwarf's hammer is the user's `Hammer.glb` in both versions (0.35 x 0.95 x 0.20, the head on top; grown by 2 it is as long as the old one, which was 2 high, so the grips stay)
  { ...S("wpn_hammer", "new:Hammer.glb", 2500, 512), scale: 2 },
  // the Archer's bow (the user's file, 8. 11. 2026): it comes slanted, its long axis along (-1, 1) with the belly towards (1, 1); turned by -45 degrees about z it stands upright with the belly towards +x
  { ...S("wpn_bow", "new:Bow.glb", 1500, 512), rotateZ: -45 },
  // the Evil Ranger's staff (the user's file, 22. 11. 2026): 1.91 long, its middle at the origin, its long axis along y, a plain cylinder of 0.05 radius
  S("wpn_stick", "new:Wooden_Stick.glb", 1500, 512),
  // the Hollow Scarecrow's scythe (Fantastic Islands only, the user's file of 27. 11. 2026, built with `--pack=fantastic --only=wpn_scythe`; Classic has no such source and skips it): 0.99 x 2.01 x 0.18, middle at the origin, the shaft along y with the blade at the top
  { ...S("wpn_scythe", "new:Scythe.glb", 2500, 512), modulate: { brightness: 0.62, saturation: 0.55 } },
  // Fantastic Islands only, built with `--pack=fantastic --only=wpn_` (Classic has no such source and skips them): the list is `src/data/pack-equipment.json`, which the grip editor writes.
  // 1.3.4: the Lich's skull staff (0.30 x 1.90 x 0.36), the Guardian's sapphire sword and the Devil's dagger (both 0.95 long: grown by 2 to the length of the old items); 1.3.7: the dark sword
  // (0.54 x 1.9 x 0.19 once grown, middle at the origin, the pommel at -y, the guard at 0.25 to 0.5 and a short blade above it); files the user uploads are sized to `length` (1.9 like the old items)
  ...Object.entries(PACK_EQUIPMENT).map(([key, item]) => ({
    ...S(key, `new:${item.source}`, 2500, 512),
    ...(item.scale !== undefined ? { scale: item.scale } : {}),
    ...(item.length !== undefined ? { fitLength: item.length } : {}),
    ...(item.rotateX !== undefined ? { rotateX: item.rotateX } : {}),
    ...(item.rotateY !== undefined ? { rotateY: item.rotateY } : {}),
    ...(item.rotateZ !== undefined ? { rotateZ: item.rotateZ } : {}),
  })),
  // the snakes of Summon Snakes (spell 37, the user's file, 22. 11. 2026): a coil of three snakes, 1.62 high and about 2 across, middle at the origin; a projectile model (`PROJECTILE_MODELS`), so it is loaded with the game
  S("proj_snakes", "new:Snakes.glb", 3000, 512),
  // the insects of Deadly Swarm (spell 49, the user's file, 22. 11. 2026): one flying insect, wings spread, 0.96 x 0.31 x 0.89 around its middle; ten of them fly round the monster, so it keeps 800 triangles
  { ...S("proj_insect", "new:Insect.glb", 800, 512), capped: true },
  ...campaignItemModels(),
];

/** Maps monster ids to their static model by reading the old entities.py (add_monster). */
export function readStaticMonsterMap(): Record<number, { model: string; scale: number; y: number }> {
  const text = readFileSync(join(OLD, "..", "entities.py"), "utf-8");
  const start = text.indexOf("def add_monster");
  const body = text.slice(start, start + 60000);
  const result: Record<number, { model: string; scale: number; y: number }> = {};
  const caseRe = /case (\d+):/g;
  const cases: { id: number; at: number }[] = [];
  for (let m = caseRe.exec(body); m; m = caseRe.exec(body)) cases.push({ id: Number(m[1]), at: m.index });
  cases.forEach((c, i) => {
    const block = body.slice(c.at, cases[i + 1]?.at ?? c.at + 4000);
    const model = /model='resources\/objects\/monster\/([^']+)'/.exec(block)?.[1];
    if (!model) return;
    const scale = Number(/scale=([\d.]+)\s*\*\s*scale/.exec(block)?.[1] ?? 1);
    const y = Number(/position=\([^,]+,\s*([\d.]+)\s*\*\s*scale/.exec(block)?.[1] ?? 1);
    result[c.id] = { model, scale, y };
  });
  return result;
}

export interface MonsterModel extends ModelInfo {
  animated: boolean;
  /** World scale (anim_scale for animated models, the static scale of the old add_monster otherwise). */
  scale: number;
  /** Height offset of static models (the old game positioned them by hand). */
  y: number;
  /** See `UserMonsterModel`: the weapon this model holds and where its items lie in its hands. */
  weapon?: string;
  grips?: UserMonsterModel["grips"];
  attackTurn?: number;
  waterline?: number;
}

const jobsNeedOldGame = (monsters: Record<string, unknown>, only?: ReadonlySet<number>): boolean => Object.keys(monsters).some((id) => (!only || only.has(Number(id))) && !USER_MONSTER_MODELS[Number(id)]);

/** One model per monster: the animated glb where the old game had one, else the static obj. */
export async function buildMonsters(profile: ModelProfile = "original", only?: ReadonlySet<number>): Promise<Record<number, MonsterModel>> {
  const monsters = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "src", "data", "raw", "MONSTER_DATA.json"), "utf-8")) as Record<string, { name: string; anim_path?: string; anim_scale?: number }>;
  // (read only for a monster the old game's files make: a build of the user's own models (`--monster=13,82`) works without `../old_code`, which a worktree does not have)
  const staticMap = jobsNeedOldGame(monsters, only) ? readStaticMonsterMap() : {};
  const result: Record<number, MonsterModel> = {};
  const jobs = Object.entries(monsters)
    .map(([id, m]) => ({ id: Number(id), ...m }))
    .filter((job) => !only || only.has(job.id));
  await pool(jobs, 3, async (job) => {
    const own = USER_MONSTER_MODELS[job.id];
    const animSource = job.anim_path?.replace("resources/objects/", "");
    const stat = staticMap[job.id];
    if (own) {
      // the user's own model (62nd playtest): animated, wherever the old game drew a static one
      const info = await buildModel(S(`monster_${job.id}`, `${own.file}.glb`, 3500, 512, true), profile);
      if (info) result[job.id] = { ...info, animated: true, scale: own.scale, y: 0 };
    } else if (animSource && existsSync(join(OBJ_DIR, animSource))) {
      const info = await buildModel(S(`monster_${job.id}`, animSource, 3500, 512, true), profile);
      if (info) result[job.id] = { ...info, animated: true, scale: job.anim_scale ?? 1, y: 0 };
    } else if (stat) {
      const info = await buildModel(S(`monster_${job.id}`, `monster/${stat.model}.obj`, 2500, 512), profile);
      if (info) result[job.id] = { ...info, animated: false, scale: stat.scale, y: stat.y };
    } else {
      // not wired up in the old add_monster: look for an obj whose name starts with the monster name
      const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
      const hit = readdirSync(join(OBJ_DIR, "monster")).find((f) => f.endsWith(".obj") && norm(f).startsWith(norm(job.name)));
      if (hit) {
        const info = await buildModel(S(`monster_${job.id}`, `monster/${hit}`, 2500, 512), profile);
        if (info) result[job.id] = { ...info, animated: false, scale: 1, y: 1 };
      } else console.warn(`  monster ${job.id} (${job.name}) has no model`);
    }
  });
  // the people of the campaign maps: the same rig, so the same renderer. Ids from PERSONA_BASE up, size and clip as in the old game
  await pool(Object.entries(PERSONAS).filter(([item]) => !only || only.has(personaModelId(Number(item)))), 3, async ([item, persona]) => {
    // (`new:<file>` names a model of the user's own folder, like the static models)
    const source = persona.file.startsWith(NEW_PREFIX) ? `${persona.file}.glb` : `personas/animated/${persona.file}.glb`;
    if (!existsSync(sourcePath(source))) {
      console.warn(`  persona ${item} (${persona.file}) has no animated model`);
      return;
    }
    const id = personaModelId(Number(item));
    const info = await buildModel(S(`monster_${id}`, source, 3500, 512, true), profile);
    if (info) result[id] = { ...info, animated: true, scale: persona.scale, y: 0 };
  });
  return result;
}

/** Everything the pack builds with `--monster`: the monsters of its table and, from `PERSONA_BASE` up, the people of `FANTASTIC_PERSONAS` (1.3.17: the same rig, the same registry). */
export function fantasticModelJobs(): Record<number, UserMonsterModel> {
  const people = Object.fromEntries(Object.entries(FANTASTIC_PERSONAS).map(([item, p]) => [personaModelId(Number(item)), { file: p.file, scale: p.scale }]));
  return { ...FANTASTIC_REPLACEMENT_MODELS, ...FANTASTIC_MONSTER_MODELS, ...people };
}

/**
 * The models of the monsters that only Fantastic Islands has, built into the pack's own sources (`--pack=fantastic`, `FANTASTIC_MONSTER_MODELS`). A model without a skeleton is a static one: it stands
 * on the floor and bobs, with the `scale` of the table and `y` 0 (the lift comes from its bounds when it is drawn, `render/monsters.ts`).
 */
export async function buildFantasticMonsters(profile: ModelProfile = "original", only?: ReadonlySet<number>): Promise<Record<number, MonsterModel>> {
  const result: Record<number, MonsterModel> = {};
  const jobs = Object.entries(fantasticModelJobs())
    .map(([id, m]) => ({ id: Number(id), ...m }))
    .filter((job) => !only || only.has(job.id));
  await pool(jobs, 3, async (job) => {
    const source = `${job.file}.glb`;
    if (!existsSync(sourcePath(source))) {
      console.warn(`  monster ${job.id} has no model: ${source}`);
      return;
    }
    // a file with a skeleton is an animated model (clips, rig); one without is a static model: it keeps its own shape and stands on the floor
    // (1.3.6: a skeleton without a single clip, the new Rhino Beetle's file, cannot be animated: it stands as a static model in its bind pose, `dropSkin`)
    const root = (await io.readBinary(new Uint8Array(readFileSync(sourcePath(source))))).getRoot();
    const animated = root.listSkins().length > 0 && root.listAnimations().length > 0;
    const info = await buildModel({ ...S(`monster_${job.id}`, source, 3500, 512, animated), ...(!animated && root.listSkins().length > 0 ? { dropSkin: true } : {}), ...(job.rotateY !== undefined ? { rotateY: job.rotateY } : {}), ...(job.clips ? { renameClips: job.clips } : {}), ...(job.groundIt && animated ? { groundIt: true } : {}) }, profile);
    if (!info) return;
    result[job.id] = { ...info, animated, scale: job.scale, y: 0, ...(job.weapon ? { weapon: job.weapon } : {}), ...(job.grips ? { grips: job.grips } : {}), ...(job.attackTurn !== undefined ? { attackTurn: job.attackTurn } : {}), ...(job.waterline !== undefined ? { waterline: job.waterline } : {}) };
  });
  return result;
}

export async function buildAllModels(only?: string, profile: ModelProfile = "original"): Promise<Record<string, ModelInfo>> {
  const registry: Record<string, ModelInfo> = {};
  // (a pack's overrides of a static model's source: the table above stays Classic's)
  const specs = [...STATIC_MODELS, ...(PACK ? (PACK_EXTRA_MODELS[PACK] ?? []) : [])].filter((s) => !only || only.split(",").some((o) => (o.endsWith("!") ? s.key === o.slice(0, -1) : s.key.startsWith(o)))).map((s) => (PACK ? { ...s, ...PACK_STATIC_OVERRIDES[PACK]?.[s.key] } : s));
  await pool(specs, 3, async (spec) => {
    const info = await buildModel(spec, profile);
    if (info) registry[spec.key] = info;
  });
  return registry;
}

if (process.argv[1]?.endsWith("build-models.ts")) {
  const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
  const profile: ModelProfile = "original"; // (`--original`, as `npm run assets:originals` passes it, changes nothing any more)
  // `--monster=54,79` builds only these monster models (ids of the monster registry) and keeps the rest of both registries
  const monsterArg = process.argv.find((a) => a.startsWith("--monster="))?.slice(10);
  if (PACK) {
    // a pack builds only what it names, into its own sources: `--monster=92,93` (the ids of its extension) and/or `--only=obj_capybara` (static models of the table below); never everything
    if (monsterArg === undefined && only === undefined) throw new Error(`--pack=${PACK} needs --monster=<ids> and/or --only=<key prefix>: a pack builds only what it brings`);
    if (monsterArg !== undefined) {
      const built = await buildFantasticMonsters(profile, new Set(monsterArg === "all" ? Object.keys(fantasticModelJobs()).map(Number) : monsterArg.split(",").map(Number)));
      const file = join(OUT, PROFILES[profile].monsterRegistry);
      const previous = existsSync(file) ? (JSON.parse(readFileSync(file, "utf-8")) as Record<string, MonsterModel>) : {};
      // (`all` is the whole table: a monster that left it (1.3.7: the Mummy King went back to Classic's model) loses its entry and its file, or the pack would keep drawing it)
      if (monsterArg === "all") {
        for (const [id, m] of Object.entries(previous)) {
          if (id in built) continue;
          delete previous[id];
          const stale = join(OUT, m.file);
          if (existsSync(stale)) unlinkSync(stale);
          console.log(`  removed stale monster ${id}`);
        }
      }
      ensureDir(file);
      writeFileSync(file, JSON.stringify({ ...previous, ...built }, null, 1));
      for (const [id, m] of Object.entries(built)) console.log(`monster ${id}: ${m.tris} tris ${Math.round(m.bytes / 1024)} KB ${m.animated ? "animated" : "static"} bounds ${m.bounds.map((v) => Math.round(v * 100) / 100).join(",")}`);
    }
    if (only !== undefined) {
      const built = await buildAllModels(only, profile);
      const file = join(OUT, PROFILES[profile].staticRegistry);
      const previous = existsSync(file) ? (JSON.parse(readFileSync(file, "utf-8")) as Record<string, ModelInfo>) : {};
      ensureDir(file);
      writeFileSync(file, JSON.stringify({ ...previous, ...built }, null, 1));
      for (const [key, info] of Object.entries(built)) console.log(`${key}: ${info.tris} tris ${Math.round(info.bytes / 1024)} KB bounds ${info.bounds.map((v) => Math.round(v * 100) / 100).join(",")}`);
    }
    process.exit(0);
  }
  if (monsterArg !== undefined) {
    const ids = new Set(monsterArg.split(",").map(Number));
    const built = await buildMonsters(profile, ids);
    const file = join(OUT, PROFILES[profile].monsterRegistry);
    const previous = existsSync(file) ? (JSON.parse(readFileSync(file, "utf-8")) as Record<string, MonsterModel>) : {};
    writeFileSync(file, JSON.stringify({ ...previous, ...built }, null, 1));
    for (const [id, m] of Object.entries(built)) console.log(`monster ${id}: ${m.tris} tris ${Math.round(m.bytes / 1024)} KB`);
    process.exit(0);
  }
  const registry = await buildAllModels(only, profile);
  let bytes = 0;
  let tris = 0;
  for (const [key, info] of Object.entries(registry).sort()) {
    bytes += info.bytes;
    tris += info.tris;
    console.log(`${key.padEnd(24)} ${String(info.tris).padStart(6)} tris ${String(Math.round(info.bytes / 1024)).padStart(6)} KB`);
  }
  console.log(`static: ${Object.keys(registry).length} models, ${tris} tris, ${mb(bytes)} MB`);
  // a partial build (--only) updates its entries and keeps the others
  const registryFile = join(OUT, PROFILES[profile].staticRegistry);
  const previous = only && existsSync(registryFile) ? (JSON.parse(readFileSync(registryFile, "utf-8")) as Record<string, ModelInfo>) : {};
  writeFileSync(registryFile, JSON.stringify({ ...previous, ...registry }, null, 1));
  if (!only) {
    const monsters = await buildMonsters(profile);
    let mBytes = 0;
    for (const m of Object.values(monsters)) mBytes += m.bytes;
    const animated = Object.values(monsters).filter((m) => m.animated).length;
    console.log(`monsters: ${Object.keys(monsters).length} models (${animated} animated), ${mb(mBytes)} MB`);
    writeFileSync(join(OUT, PROFILES[profile].monsterRegistry), JSON.stringify(monsters, null, 1));
    pruneStale(new Set([...Object.keys(registry), ...Object.keys(monsters).map((id) => `monster_${id}`)]), profile);
  }
}
