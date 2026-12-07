import { flipWinding } from "./winding";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import type { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Scene } from "@babylonjs/core/scene";
import "@babylonjs/loaders/glTF";
import { packBrings } from "../assets/pack";
import { QUEST_PROP } from "../data/quest-table";
import { assetUrl, type StaticModelInfo } from "./assets";
import { createProceduralModels } from "./proceduralProps";
import type { PropWatcher } from "./fx";
import type { PropInstance } from "./terrainMesher";

interface InstancedModel {
  meshes: Mesh[];
  /** Height of the model's base in model units: the slab top for tile models, the lowest point otherwise. */
  base: number;
  /** Extra sink so that slabs do not fight with the terrain surface (world units). */
  sink: number;
  /** Middle of the bounding box in x and z (model units), for models placed by their centre. */
  centre: [number, number];
  /** instance matrices per owner (chunk key), concatenated on flush */
  buffers: Map<string, Float32Array>;
  dirty: boolean;
}

/**
 * The brightness the colour texture of a model is brought to (mean luma, 0 to 1). The old textures are painted dark: a fountain
 * averages 0.26, a chest 0.16, and the old game lit them to about 0.5 (the fountain of the town square in screenshot 15 is
 * 156/124/80 where its texture is 70/67/52). Bright textures (houses, grass, the ground tiles) need nothing.
 */
const TARGET_BRIGHTNESS = 0.5;
const MAX_BOOST = 4;

/**
 * Factor on the colour texture. The models are loaded with their textures as stored (`useSRGBBuffers: false`, see `load`), like
 * the flat textures of the terrain and the walls, which is how the old game lit them: texture times light, no gamma. (The first
 * versions let the GPU decode them from sRGB without encoding the result again: every texture came out squared, dark ones
 * black, and one boost per kind of model papered over it for the average texture of the kind.)
 */
export function textureBoost(key: string, info?: { mean?: number }): number {
  // effects glow, whatever their texture
  if (key.startsWith("proj_")) return 1.2;
  // the dungeon floor atlas (the old model of the floor): one island per stone with black padding between, so it renders darker than a flat texture
  if (key === "blk_floor") return FLOOR_BOOST;
  const mean = info?.mean;
  if (mean === undefined || mean <= 0) return 1.2;
  return Math.max(1, Math.min(MAX_BOOST, TARGET_BRIGHTNESS / mean));
}

/**
 * Under the torch (underground, at night) an object is lit like the walls next to it: the same factor on its texture, so that a door
 * or a chest is neither brighter nor darker than its surroundings. The factor above brings the dark paint up to what the old game's
 * daylight showed (the fountain), which in the dungeon made a door glow among its walls.
 */
const DARK_LEVEL = 1.1;
/** The lowest level a texture may be brought to when it is brighter than the walls it stands in (a fortress frame in a dungeon). */
const MIN_DARK_LEVEL = 0.3;

/**
 * Models that are a piece of the flat wall itself (the hole of a castle or tower wall, 30. 11. 2026): they carry the wall's own texture and are lit exactly like the wall quads beside them,
 * texture at level 1 times the place's tint (`setWallTint`). A prop's texture is only brought to the wall's brightness in grey (`setReference`), which left the piece cold grey among warm walls.
 */
const WALL_PIECES: ReadonlySet<string> = new Set(["blk_fort_wall_broken"]);

/** Models that keep one level in every light: the 3D floor was calibrated under the torch, effects are unlit. */
const FIXED_LEVEL = (key: string): boolean => key === "blk_floor" || key.startsWith("proj_") || key === "ci_92" || QUEST_MODELS.has(key) || WALL_PIECES.has(key);

/**
 * The models of the quest keys and key cards. They are drawn unlit: under the torch a key was a dark speck above its golden glow (`GOLD_LAMP`),
 * and its colour (which key it is) could not be told from three cells away.
 */
const QUEST_GLOW = 1.5;
/**
 * Floor slabs whose top has vertices with a normal that points down (the undercut edges of the planks of `blk_wooden_floor`: 218 of its vertices, all at the top): lit from above they come
 * out black, two sided lighting does not help because their faces look up. Their normals are lifted to at least this much upward (48th playtest, "small black spots in the wooden floor").
 */
