import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import type { TextureCache } from "./assets";

/** Inside the nearest far plane (the camera's far plane is the fog's end, 30 units at `close`, see `VIEW_FOG_RANGE`); the dome is drawn first and writes no depth, so its radius does not matter otherwise. */
const RADIUS = 25;
const AROUND = 36;
const RINGS = 16;
const MIN_ELEVATION = -12; // degrees below the horizon, hidden by the terrain and the fog
const SPAN = 90 - MIN_ELEVATION;
/** The haze over the horizon (1.3.14): as dense as the fog up to `HAZE_FULL` degrees above the horizon, gone at `HAZE_GONE`. A wall or a hill that the fog has swallowed or the far plane has cut off ends at the horizon, and the sky behind it was blue there. */
const HAZE_FULL = 5;
const HAZE_GONE = 26;

/**
 * Sky dome that follows the camera. The panorama of the old game (dark zenith, clouds near the horizon) is mapped by
 * elevation, tinted per biome and darkened at night.
 */
export class SkyDome {
  readonly mesh: Mesh;
  private readonly material: StandardMaterial;
  /** 1.3.14: a second dome in the colour of the fog, opaque at the horizon and clear above it (`setHaze`), so that what the far plane or the thin fog leaves out fades into the fog and not into the blue sky. */
  private readonly haze: Mesh;
  private readonly hazeMaterial: StandardMaterial;

  constructor(scene: Scene, textures: TextureCache) {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let ring = 0; ring <= RINGS; ring++) {
      const elevation = MIN_ELEVATION + (SPAN * ring) / RINGS; // degrees
      const e = (elevation * Math.PI) / 180;
      for (let seg = 0; seg <= AROUND; seg++) {
        const a = (seg / AROUND) * Math.PI * 2;
        positions.push(Math.sin(a) * Math.cos(e) * RADIUS, Math.sin(e) * RADIUS, Math.cos(a) * Math.cos(e) * RADIUS);
        // v = 0 is the bottom of the image (clouds), v = 1 the dark zenith. The panorama (2048 x 512 here, 8192 x 2048 in the old
        // game) runs once around the whole circle: its edges differ by about 3 of 255, so no mirroring is needed. An earlier
        // version mirrored it twice around, which squeezed every cloud to half its width.
        uvs.push(seg / AROUND, (elevation - MIN_ELEVATION) / SPAN);
      }
    }
    for (let ring = 0; ring < RINGS; ring++) {
      for (let seg = 0; seg < AROUND; seg++) {
        const a = ring * (AROUND + 1) + seg;
        const b = a + AROUND + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const mesh = new Mesh("sky", scene);
    const vd = new VertexData();
    vd.positions = positions;
    vd.indices = indices;
    vd.uvs = uvs;
    vd.normals = positions.map((p) => p / RADIUS);
    vd.applyToMesh(mesh, false);
    mesh.infiniteDistance = true;
    mesh.isPickable = false;
    mesh.applyFog = false;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.renderingGroupId = 0;

    const m = new StandardMaterial("sky", scene);
    const sky = textures.get("ui/sky01.webp", { wrap: true, mipmaps: false });
    sky.wrapU = Texture.WRAP_ADDRESSMODE;
    m.emissiveTexture = sky;
    m.diffuseColor = Color3.Black();
    m.specularColor = Color3.Black();
    m.disableLighting = true;
    m.backFaceCulling = false;
    m.fogEnabled = false;
    m.disableDepthWrite = true;
    mesh.material = m;
    this.mesh = mesh;
    this.material = m;

    // the gradient: a column of grey values read as opacity (white at the horizon, black from `HAZE_GONE` up), the rows from the zenith (top of the canvas) to the bottom of the dome
    const rows = 128;
    const gradient = new DynamicTexture("skyHazeGradient", { width: 1, height: rows }, scene, false);
    const context = gradient.getContext();
    for (let row = 0; row < rows; row++) {
      const elevation = 90 - ((row + 0.5) / rows) * SPAN;
      const t = Math.min(1, Math.max(0, (HAZE_GONE - elevation) / (HAZE_GONE - HAZE_FULL)));
      const grey = Math.round(255 * t * t * (3 - 2 * t));
      context.fillStyle = `rgb(${grey},${grey},${grey})`;
      context.fillRect(0, row, 1, 1);
    }
    gradient.update();
    gradient.wrapU = Texture.CLAMP_ADDRESSMODE;
    gradient.wrapV = Texture.CLAMP_ADDRESSMODE;
    gradient.getAlphaFromRGB = true;
    const hm = new StandardMaterial("skyHaze", scene);
    hm.opacityTexture = gradient;
    hm.diffuseColor = Color3.Black();
    hm.specularColor = Color3.Black();
    hm.emissiveColor = Color3.White();
    hm.disableLighting = true;
    hm.backFaceCulling = false;
    hm.fogEnabled = false;
    hm.disableDepthWrite = true;
    const haze = mesh.clone("skyHaze");
    haze.scaling.setAll(0.98);
    haze.material = hm;
    haze.infiniteDistance = true;
    haze.isPickable = false;
    haze.applyFog = false;
    haze.alwaysSelectAsActiveMesh = true;
    haze.renderingGroupId = 0;
    this.haze = haze;
    this.hazeMaterial = hm;
  }

  /**
   * The colour of the haze: the colour of the fog as it is now (night included). `fogEnd` is where the fog is closed, which is the far plane: the haze dome stands just inside it, so that it
   * covers only what lies beyond (what the far plane cuts) and never what the fog still shows. At a fixed radius it was drawn over every wall farther than that, whatever the view distance.
   */
  setHaze(fogColor: string, fogEnd?: number): void {
    this.hazeMaterial.emissiveColor = Color3.FromHexString(fogColor);
    this.haze.scaling.setAll(fogEnd ? Math.max(0.2, (fogEnd - 0.6) / RADIUS) : 0.98);
  }

  /** `tint` washes the panorama with a biome colour, `light` (0..1) darkens it for night. */
  set(tint: string, light: number): void {
    const c = Color3.FromHexString(tint);
    const k = 0.08 + 0.92 * light;
    // StandardMaterial adds the emissive colour to the emissive texture, so the texture level does the dimming
    // and the colour only adds a gentle biome-coloured haze.
    (this.material.emissiveTexture as { level: number }).level = 0.95 * k;
    this.material.emissiveColor = new Color3(c.r * 0.08 * k, c.g * 0.08 * k, c.b * 0.08 * k);
  }

  setVisible(visible: boolean): void {
    this.mesh.setEnabled(visible);
    this.haze.setEnabled(visible);
  }
}