const LIFTED_NORMALS: ReadonlySet<string> = new Set(["blk_wooden_floor"]);
const NORMAL_LIFT = 0.45;
const QUEST_MODELS: ReadonlySet<string> = new Set(Object.values(QUEST_PROP).map((item) => `ci_${item}`));

/** How far an ordinary prop's lowest point lies under the height it is put at (world units), so that it does not float: a chest's lid is put by the same rule (`chestLid.ts`). */
export const PROP_SINK = 0.02;

/** The 3D dungeon floor as bright as the flat one at the same torch distance (measured: at 3 it came out 1.75 times brighter). */
const FLOOR_BOOST = 1.7;

/** How much of its own texture the town portal gives off, on top of the light that falls on it. */
const PORTAL_SHINE = 0.45;

/** How much of its own texture the Magical Orb mascot gives off, on top of the light that falls on it (more than the portal: the ball is small and has to read as the source of its glow). */
const ORB_SHINE = 0.75;

/**
 * Models that are painted brighter than the walls they stand in, as a factor on their colour (43rd playtest, point 2). The cave's way out is lit up from the same
 * level as the rock around it, but its frame stones are light and the dark opening drags the mean of the texture down, so the frame stood out from the wall (measured
 * under the torch: 45 against 25 of 255). 0.65 brings it to about 29.
 */
const MODEL_DIM: Record<string, number> = { blk_cave_exit: 0.65, gnd_swamp: 0.8, gndx_swamp: 0.8 };

/**
 * A colour factor per model (48th playtest, point 6): the wooden support beam (item 99) is a bright orange, the wood of the dungeon's ceiling a dark brown. The mean colours of the two
 * textures are 110/66/25 and 49/32/17 of 255; the ratio of the two, scaled to the same lightness (the texture boost already levels that), is 0.83/0.90/1.27, and a little less than that
 * all over because the ceiling hangs in the shadow of the torch's light.
 */
const MODEL_TINT: Record<string, readonly [number, number, number]> = {
  ci_99: [0.71, 0.77, 1.08],
  // 53rd playtest, point 11: the slab of a broken dungeon wall is grey (mean 60/54/51), the walls beside it brown (46/38/31): the ratio of the two, normalised to red
  blk_dungeon_wall_broken: [1.0, 0.92, 0.79],
};

/**
 * Stretches the colour texture of a model (53rd playtest, point 15): the stone columns of the dungeons and castles showed their stone twice as dense as the walls beside them; the texture
 * of the model is now twice as wide (`uScale` 0.5). `[u, v]` are the scale factors; each model loads a texture of its own, so no shared texture is touched.
 */
const TEXTURE_STRETCH: Record<string, readonly [number, number]> = { blk_pillars_dungeon: [0.5, 1], blk_pillars_castle: [0.5, 1] };

/** Opacity of the see-through attack effects (the old game gave the fireball 0.7 and the poison cloud 0.3). */
const PROJECTILE_ALPHA: Record<string, number> = { proj_fire: 0.85, proj_poison: 0.6 };

/** Strength of a kept normal map (`keepNormalMap`). */
const BUMP_LEVEL = 2.5;

/** Replaces the glTF PBR material by a cheap StandardMaterial with the same colour texture. */
/** Turns the normals that point down or hardly up (`LIFTED_NORMALS`) towards the sky, as far as `NORMAL_LIFT` asks. */
function liftNormals(mesh: Mesh): void {
  const normals = mesh.getVerticesData(VertexBuffer.NormalKind);
  if (!normals) return;
  const out = Float32Array.from(normals);
  for (let i = 0; i < out.length; i += 3) {
    if (out[i + 1]! >= NORMAL_LIFT) continue;
    out[i + 1] = NORMAL_LIFT;
    const len = Math.hypot(out[i]!, out[i + 1]!, out[i + 2]!);
    out[i] = out[i]! / len;
    out[i + 1] = out[i + 1]! / len;
    out[i + 2] = out[i + 2]! / len;
  }
  mesh.setVerticesData(VertexBuffer.NormalKind, out, false);
}

/**
 * 1.3.4: every model (monsters, their weapons, props) glows from within by this share of its own colour, in daylight and under the torch alike: the faces that look away from every light (the back of a
 * monster, the underside of a chest, an arm in the shadow of the body) stayed black and the figure fell apart into a dark shape with a lit rim. It is the material's ambient colour (the scene's is white,
 * `createRenderer`), so it is multiplied with the texture and follows `monsterBoost` and the daylight levels. Not for the models that are drawn unlit or that match the flat walls and floors (`NO_GLOW`).
 */
export const MODEL_AMBIENT = 0.14;

/** The models that do not glow from within: effects and quest models (drawn unlit already), and the pieces of the ground and the walls (`blk_*`, `gnd*`, `veg_*`, `mtn_*`), whose look is matched to the flat textures round them. */
const noGlow = (key: string): boolean => key.startsWith("proj_") || key === "ci_92" || QUEST_MODELS.has(key) || key.startsWith("blk_") || key.startsWith("gnd") || key.startsWith("veg_") || key.startsWith("mtn_");

export function toStandardMaterial(mat: PBRMaterial | StandardMaterial, scene: Scene, boost = 1): StandardMaterial {
  if (mat instanceof StandardMaterial) return mat;
  const std = new StandardMaterial(mat.name, scene);
  std.ambientColor = new Color3(MODEL_AMBIENT, MODEL_AMBIENT, MODEL_AMBIENT);
  std.diffuseTexture = mat.albedoTexture;
  if (std.diffuseTexture) std.diffuseTexture.level = boost;
  std.diffuseColor = mat.albedoColor ?? Color3.White();
  // a model that keeps its normal map (`keepNormalMap` in the pipeline: the city's floor tiles) shows its joints and engravings in the light
  if (mat.bumpTexture) {
    std.bumpTexture = mat.bumpTexture;
    // daylight lights a floor from above at a flat angle: the map's own strength shows the joints only faintly, doubled they read as relief
    std.bumpTexture.level = BUMP_LEVEL;
    std.invertNormalMapX = mat.invertNormalMapX;
    std.invertNormalMapY = mat.invertNormalMapY;
  }
  std.specularColor = Color3.Black();
  std.backFaceCulling = mat.backFaceCulling;
  return std;
}

/**
 * Draws props with thin instances: one draw call per model and mesh for all chunks together. Chunks hand in their
 * instance lists; `flush` rebuilds the GPU buffers of the models that changed (once per frame at most).
 */
export class PropRenderer {
  private readonly models = new Map<string, InstancedModel>();
  private readonly containers: AssetContainer[] = [];

  /** The colour textures whose level follows the light, with their level in daylight. */
  private readonly exposed: { texture: BaseTexture; day: number; mean?: number }[] = [];
  private daylight = 1;
  /**
   * Brightness of the walls around the party under its own light (mean luma of the wall texture times the tint of the place), or null
   * outside a generated interior. A door, gate or chest is painted brighter than the wall next to it (a dungeon door 0.20 against
   * 0.16, and the wall is also tinted by the ambient colour), so under the torch it came out up to twice as bright: with a reference each
   * texture is only lifted to what the walls show.
   */
  private reference: number | null = null;
  /** The floor of the shown interior stands this high (56th playtest, point 7): what stands on it rises with it (`setRise`). */
  private rise: { owner: string; dy: number; skip: readonly string[]; also: readonly string[] } | null = null;

  constructor(private readonly scene: Scene) {}

  /**
   * Lifts every prop of the owner `owner` (the interior view: its own owner and the ones that start with `owner:`, except the parts named in `skip`, which are the floor, ceiling
   * and walls themselves) and of the owners in `also` by `dy`, for a floor model that lies higher than the flat floor. Takes effect for the instances set afterwards. Null: no lift.
   */
  setRise(rise: { owner: string; dy: number; skip?: readonly string[]; also?: readonly string[] } | null): void {
    this.rise = rise && rise.dy !== 0 ? { owner: rise.owner, dy: rise.dy, skip: rise.skip ?? [], also: rise.also ?? [] } : null;
  }

  private riseOf(owner: string): number {
    const r = this.rise;
    if (!r) return 0;
    if (r.also.includes(owner)) return r.dy;
    if (owner !== r.owner && !owner.startsWith(`${r.owner}:`)) return 0;
    return r.skip.some((s) => owner === `${r.owner}:${s}`) ? 0 : r.dy;
  }

  /** `day` from 0 (only the party's light) to 1 (daylight): the level of each texture between `DARK_LEVEL` and its daylight boost. */
  setDaylight(day: number): void {
    const d = Math.max(0, Math.min(1, day));
    if (Math.abs(d - this.daylight) < 0.02) return;
    this.daylight = d;
    for (const e of this.exposed) e.texture.level = this.levelOf(e.day, e.mean);
  }

  /** The tint of the walls of the shown interior (their material's diffuse colour: the theme's ambient colour), or null for white. Applies to the `WALL_PIECES`, also those loaded later. */
  private wallTint: Color3 | null = null;

  setWallTint(hex: string | null): void {
    this.wallTint = hex ? Color3.FromHexString(hex) : null;
    for (const key of WALL_PIECES) this.applyWallTint(key);
  }

  private applyWallTint(key: string): void {
    for (const mesh of this.models.get(key)?.meshes ?? []) {
      const mat = mesh.material;
      if (mat instanceof StandardMaterial) mat.diffuseColor = this.wallTint ? this.wallTint.clone() : Color3.White();
    }
  }

  /** The brightness of the walls the objects stand among (`reference`), or null where there is no such thing. */
  setReference(brightness: number | null): void {
    if (this.reference === brightness) return;
    this.reference = brightness;
    for (const e of this.exposed) e.texture.level = this.levelOf(e.day, e.mean);
  }

  private levelOf(day: number, mean?: number): number {
    const cap = this.reference !== null && mean ? Math.max(MIN_DARK_LEVEL, Math.min(DARK_LEVEL, this.reference / mean)) : DARK_LEVEL;
    const dark = Math.min(day, cap);
    return dark + (day - dark) * this.daylight;
  }

  /** `progress` is told the share that has arrived (0 to 1) after every model, for the start message. */
  async preload(infos: Record<string, StaticModelInfo>, keys: string[], progress?: (share: number) => void): Promise<void> {
    this.addProcedural();
    let done = 0;
    await Promise.all(keys.map((key) => this.load(key, infos[key]).then(() => progress?.(++done / keys.length))));
  }

  private addProcedural(): void {
    for (const { key, mesh } of createProceduralModels(this.scene)) {
      mesh.thinInstanceSetBuffer("matrix", new Float32Array(0), 16, true);
      mesh.alwaysSelectAsActiveMesh = false;
      mesh.setEnabled(false);
      this.models.set(key, { meshes: [mesh], base: 0, sink: 0, centre: [0, 0], buffers: new Map(), dirty: false });
    }
  }

  private async load(key: string, info: StaticModelInfo | undefined): Promise<void> {
    if (!info) {
      console.warn(`prop model ${key} is not in the asset registry`);
      return;
    }
    // createInstances: false gives every node its own Mesh, which can be baked and thin-instanced
    const container = await LoadAssetContainerAsync(assetUrl(info.file), this.scene, { pluginOptions: { gltf: { createInstances: false, useSRGBBuffers: false } } });
    container.addAllToScene();
    this.containers.push(container);
    const boost = textureBoost(key, info);
    const meshes: Mesh[] = [];
    for (const m of container.meshes as AbstractMesh[]) {
      if (m.getTotalVertices() === 0) continue;
      const mesh = m as Mesh;
      if (typeof mesh.bakeCurrentTransformIntoVertices !== "function") throw new Error(`prop ${key}: unexpected mesh class ${m.getClassName()}`);
      mesh.computeWorldMatrix(true);
      mesh.setParent(null);
      mesh.bakeCurrentTransformIntoVertices(); // thin instances replace the world matrix, so the glTF root flip is baked in
      if (info.fromObj) flipWinding(mesh);
      if (LIFTED_NORMALS.has(key)) liftNormals(mesh);
      if (mesh.material) {
        const std = toStandardMaterial(mesh.material as PBRMaterial | StandardMaterial, this.scene, boost);
        if (noGlow(key)) std.ambientColor = Color3.Black();
        // models converted from OBJ have patches that face inward (the simplifier and the old authoring tools do not care):
        // showing both sides keeps those from vanishing. They are not lit from both sides (`twoSidedLighting`): after `flipWinding`
        // the outer faces count as back faces, so that lit the model with its normals turned around, which under a point light
        // (the party's torch, the Light spell) left chests, the dungeon entrance and every campaign decoration black. Daylight
        // does not show it, the hemisphere light has the same colour on both sides.
        if (info.fromObj) std.backFaceCulling = false;
        // the city's wall piece and floor tile (they keep their normal map) are double sided glTF with undercut relief: the faces of the engravings that look away from
        // the torch are drawn from behind, and without lighting from both sides those came out black at night (the "black spots" of the city walls). Not for OBJ (above)
        // The cottage (53rd playtest, point 9: "black spots" on the one at 142/88; not reproduced in four views by day and at night, so this is a precaution) is a double sided glTF as well:
        // a face that is drawn from behind is lit from behind
        // bug_fix_85: pyramids and castles had black patches at night, so every glTF model of the open country (`poi_*`: places, `obj_*`: cottage and the other models of the view) is lit from both sides
        if (!info.fromObj && (std.bumpTexture || key.startsWith("poi_") || key.startsWith("obj_") || (key.startsWith("blk_") && key.includes("broken")))) std.twoSidedLighting = true;
        // attack effects glow: the old game drew them with an unlit shader, and in a torch-lit dungeon they would fade out
        // a few tiles away from the party otherwise
        if (key.startsWith("proj_")) {
          std.disableLighting = true;
          std.emissiveColor = Color3.White();
          const alpha = PROJECTILE_ALPHA[key];
          if (alpha !== undefined) std.alpha = alpha;
        }
        // the acid puddle is a lumpy blob whose simplified normals point every which way, so it came out nearly black under the
        // torch although its texture is bright green; the old game drew it with the unlit shader anyway
        if (key === "ci_92") {
          std.disableLighting = true;
          std.emissiveColor = Color3.White();
          // the boost above is for lit surfaces; unlit, the texture shows as painted
          if (std.diffuseTexture) std.diffuseTexture.level = 1;
        }
        if (QUEST_MODELS.has(key)) {
          std.disableLighting = true;
          if (std.diffuseTexture) {
            std.emissiveColor = Color3.White();
            std.diffuseTexture.level = QUEST_GLOW; // a little over the painted colour: the dark keys (blue, black) must still read from three cells away
          } else std.emissiveColor = std.diffuseColor; // a model painted by its material colour, not by a texture
        }
        // the town portal (item 3) glows from within (36th playtest, point 16): its blue light reached three cells, but the stone of the frame stayed dark. The painted
        // texture also shines on its own, so it reads from afar and under the torch alike
        if (key === "ci_3" && std.diffuseTexture) {
          std.emissiveTexture = std.diffuseTexture;
          std.emissiveColor = new Color3(PORTAL_SHINE, PORTAL_SHINE, PORTAL_SHINE);
        }
        // the Magical Orb mascot (item 10) shines through its own texture: its gold lamp sits at the height of the ball, so the light came from below and left the top dark
        if (key === "ci_10" && std.diffuseTexture) {
          std.emissiveTexture = std.diffuseTexture;
          std.emissiveColor = new Color3(ORB_SHINE, ORB_SHINE, ORB_SHINE);
        }
        const dim = MODEL_DIM[key];
        if (dim !== undefined) std.diffuseColor = std.diffuseColor.scale(dim);
        // (the orange of the support beam is the beam's: Fantastic Islands' statue head of item 99 has its own colours)
        const tint = key === "ci_99" && packBrings("models-original/ci_99.glb") ? undefined : MODEL_TINT[key];
        if (tint) std.diffuseColor = std.diffuseColor.multiply(new Color3(...tint));
        // like the wall's texture: level 1, the tint comes from the diffuse colour (`setWallTint`)
        if (WALL_PIECES.has(key) && std.diffuseTexture) std.diffuseTexture.level = 1;
        const stretch = TEXTURE_STRETCH[key];
        if (stretch && std.diffuseTexture) {
          (std.diffuseTexture as Texture).uScale = stretch[0];
          (std.diffuseTexture as Texture).vScale = stretch[1];
        }
        mesh.material = std;
        const texture = std.diffuseTexture;
        if (texture && !FIXED_LEVEL(key) && !this.exposed.some((e) => e.texture === texture)) {
          this.exposed.push({ texture, day: texture.level, mean: info.mean });
          texture.level = this.levelOf(texture.level, info.mean);
        }
      }
      mesh.isPickable = false;
      mesh.alwaysSelectAsActiveMesh = false;
      mesh.thinInstanceSetBuffer("matrix", new Float32Array(0), 16, true);
      mesh.setEnabled(false);
      meshes.push(mesh);
    }
    for (const node of container.transformNodes) node.setEnabled(false);
    const tileModel = key.startsWith("veg_") || key.startsWith("mtn_") || key.startsWith("gnd");
    const [minX, , minZ, maxX, , maxZ] = info.bounds;
    this.models.set(key, {
      meshes,
      base: tileModel ? info.groundTop : info.bounds[1],
      // the reduced ground tiles are sunk so that only their lumps show over the flat ground; the full ones (ultra) bring their own ground and lie on top of it, or the flat quad would hide it
      sink: key.startsWith("gndx_") ? -0.03 : tileModel ? 0.04 : PROP_SINK,
      centre: [(minX + maxX) / 2, (minZ + maxZ) / 2],
      buffers: new Map(),
      dirty: false,
    });
    if (WALL_PIECES.has(key)) this.applyWallTint(key);
  }

  /**
   * Loads the models that are not loaded yet (interior objects are fetched when the first interior opens).
   * `progress` is told the share that has arrived (0 to 1) after every model, for the loading screen.
   */
  async ensure(infos: Record<string, StaticModelInfo>, keys: string[], progress?: (share: number) => void): Promise<void> {
    const missing = keys.filter((k) => !this.models.has(k) && infos[k]);
    let done = 0;
    await Promise.all(
      missing.map((k) =>
        this.load(k, infos[k]).then(() => {
          progress?.(++done / missing.length);
        }),
      ),
    );
  }

  has(key: string): boolean {
    return this.models.has(key);
  }

  /**
   * A copy of a loaded model with its colour multiplied by `hex` and a glow of its own (quest_8's crystals: the file is white and the game tints it, quest document 1.10). One copy
   * per colour, shared by every instance of it: the materials of a model belong to all its instances, so nothing is ever tinted per instance. Returns the key of the copy to
   * give `setInstances`, or `base` while the model is not loaded.
   */
  tinted(base: string, hex: string, glow = 0.8): string {
    const key = `${base}@${hex}@${glow}`;
    if (this.models.has(key)) return key;
    const source = this.models.get(base);
    if (!source) return base;
    const rgb = new Color3(parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255);
    const meshes = source.meshes.map((m, i) => {
      // its own geometry, not a clone of the mesh: copies that share one geometry draw each other's thin instances (only one of them showed, the others were never drawn)
      const copy = new Mesh(`${key}:${i}`, this.scene);
      VertexData.ExtractFromMesh(m).applyToMesh(copy);
      const std = m.material as StandardMaterial | null;
      if (std) {
        const mat = std.clone(`${key}:${i}`) as StandardMaterial;
        // the pictures are the model's own (their day and night levels are kept for the model, `exposed`)
        mat.diffuseTexture = std.diffuseTexture;
        mat.bumpTexture = std.bumpTexture;
        mat.diffuseColor = rgb;
        mat.emissiveColor = rgb.scale(glow);
        // the glow is added to the picture, not multiplied by it: the crystal's texture is dark, and a glow multiplied by it came out as a dark olive instead of a shining colour (16. 11. 2026)
        mat.useEmissiveAsIllumination = true;
        copy.material = mat;
      }
      copy.isPickable = false;
      copy.alwaysSelectAsActiveMesh = false;
      copy.thinInstanceSetBuffer("matrix", new Float32Array(0), 16, true);
      copy.setEnabled(false);
      return copy;
    });
    this.models.set(key, { ...source, meshes, buffers: new Map(), dirty: false });
    return key;
  }

  /** Whoever wants to know which props come and go (the effects of the fountains): told after every `setInstances` and `removeOwner`. */
  private watcher: PropWatcher | null = null;

  watch(watcher: PropWatcher | null): void {
    this.watcher = watcher;
  }

  /** Replaces the instances of one owner (a chunk). */
  setInstances(owner: string, props: PropInstance[]): void {
    // the watcher (the water of the fountains) must see the props where they are drawn: on the raised floor of a town the water lay `rise` higher than its rings, which were hidden under it (bug_fix_78, point 1)
    const lifted = this.riseOf(owner);
    this.watcher?.set(owner, lifted === 0 ? props : props.map((p) => ({ ...p, y: p.y + lifted })));
    const byModel = new Map<string, PropInstance[]>();
    for (const p of props) {
      if (!this.models.has(p.model)) continue;
      let list = byModel.get(p.model);
      if (!list) byModel.set(p.model, (list = []));
      list.push(p);
    }
    const m = new Matrix();
    const rise = this.riseOf(owner);
    for (const [key, model] of this.models) {
      const list = byModel.get(key);
      if (!list) {
        if (model.buffers.delete(owner)) model.dirty = true;
        continue;
      }
      const buf = new Float32Array(list.length * 16);
      list.forEach((p, i) => {
        let x = p.x;
        let z = p.z;
        if (p.center) {
          // shift by the rotated offset of the model's middle so that the middle ends up at (p.x, p.z)
          const ox = -model.centre[0] * p.scale;
          const oz = -model.centre[1] * p.scale;
          const c = Math.cos(p.rotY);
          const s = Math.sin(p.rotY);
          x += ox * c + oz * s;
          z += -ox * s + oz * c;
        }
        const [sx, sy, sz] = p.scaleXYZ ?? [p.scale, p.scale, p.scale];
        // yaw, pitch and roll are applied as roll first, then pitch, then yaw: the order of the old engine's rotation=(pitch, yaw, roll)
        const lift = p.atOrigin ? 0 : model.base * sy + model.sink;
        const turn = Quaternion.RotationYawPitchRoll(p.rotY, p.rotX ?? 0, p.rotZ ?? 0);
        // a spin about the model's y axis comes first (row vectors: the left matrix is applied first)
        let rotation = turn;
        if (p.spin) {
          const turned = new Matrix();
          turn.toRotationMatrix(turned);
          rotation = Quaternion.FromRotationMatrix(Matrix.RotationY(p.spin).multiply(turned));
        }
        Matrix.ComposeToRef(new Vector3(sx, sy, sz), rotation, new Vector3(x, p.y - lift + rise, z), m);
        m.copyToArray(buf, i * 16);
      });
      model.buffers.set(owner, buf);
      model.dirty = true;
    }
  }

  /** Fades every instance of one model through the visibility of its meshes (1 = solid). Only for a model that is on screen once: the materials stay untouched, they are shared. */
  setVisibility(key: string, alpha: number): void {
    for (const mesh of this.models.get(key)?.meshes ?? []) mesh.visibility = alpha;
  }

  removeOwner(owner: string): void {
    this.watcher?.remove(owner);
    for (const model of this.models.values()) {
      if (model.buffers.delete(owner)) model.dirty = true;
    }
  }

  /** Pushes changed instance data to the GPU. */
  flush(): void {
    for (const model of this.models.values()) {
      if (!model.dirty) continue;
      model.dirty = false;
      let total = 0;
      for (const b of model.buffers.values()) total += b.length;
      const all = new Float32Array(total);
      let at = 0;
      for (const b of model.buffers.values()) {
        all.set(b, at);
        at += b.length;
      }
      for (const mesh of model.meshes) {
        mesh.thinInstanceSetBuffer("matrix", all, 16, true);
        mesh.thinInstanceRefreshBoundingInfo(true);
        mesh.setEnabled(total > 0);
      }
    }
  }

  /** Number of instances, for the debug overlay. */
  instanceCount(): number {
    let n = 0;
    for (const model of this.models.values()) for (const b of model.buffers.values()) n += b.length / 16;
    return n;
  }

  dispose(): void {
    for (const c of this.containers) c.dispose();
  }
}
