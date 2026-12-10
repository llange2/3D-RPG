import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { MultiMaterial } from "@babylonjs/core/Materials/multiMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { SubMesh } from "@babylonjs/core/Meshes/subMesh";
import { hash2 } from "../core/noise";
import { CRATE_ITEM, QUEST_PROP, TORCHLIGHT_ITEM, WALL_CRYSTAL_ITEM } from "../data/quest-table";
import { CAVE_HOLDER_OUT, CRYSTAL_MID, CRYSTAL_SCALE, FLOOR_HOLDER_SCALE, GLOW_LIT, HALO_OUT, HALO_SIZE, HALO_SIZE_WAITING, STAND_LIFT, WALL_CRYSTAL_ALONG, WALL_CRYSTAL_SCALE, WALL_CRYSTAL_TIP } from "./crystalLook";
import { headFacing } from "../actions/quests";
import { heapGone } from "../actions/registry";
import type { ActionInstance, MapContent } from "../actions/types";
import { hasRoundWalls, roundCorners, ROUND_ITEM, type RoundCorner } from "../interiors/roundCorners";
import { CELL, FACING_DELTA, type Facing, type InteriorMap, type LightLine } from "../interiors/types";
import type { StaticModelInfo, TextureCache } from "./assets";
import { LID_OF, LID_SECONDS, chestLidProp, lidEase } from "./chestLid";
import { faceOpenYaw } from "./facing";
import { groundTexture, type FlatTileSet } from "./flatGround";
import { InteriorDoors } from "./interiorDoors";
import { BROKEN_PIECES, CEILING_RELIEF, floorModelOfTexture, hasGroundModels, hasWallModels, wallModelOfTexture, type Environment } from "./environment";
import { CEILING_EDGE_VISIBLE, CELL_SIZE, ceilingDropOf, ceilingWindow, ceilingHeightOf, cellCenterX, cellCenterZ, cellX, cellZ, ceilingModelAt, environmentModels, floorModelAt, meshInterior, modelCeilingCells, modelFloorCells, wallHeightOf, type DoorFrame, type TownFace, type WallPanel } from "./interiorMesher";
import { DOOR_DEPTH, DOOR_FOOT, DOOR_LEAF, FRAME_PERIOD, INFILL_BACK, INFILL_DEPTH, OPENING_CENTER_X, TOWN_BROKEN, TOWN_PIECES, WINDOW_DEPTH, WINDOW_FIT, WINDOW_FORWARD, townWallActive } from "./townWall";
import { DECO_MODELS } from "../data/wall-deco";
import { OVEN_ITEM } from "./ovenFx";
import { ALTAR_SCALE, decoSink, shownItem, themedProp, wallHolderDistance, WALL_HUNG } from "./interiorProps";
import { floatY, ITEM_MODELS, itemModelKey, itemProp, MAGIC_FLAMES_ITEM } from "./itemProps";
import { InteriorTraps } from "./interiorTraps";
import { GlowLines, type Halo } from "./glowLines";
import { FLAT_Z_OFFSET, flatTileMaterial } from "./materials";
import type { PropRenderer } from "./props";
import type { PropInstance } from "./terrainMesher";
import type { Renderer } from "./engine";

/** The reliefs the user made (not the moose king's carving): the wall decorations that are sunk into a wall of 3D pieces (`decoSink`). */
const DECO_ITEMS: ReadonlySet<number> = new Set(Object.keys(DECO_MODELS).map(Number));

/** The light of a place with the crystal paths of quest_8, as the view draws it (`InteriorView.setCrystals`); colours are `#rrggbb`. */
export interface CrystalScene {
  /** The crystals in the mouths of the wall holders: the cell in front of the wall, the way out of the wall and the colour of the crystal. */
  walls: { x: number; y: number; dir: Facing; color: string; glow: number }[];
  /** The crystals the party has set down. */
  stands: { x: number; y: number; color: string; glow: number }[];
  lines: LightLine[];
}
const BEARING_OF: Record<Facing, number> = { N: 0, E: 90, S: 180, W: 270 };

/** The old game hung its shop signs at 0.55 of the model size. */
const SIGN_SCALE = 0.55;
/** The old items of the quest keys and key cards (what a quest chest shows), and how fast they turn: about 30 degrees a second. */
const SPINNING_ITEMS: ReadonlySet<number> = new Set(Object.values(QUEST_PROP));
const SPIN_SPEED = 0.5;

/** The old dungeon floor and its scale (add_block 10): a cobbled mesh, one model per cell. */
const FLOOR_MODEL = "blk_floor";
/** The floor of a cave in the flat environments: the painted dirt tile (the 3D environments put the old dirt model over it, `FLOOR_MODELS`). */
const CAVE_FLOOR = "terrain/flat/dirt_full";
const FLOOR_SCALE: [number, number, number] = [1.5, 1.473, 1.5];
/**
 * Cells around the party that get a floor model (a square of 17 x 17 at the most, a few thousand triangles each). The torch
 * reaches 7 cells and the dungeon fog (density 0.075) leaves under 10 % of what lies farther, so the rest is not worth its
 * triangles; the Light spell thins the fog a little, and the cells at the edge of the window are still in view then.
 */
const FLOOR_RADIUS = 8;
/** The city's tiles are seen in daylight and far through the thin fog, so their window is wider; beyond it the flat floor quad below shows the same tiles. */
const CITY_FLOOR_RADIUS = 10;
/** The wall pieces of "Full 3D" within this many cells of the party; farther off, the flat wall behind them shows. */
const PANEL_RADIUS = 10;
/** The windows above are 10 cells at the full view share, under the open sky they grow to the 25 tiles of the farthest view (1.3.14, `fullRange`). */
const OPEN_SIGHT = 2.5;
/** A floor tile of the user's lies a hair above the flat floor quad it covers; a ceiling hangs a hair under the flat one (no z-fighting at 1 cm). */
const TILE_LIFT = 0.012;
const CEILING_GAP = 0.01;
/** The wooden support beam (item 99). */
const SUPPORT_BEAM = 99;
/** The tiles are cut to the cell and a little over, so that no seam of the background shows between two of them. */
const TILE_OVERLAP = 1.004;
/**
 * The cave's dirt tile (`gndx_dirt`) is a slab with rounded edges: its top bends down by 0.03 (model units) over the last bit and its sides fall 0.2 below the face, so two
 * neighbours leave a V-shaped groove whose bottom the flat quad cuts: the quad shone through as a light seam on every cell border, brightest under a crystal's light (4 Nov 2026).
 * Cut to the cell plus twice the bend (1.03), the flat tops of neighbours meet and nothing of the groove is left.
 */
const TILE_OVERLAP_BY_MODEL: Readonly<Record<string, number>> = { gndx_dirt: 1.05 };
/** The dirt tile (the floor of the caves): it lies turned in steps of 90 degrees (`pushFloor`). */
const DIRT_TILE = "gndx_dirt";
/**
 * Floor models whose relief the flat quad below would cut through (56th playtest, point 7): the level of the bottom of their body in model units. Set by the face alone, half of
 * the castle floor's stones lay under the quad, and the flat floor showed through them. These tiles lie with their body bottom `TILE_BASE_LIFT` above the quad, and everything that stands on
 * the floor rises with them (`PropRenderer.setRise`: chests, doors, traps, loot). The other floors stay as they were.
 */
const TILE_BOTTOM_BY_MODEL: Readonly<Record<string, number>> = { blk_fortress_floor: -0.006, blk_city_floor: -0.014 };
const TILE_BASE_LIFT = 0.004;
/** The share of the relief of a 3D floor tile (from its face to its highest point) that the feet of a monster stand on (`standLift`). */
const STAND_SHARE = 0.6;
/** The prop owner of the loot on the floor (`Game.lootOwner`): it stands on the same floor. */
const LOOT_OWNER = "loot";
/** The props of the interior view that are not carried by the floor: the floor, ceiling and walls themselves. */
const RISE_SKIP: readonly string[] = ["floor", "ceiling", "panels", "walls", "round", "sink"];
/** Neighbours that overlap share their flat top: every other cell sits this much higher, so the two never fight for the same depth. */
const TILE_PARITY_LIFT = 0.004;
/** How far a wall piece stands out of its wall, in world units (the old piece was 0.175 thick: the banners and the gate were set for that). */
const PANEL_DEPTH = 0.175;
/** How deep (share of the wall's height) the blocks of a town's half-timbered wall stand in the floor, so that the uneven floor leaves no gap under the bottom beam (1.3.10). */
const TOWN_SINK = 0.03;
/** How far a shop's sign is moved towards the street along the wall that carries it, in a town with the half-timbered wall (world units): the windows beside the door fill the middle of that wall. */
const SIGN_FORWARD = 1.45;
/**
 * 1.3.15 (Fantastic Islands' town wall): the bracket of a sign sat in the log it hangs on, and its hook stood over the log's top. The sign is moved away from the log (towards the street, along the way the model's hook points from)
 * by `SIGN_OUT` and down by `SIGN_DOWN`, so that the bracket touches the log's side and the top of its hook is level with the beam above the wall (the user's marks, `.ignore/Sign_positions.png`: about half the log's width
 * and the height of the hook's curl).
 */
const SIGN_OUT = 0.16;
const SIGN_DOWN = 0.15;
/** Yaw of a wall piece in front of its wall: the piece is turned so that its front, the side with the relief, looks into the cell. */
const PANEL_YAW = 0;

/**
 * The cave's walls and its way out are models of the old game (add_block 44 and 45: `Cave wall.glb` at scale 1.75 with its origin 1.5 up,
 * `Cave exit.glb` at 2.6 with its origin 1.6 up). Each is about a thousand triangles even reduced, so only the walls around the party are drawn.
 */
const CAVE_WALL = "blk_cave_wall";
const CAVE_EXIT = "blk_cave_exit";
const CAVE_WALL_RADIUS = 12;
/** Half the height of the rock piece in the file (`bounds` of `blk_cave_wall`, 0.938) and the margin by which the stretched piece reaches into the ceiling's back. */
const CAVE_WALL_HALF = 0.938;
const CAVE_WALL_OVERLAP = 0.05;
/** Yaw of the exit model so that it faces north, towards the party. The first reading of the old maps (opening towards the floor, glTF turned by half a circle) had it the wrong way round: the user saw it turned by 180 degrees. */
const CAVE_EXIT_YAW = 0;

/** The models of the rounded corners of the spaceship (`Round inner corner.obj`, `Round outer corner.obj`). */
export function roundModelKeys(map: InteriorMap): string[] {
  return hasRoundWalls(map) ? [itemModelKey(ROUND_ITEM.inner), itemModelKey(ROUND_ITEM.outer)].filter((k): k is string => k !== null) : [];
}

/** The old item 100, `Castle Gate.glb` (scale 1.5): its origin is the middle of the cell in front of the gate, the slab stands on that cell's far edge. */
const CASTLE_GATE_ITEM = 100;

/** The model of the gate of a generated castle and of a tower (quest document 1.7: the Fort door of the castle is the entrance of a tower too); the walls of the other places carry the door texture of their theme instead. */
export function castleGateModelKeys(map: InteriorMap): string[] {
  // (1.3.10: the gate of the castle is the way out of a Fantastic Islands town, in front of a plain block of its half-timbered wall)
  const key = (map.castle || map.dungeon?.tower || townWallActive(map)) && !map.styles ? itemModelKey(CASTLE_GATE_ITEM) : null;
  return key ? [key] : [];
}

/** The models a map needs beyond `INTERIOR_MODELS`: the rock pieces of a generated cave. */
export function caveModelKeys(map: InteriorMap): string[] {
  return map.kind === "cave" && !map.styles ? [CAVE_WALL, CAVE_EXIT] : [];
}

/**
 * The pillars of a generated level are the old game's "4 pillars" (four columns on the corners of one cell, fortress block 40), with the
 * texture of the place: the stone of the fortress wall in a dungeon, the pillar texture in a castle. A town uses the user's single column
 * (`blk_city_pillar`), four of which stand on the corners of a pillar cell (`SINGLE_PILLARS`).
 */
const PILLAR_MODELS: Partial<Record<InteriorMap["kind"], string>> = { dungeon: "blk_pillars_dungeon", fortress: "blk_pillars_castle", town: "blk_city_pillar" };

/** Pillar models that are one column (centred on their origin, 2 high and 0.6 wide) and not four: the view places one per corner of the cell. */
const SINGLE_PILLARS: ReadonlySet<string> = new Set(["blk_city_pillar"]);

/** The model of a map's pillars, if it has any. */
export function pillarModelKeys(map: InteriorMap): string[] {
  const key = PILLAR_MODELS[map.kind];
  return key && (map.pillars?.length ?? 0) > 0 ? [key] : [];
}

/** Mean luma of the wall textures (measured on the files: `tex_dungeon_wall` 0.160, ...), for `PropRenderer.setReference`. */
const WALL_MEAN: Record<string, number> = { tex_dungeon_wall: 0.16, tex_fortress_wall: 0.439, tex_cave: 0.276, tex_city_wall: 0.659, tex_cyber_wall: 0.257 };

/** How bright the walls of a map are under the party's light: the wall texture times the tint of the place. */
function wallBrightness(map: InteriorMap): number {
  const a = Color3.FromHexString(map.theme.ambient);
  return (WALL_MEAN[map.theme.wall] ?? 0.2) * (0.299 * a.r + 0.587 * a.g + 0.114 * a.b);
}

/** Objects of the `object` param of town lore actions. */
const TOWN_OBJECTS: Record<string, { model: string; scale: number }> = {
  statue: { model: "obj_statue", scale: 1.15 },
};

/**
 * What a broken wall leaves behind, as in the old maps: the brittle dungeon wall (block 17) becomes the cracked one (block 18) and the
 * brittle city wall (block 5) block 6, models that fill the cell and stand in the passage. A castle's wall (block 42) becomes plain floor
 * (block 43), and a cave or the cyber theme has no such model: the gap is just open. Until it is broken a wall that can be broken looks
 * like every other wall (the user's call), so there is nothing to draw for it.
 */
const BROKEN_WALL: Partial<Record<InteriorMap["kind"], { model: string; scale: [number, number, number]; glb: boolean }>> = {
  dungeon: { model: "blk_cracked_wall", scale: [1.5, 1.473, 1.5], glb: true },
  town: { model: "blk_city_cracked", scale: [1, 1, 1], glb: true },
};

/** How deep the old models of a broken wall stand (they are 0.3 to 0.45 deep as modelled): across the cell's edge, so that both sides are flush with the walls. */
const BROKEN_SLAB_DEPTH = 0.08;

const brokenWallLook =(map: InteriorMap) => (map.theme.id === "cyber" ? undefined : BROKEN_WALL[map.kind]);

/**
 * The broken wall of the castles and the towers (56th playtest, point 11: the user's `Broken_Fort_wall.glb`): every map whose walls are the fortress wall shows it where a wall gave way,
 * in every environment (the castle used to show an open cell, the tower the old dungeon's cracked wall). Since 1.3.3 it is built from the wall's own texture (see `FORT_BROKEN_HALF_WALL`).
 */
const FORT_WALL = "tex_fortress_wall";
const FORT_BROKEN = "blk_fort_wall_broken";
/**
 * Since 1.3.3 the file is `tools/assets/make-fort-wall-broken.ts`' own, modelled in world units (3 wide, 4.2 high, 1.07 deep with the rubble): its wall is a slab 0.24 deep whose face lies at z = -0.12,
 * the rubble lies on its -z side. It is not stretched in depth (`sz` = 1); only the height follows the wall of the map (4.5 in a tower, 4.2 in a castle).
 * bug_fix_85: the piece is turned by half a circle, so that the rubble spills towards the party, and stands with the face of its wall (not the outer end of the rubble) on the cell's edge: before,
 * the hole stood a hand's breadth behind the walls beside it and "jumped" when the wall broke.
 */
const FORT_BROKEN_HALF_WALL = 0.12;

/** The model a map needs for its broken walls (loaded with the others, before the first frame). */
export function brokenWallModelKeys(map: InteriorMap, content: MapContent): string[] {
  if (!content.actions.some((a) => a.kind === "breakable_wall")) return [];
  if (map.theme.wall === FORT_WALL) return [FORT_BROKEN];
  // 1.3.11: the wall that gave way in a town of Fantastic Islands is the user's broken block (a frame and the plaster with the hole), in every environment
  if (townWallActive(map)) return [...TOWN_BROKEN];
  const look = brokenWallLook(map);
  return look ? [look.model] : [];
}

/** Chest models by hash, so a map has a mix. */
const CHESTS = ["obj_chest", "obj_chest_iron", "obj_chest_noble", "obj_chest_sapphire"];
const SHRINES = ["obj_well_red", "obj_well_yellow", "obj_altar"];

/** Models the interior view may ask for; loaded on demand. `ci_87` is the blade that hangs in a guillotine trap (map item 87). */
export const INTERIOR_MODELS = [...CHESTS, ...SHRINES, "obj_sign_inn", "obj_sign_bank", "obj_sign_guild", "obj_sign_smith", "obj_sign_tavern", "obj_sign_temple", "obj_sign_training", "obj_fountain", "obj_statue", "obj_spear_trap", "obj_pit", "obj_guillotine", "ci_87", "obj_lantern"];

/**
 * Renders one interior: floor, ceiling and wall mesh in sections, doors and gates and object instances (chests, shrines,
 * shop signs). Rebuild after the layout changes (breakable wall broken).
 */
export class InteriorView {
  private mesh: Mesh | null = null;
  private multi: MultiMaterial | null = null;
  private materials = new Map<string, StandardMaterial>();
  private readonly doors: InteriorDoors;
  private readonly traps: InteriorTraps;
  /** Lines of light over the floor (so far only the debug showcase has them). */
  private readonly glow: GlowLines;
  private owner = "";
  private map: InteriorMap | null = null;
  private content: MapContent | null = null;
  private brokenWalls = new Set<string>();
  /** The game's set of used-up actions (the same object, so it is always current): a key that was taken is no longer drawn. */
  private opened: ReadonlySet<string> = new Set();
  /** Theme the cached materials belong to; they are cached by role (floor, wall, ...), so a new theme needs new ones. */
  private materialTheme = "";
  /** The player's choice (Options > Graphics > Environment). A model only takes effect when it is loaded. */
  private environment: Environment = "flat";
  /** Floor cells (grid indices) a 3D floor model covers on the current map, the cells under a 3D ceiling, the wall faces with a wall piece and the cell the party last stood on. */
  private floorCells: number[] = [];
  private ceilingCells: number[] = [];
  private panelList: WallPanel[] = [];
  /** The faces of a town's half-timbered wall that have 3D pieces (1.3.10); they are drawn with the panels. */
  private blockList: TownFace[] = [];
  /** Every face of the town wall that has 3D pieces, the mesh's indices as they were built, and which flat blocks are switched off now (`hideFlatBlocks`). */
  private townFaceList: TownFace[] = [];
  private flatBase: Uint32Array | null = null;
  private flatHidden = "";
  private floorFocus: { x: number; y: number } | null = null;
  private floorShown: { x: number; y: number } | null = null;
  private ceilingShown: { x: number; y: number } | null = null;
  private panelShown: { x: number; y: number } | null = null;
  /** Wall cells of a generated cave that touch the floor (grid indices), the cell last drawn around, and whether the cave's walls are models. */
  private caveWalls: number[] = [];
  private caveShown: { x: number; y: number } | null = null;
  private caveModels = false;
  /** Height factor of the cave's rock pieces: with the 3D ceiling the flat ceiling lies above the hanging relief, and the walls have to reach it (screen3: a gap of sky colour between wall and ceiling). 1 in the flat environment. */
  private caveWallStretch = 1;
  private roundList: RoundCorner[] = [];
  private roundShown = false;
  private roundModels = false;

  constructor(
    private readonly r: Renderer,
    private readonly textures: TextureCache,
    private readonly props: PropRenderer,
    private readonly staticInfo: Record<string, StaticModelInfo>,
  ) {
    this.doors = new InteriorDoors(props, staticInfo);
    this.traps = new InteriorTraps(props, staticInfo);
    this.glow = new GlowLines(r.scene);
  }

  private styleMaterial(key: string, map: InteriorMap): StandardMaterial {
    const [kind, index] = key.split(":") as [string, string];
    const style = map.styles!.list[Number(index)]!;
    const file = kind === "floor" ? style.floor : kind === "ceiling" ? style.ceiling : style.wall;
    const m = new StandardMaterial(`interior:${key}`, this.r.scene);
    const tex = this.textures.get(`${kind === "floor" && file?.endsWith("tex_cave") ? CAVE_FLOOR : groundTexture(file ?? "tex/tex_black")}.webp`);
    m.diffuseTexture = tex;
    m.specularColor = Color3.Black();
    m.diffuseColor = Color3.FromHexString(map.theme.ambient);
    if (style.glow) m.emissiveColor = new Color3(0.9, 0.35, 0.1);
    // the water texture is shared with the overworld's water and scrolled by `TerrainMaterials`, its scale lives in the UVs
    if (style.water) m.diffuseColor = new Color3(0.6, 0.78, 0.95);
    if (kind === "floor" && map.kind === "cave") m.diffuseColor = m.diffuseColor.scale(0.75);
    return m;
  }

  private material(key: string, map: InteriorMap): StandardMaterial {
    let m = this.materials.get(key);
    if (m) return m;
    if (key.startsWith("flat:")) {
      m = flatTileMaterial(this.r.scene, this.textures, key.slice(5), FLAT_Z_OFFSET);
      this.materials.set(key, m);
      return m;
    }
    if (map.styles && key.includes(":")) {
      m = this.styleMaterial(key, map);
      this.materials.set(key, m);
      return m;
    }
    if (key.startsWith("tw:")) {
      // a block of Fantastic Islands' half-timbered town wall (1.3.10): the picture is its own colour, only the light of the place tints it
      m = new StandardMaterial(`interior:${key}`, this.r.scene);
      m.diffuseTexture = this.textures.get(`tex/tw_${key.slice(3)}.webp`);
      m.specularColor = Color3.Black();
      m.diffuseColor = Color3.FromHexString(map.theme.ambient);
      this.materials.set(key, m);
      return m;
    }
    const t = map.theme;
    const file =
      key === "floor" ? t.floor : key === "ceiling" ? (t.ceiling ?? t.floor) : key === "door" ? t.door : t.wall;
    m = new StandardMaterial(`interior:${key}`, this.r.scene);
    m.diffuseTexture = this.textures.get(key === "floor" && map.kind === "cave" ? `${CAVE_FLOOR}.webp` : `tex/${file}.webp`);
    m.specularColor = Color3.Black();
    m.diffuseColor = Color3.FromHexString(t.ambient);
    if (key === "building") m.diffuseColor = Color3.FromHexString(t.ambient).multiply(new Color3(0.9, 0.82, 0.72));
    if (key === "floor" && map.kind === "cave") m.diffuseColor = Color3.FromHexString(t.ambient).scale(0.75);
    this.materials.set(key, m);
    return m;
  }

  /** `chestsLeft`: the chests that kept something (`GameState.chestLeft`): they were opened too. */
  show(map: InteriorMap, content: MapContent, opened: Set<string>, broken: Set<string>, chestsLeft: readonly string[] = [], keepLids = false): void {
    this.dispose();
    // style indices mean something different in every campaign map, so their materials are not shared between maps;
    // the role materials (floor, wall, ...) are only shared inside one theme: a town opened after a dungeon would
    // otherwise keep the dungeon's floor and walls
    const sameTheme = this.materialTheme === map.theme.id;
    for (const [k, m] of this.materials) {
      if (!sameTheme || k.includes(":")) {
        m.dispose();
        this.materials.delete(k);
      }
    }
    this.materialTheme = map.theme.id;
    this.map = map;
    this.content = content;
    // the objects are lit like the walls around them (`PropRenderer.setReference`); the hand-built maps mix their own blocks and keep the old levels
    this.props.setReference(map.styles ? null : wallBrightness(map));
    // the pieces of the flat wall (the hole of a castle or tower wall) are tinted like the wall's material
    this.props.setWallTint(map.styles ? null : map.theme.ambient);
    this.brokenWalls = new Set(broken);
    this.opened = opened;
    // the chests that were used before this visit stand open (the view that is built again for the same map, `keepLids`, keeps what the party opened since)
    if (!keepLids) {
      this.lidSwing.clear();
      this.lidOpen = new Map(content.actions.filter((a) => a.kind === "treasure" && (opened.has(a.uid) || chestsLeft.includes(a.uid))).map((a) => [a.uid, 1]));
    }
    this.owner = `interior:${map.key}`;
    this.floorFocus = null;
    this.caveShown = null;
    this.roundShown = false;
    this.ceilingShown = null;
    this.panelShown = null;
    this.updateRise();
    // the traps come first: an open pit has no floor, so the mesh needs to know about it
    this.traps.show(map, content, opened, this.owner);
    this.buildMesh();
    this.buildObjects();
    this.doors.show(map, content, opened, this.owner);
    this.pushCastleGate();
    this.pushStairDoors();
    this.glow.show([]);
  }

  /**
   * The wooden stairs of a tower end in the Fort door (49th playtest): on the back wall of the stair cell, one storey up, where the top of the stairs reaches it. It is the door the
   * stairs on the floor above lead down to (the same model, old item 100), stood on the stairs' last step like the castle gate stands on the exit cell.
   */
  private pushStairDoors(): void {
    const map = this.map;
    const stairs = map?.dungeon?.tower?.stairs;
    const key = map ? castleGateModelKeys(map)[0] : undefined;
    if (!map || !stairs || !key || !this.props.has(key)) return;
    const info = ITEM_MODELS[String(CASTLE_GATE_ITEM)]!;
    const storey = wallHeightOf(map);
    this.props.setInstances(
      `${this.owner}:stairdoor`,
      stairs.map((s) => ({ model: key, x: cellCenterX(s.up.x), y: storey, z: cellCenterZ(s.up.y), rotY: (Math.atan2(s.up.x - s.front.x, s.front.y - s.up.y) + 2 * Math.PI) % (2 * Math.PI), scale: info.scale, scaleXYZ: info.scale3 })),
    );
    this.props.flush();
  }

  /** The gate of a generated castle stands on the exit cell, its slab on the edge towards the wall behind it (where the other places have a door texture). */
  private pushCastleGate(): void {
    const map = this.map;
    const key = map ? castleGateModelKeys(map)[0] : undefined;
    if (!map || !key || !this.props.has(key)) return;
    const info = ITEM_MODELS[String(CASTLE_GATE_ITEM)]!;
    const bearing = (Math.atan2(map.exit.x - map.spawn.x, map.spawn.y - map.exit.y) + 2 * Math.PI) % (2 * Math.PI);
    let [x, z] = [cellCenterX(map.exit.x), cellCenterZ(map.exit.y)];
    let y = 0;
    let scale = info.scale;
    let scale3 = info.scale3;
    const frame = this.staticInfo["tw_frame"]?.bounds;
    const gate = this.staticInfo[key]?.bounds;
    if (townWallActive(map) && frame && gate) {
      // 1.3.14: the gate of a town of Fantastic Islands stands on the floor, in its own proportions, as high as the door leaf reaches (`DOOR_FOOT` + `DOOR_LEAF.height`), so that it is clear of the upper beam and
      // the logs (it was 90 % of what fits under the upper beam in 1.3.12; stretched to the door's box on the lower beam it was too narrow). Its slab keeps its place in the wall (the plane of the cell's edge).
      const height = wallHeightOf(map);
      const sunk = height * TOWN_SINK;
      const syw = (height + sunk) / (frame[4] - frame[1]);
      const frameY = -frame[1] * syw - sunk;
      const floor = this.rise;
      const reach = frameY + (DOOR_FOOT + DOOR_LEAF.height) * syw - floor;
      const k = Math.min(info.scale, reach / (gate[4] - gate[1]));
      const forward = [Math.sin(bearing), Math.cos(bearing)] as const;
      const slab = (gate[2] + gate[5]) / 2;
      const wallSide = (info.scale - k) * slab;
      x += forward[0] * wallSide;
      z += forward[1] * wallSide;
      y = floor - gate[1] * k;
      scale = k;
      scale3 = [k, k, k];
    }
    this.props.setInstances(`${this.owner}:gate`, [{ model: key, x, y, z, rotY: bearing, scale, scaleXYZ: scale3 }]);
    this.props.flush();
  }

  /** The view distance's share of the windows of floor and rock models around the party (1 = the full radius). */
  setViewShare(share: number): void {
    this.viewShare = share;
    if (!this.map) return;
    this.caveShown = null;
    this.roundShown = false;
    this.pushFloor(true);
    this.pushCeiling(true);
    this.pushPanels(true);
    if (this.floorFocus) {
      this.pushCaveWalls(this.floorFocus.x, this.floorFocus.y);
      this.pushRoundCorners(this.floorFocus.x, this.floorFocus.y);
    }
  }

  private viewShare = 1;
  private fogDensity = 0.075;

  /**
   * The fog density the map is seen through (the theme's, thinner with the Light spell): the window of 3D ceiling pieces reaches as far as the fog lets them be seen, so no piece pops
   * in at its edge. Only a change of the window redraws the ceiling.
   */
  setFogDensity(density: number): void {
    if (density === this.fogDensity) return;
    const before = ceilingWindow(this.fogDensity, this.ceilingShare());
    this.fogDensity = density;
    if (this.map && ceilingWindow(density, this.ceilingShare()) !== before) this.pushCeiling(true);
  }

  /** The 3D models of the environment on this map that are wanted and loaded: floors and ceilings from "3D Floor/Ceiling" on, wall pieces in "Full 3D". */
  private enabledModels(): Set<string> {
    const map = this.map;
    return new Set(map ? environmentModels(map, this.environment).filter((k) => this.props.has(k)) : []);
  }

  /**
   * 1.3.14: in Fantastic Islands the 3D pieces of a generated place do not give way to the flat picture in the distance (the change looked bad): their windows reach as far as one sees, and in a closed
   * place the fog is as thick as the smallest window needs (`minFogDensity`). What the player chose as Environment always wins: with "Flat" nothing is a model, and nothing changes for it.
   */
  private fullRange = false;
  setFullRange(on: boolean): void {
    if (this.fullRange === on) return;
    this.fullRange = on;
    if (this.map && !this.map.styles) {
      this.pushFloor(true);
      this.pushCeiling(true);
      this.pushPanels(true);
    }
  }

  private get ranged(): boolean {
    return this.fullRange && !!this.map && !this.map.styles;
  }

  /**
   * The share of the windows of 3D pieces (floor tiles, wall pieces, rock): the view distance's, and, with `fullRange` under the open sky of a town or castle, the whole of what is seen: the windows are 10
   * cells at the full share, and the farthest view is 25 tiles (the fog of `VIEW_FOG_RANGE` ends there, 10, 18 and 25 tiles).
   */
  private radiusShare(): number {
    return this.ranged && this.map!.theme.open ? this.viewShare * OPEN_SIGHT : this.viewShare;
  }

  /** The share for the 3D ceilings: their window follows the fog, and the fog is made thick enough for the smallest window, so the ceilings do not shrink with the view distance as well. */
  private ceilingShare(): number {
    return this.ranged ? 1 : this.viewShare;
  }

  /**
   * The least density of the exponential fog of a closed place that hides the edge of the smallest window of 3D pieces (the floor's): the view distance shrinks the windows, and a fog that is
   * thinner than that shows the flat picture beyond them as a ring of flat floor and wall. 0 where it does not apply (open places have linear fog of the view distance, `VIEW_FOG_RANGE`).
   */
  minFogDensity(): number {
    if (!this.ranged || this.map!.theme.open) return 0;
    const radius = Math.max(3, Math.round(FLOOR_RADIUS * this.viewShare));
    return Math.sqrt(-Math.log(CEILING_EDGE_VISIBLE)) / (radius * CELL_SIZE);
  }

  /** The player's choice of environment; takes effect at once on the map that is shown (the models it needs have to be loaded: `Game` asks for `environmentModels`). */
  setEnvironment(environment: Environment): void {
    if (this.environment === environment) return;
    this.environment = environment;
    if (this.map) {
      this.buildMesh();
      // a floor that lies higher carries its objects: they are built again where the lift changes
      if (this.updateRise() && this.content) {
        const at = this.floorFocus;
        this.show(this.map, this.content, new Set(this.opened), this.brokenWalls, [], true);
        if (at) this.focus(at.x, at.y);
      }
    }
  }

  /** The models the environment wants on the map that is shown (empty when it is flat), for `Game` to load before it switches. */
  environmentKeys(environment: Environment): string[] {
    return this.map ? environmentModels(this.map, environment) : [];
  }

  /** The painted ground tiles of the flat mode for the outdoor parts of campaign maps (null: the textured floor quads alone). Takes effect at once. */
  setFlatTiles(tiles: FlatTileSet | null): void {
    if (this.flatTiles === tiles) return;
    this.flatTiles = tiles;
    if (this.map) this.buildMesh();
  }

  private flatTiles: FlatTileSet | null = null;

  /**
   * The party stands on this cell: the floor models around it are the ones drawn. A floor model is a few thousand triangles, so
   * a whole dungeon of them would be far too much; the window moves with the party.
   */
  focus(cx: number, cy: number): void {
    this.floorFocus = { x: cx, y: cy };
    this.pushFloor(false);
    this.pushCeiling(false);
    this.pushPanels(false);
    this.pushCaveWalls(cx, cy);
    this.pushRoundCorners(cx, cy);
  }

  /**
   * All rounded corners of the spaceship, however far away (bug_fix_64, point 1: in a window of 14 cells they popped in one step at a time, and the wall
   * faces they cover are missing from the mesh, so what lay outside the window had gaps). The models are 22 and 36 triangles, a few hundred of them cost
   * nothing; the party's cell does not matter, so they are built once per map.
   */
  private pushRoundCorners(_cx: number, _cy: number): void {
    const map = this.map;
    const owner = `${this.owner}:round`;
    if (!map || !this.roundModels) return;
    if (this.roundShown) return;
    this.roundShown = true;
    const list: PropInstance[] = [];
    for (const c of this.roundList) {
      const inst = itemProp(ROUND_ITEM[c.kind], c.yaw, cellCenterX(c.x), cellCenterZ(c.y), this.staticInfo);
      if (inst) list.push(inst);
    }
    this.props.setInstances(owner, list);
    this.props.flush();
  }

  /**
   * One rock piece of the cave wall (`drop` = how far it has sunk). The piece keeps its foot where the old game has it (origin 1.5 up, half height 0.938 * 1.75)
   * and is stretched upwards by `caveWallStretch`, so the top moves and the foot stays under the floor.
   */
  private caveWallPiece(x: number, drop: number, z: number, rotY: number): PropInstance {
    const k = this.caveWallStretch;
    const foot = 1.5 - CAVE_WALL_HALF * 1.75;
    const piece: PropInstance = { model: CAVE_WALL, x, y: foot + CAVE_WALL_HALF * 1.75 * k - drop, z, rotY, scale: 1.75, atOrigin: true };
    return k === 1 ? { ...piece, y: 1.5 - drop } : { ...piece, scaleXYZ: [1.75, 1.75 * k, 1.75] };
  }

  /** The cave's rock pieces within `CAVE_WALL_RADIUS` cells of the party, and the way out. */
  private pushCaveWalls(cx: number, cy: number): void {
    const map = this.map;
    const owner = `${this.owner}:walls`;
    if (!map || !this.caveModels) return;
    if (this.caveShown && this.caveShown.x === cx && this.caveShown.y === cy) return;
    this.caveShown = { x: cx, y: cy };
    const list: PropInstance[] = [];
    // the way out stands in the wall behind the exit cell and opens towards it: no rock piece on that cell
    const dx = map.exit.x - map.spawn.x;
    const dy = map.exit.y - map.spawn.y;
    const exitCell = (map.exit.y + dy) * map.width + map.exit.x + dx;
    const wallRadius = Math.max(4, Math.round(CAVE_WALL_RADIUS * this.radiusShare()));
    for (const i of this.caveWalls) {
      if (i === exitCell) continue;
      const x = i % map.width;
      const y = (i - x) / map.width;
      if (Math.abs(x - cx) > wallRadius || Math.abs(y - cy) > wallRadius) continue;
      // the rock is the same on every side: turned in steps of 90 degrees by the cell, so neighbours do not repeat
      list.push(this.caveWallPiece(cellCenterX(x), 0, cellCenterZ(y), (((hash2(0x3a, x, y) >>> 8) % 4) * Math.PI) / 2));
    }
    list.push({ model: CAVE_EXIT, x: cellCenterX(map.exit.x + dx), y: 1.6, z: cellCenterZ(map.exit.y + dy), rotY: CAVE_EXIT_YAW, scale: 2.6, atOrigin: true });
    this.props.setInstances(owner, list);
    this.props.flush();
  }

  private pushFloor(force: boolean): void {
    const map = this.map;
    const owner = `${this.owner}:floor`;
    if (!map || this.floorCells.length === 0 || !this.floorFocus) {
      this.props.removeOwner(owner);
      this.floorShown = null;
      this.props.flush();
      return;
    }
    const at = this.floorFocus;
    // a few hundred matrices per step cost next to nothing, so the window follows the party cell by cell
    if (!force && this.floorShown && this.floorShown.x === at.x && this.floorShown.y === at.y) return;
    this.floorShown = { ...at };
    const list: PropInstance[] = [];
    for (const i of this.floorCells) {
      const x = i % map.width;
      const y = (i - x) / map.width;
      const model = floorModelAt(map, x, y);
      if (!model) continue;
      const near = Math.max(3, Math.round((model === FLOOR_MODEL ? FLOOR_RADIUS : CITY_FLOOR_RADIUS) * this.radiusShare()));
      if (Math.abs(x - at.x) > near || Math.abs(y - at.y) > near) continue;
      if (model === FLOOR_MODEL) {
        // the old game set the model 0.05 above the origin of its block; 0.02 keeps the model's ceiling plane under the real one
        list.push({ model, x: cellCenterX(x), y: 0.02, z: cellCenterZ(y), rotY: 0, scale: FLOOR_SCALE[0], scaleXYZ: FLOOR_SCALE, atOrigin: true });
        continue;
      }
      const fit = this.tileFit(model);
      // the face of the tile (not the tip of its highest engraving) lies a hair above the flat quad: set by the tips, the face lay under the quad and only the engravings showed
      if (!fit) continue;
      // 57th playtest, point 5: the dirt tile of the caves lies turned in steps of 90 degrees, by the cell, so that neighbours do not repeat; a quarter turn swaps the tile's two sides
      const turns = model === DIRT_TILE ? (hash2(0x3b, x, y) >>> 8) % 4 : 0;
      const scale: [number, number, number] = turns % 2 === 1 ? [fit.scale[2], fit.scale[1], fit.scale[0]] : fit.scale;
      list.push({ model, x: cellCenterX(x), y: this.tileOrigin(model, fit, (x + y) & 1), z: cellCenterZ(y), rotY: (turns * Math.PI) / 2, scale: scale[0], scaleXYZ: scale, atOrigin: true });
    }
    this.props.setInstances(owner, list);
    this.props.flush();
  }

  /** The height of a floor tile's origin: its face a hair over the flat quad, or, for a tile whose relief the quad would cut (`TILE_BOTTOM_BY_MODEL`), its body bottom. */
  private tileOrigin(model: string, fit: { scale: [number, number, number]; face: number }, parity: number): number {
    const bottom = TILE_BOTTOM_BY_MODEL[model];
    const lift = bottom !== undefined ? TILE_BASE_LIFT - bottom * fit.scale[1] : TILE_LIFT - fit.face * fit.scale[1];
    return lift + parity * TILE_PARITY_LIFT;
  }

  /** How high the floor of the shown map stands over the flat quad (the face of its tiles), 0 where the floor is flat or its tiles keep their face at the quad. */
  private floorRise(): number {
    const map = this.map;
    if (!map || !hasGroundModels(this.environment)) return 0;
    const model = floorModelOfTexture(map.theme.floor)?.model;
    if (!model || TILE_BOTTOM_BY_MODEL[model] === undefined || !this.props.has(model)) return 0;
    const fit = this.tileFit(model);
    return fit ? this.tileOrigin(model, fit, 0) + fit.face * fit.scale[1] : 0;
  }

  /** Tells the prop renderer what the floor carries. True when the lift changed (the objects built before have to be set again). */
  private updateRise(): boolean {
    const before = this.rise;
    this.rise = this.floorRise();
    this.props.setRise(this.owner ? { owner: this.owner, dy: this.rise, skip: RISE_SKIP, also: [LOOT_OWNER] } : null);
    return Math.abs(before - this.rise) > 1e-6;
  }

  private rise = 0;

  /** How high the floor of the shown map stands over the flat quad: the persons of a town stand on it (the monsters of a castle keep their 3 cm). */
  get floorLift(): number {
    return this.rise;
  }

  /**
   * How high a monster of Fantastic Islands stands over the flat floor quad (1.4.0, the user: the Fire Lizard stood in the 3D floor of a dungeon): the 3D floor's face lies a hair over the quad and the
   * relief of its stones (the cave's lumps of dirt most of all) reaches higher, so the feet go to the face plus a share of the relief. 0 on the flat floor, where the quad is the floor.
   * The grip editor's lift is relative to this, as it is to the 3D ground of the overworld (`groundPropLift`).
   */
  get standLift(): number {
    const map = this.map;
    if (!map || !hasGroundModels(this.environment)) return 0;
    const model = floorModelOfTexture(map.theme.floor)?.model;
    if (!model || !this.props.has(model)) return 0;
    const fit = this.tileFit(model);
    if (!fit) return 0;
    const origin = this.tileOrigin(model, fit, 0);
    const face = origin + fit.face * fit.scale[1];
    const top = origin + fit.top * fit.scale[1];
    return face + Math.max(0, top - face) * STAND_SHARE;
  }

  /**
   * How a slab model of the user's is scaled to fill one cell (the files are normalised to about 1.9 units), and the heights of its top and bottom above its
   * origin and of its face, the plane that holds most of its area (model units; the register's `surface`, the top without it). `relief` flattens the slab.
   */
  private tileFit(model: string, relief = 1): { scale: [number, number, number]; top: number; bottom: number; face: number } | null {
    const info = this.staticInfo[model];
    const b = info?.bounds;
    if (!b) return null;
    const overlap = TILE_OVERLAP_BY_MODEL[model] ?? TILE_OVERLAP;
    const sx = (CELL_SIZE * overlap) / (b[3] - b[0]);
    const sz = (CELL_SIZE * overlap) / (b[5] - b[2]);
    return { scale: [sx, ((sx + sz) / 2) * relief, sz], top: b[4], bottom: b[1], face: info?.surface ?? info?.groundTop ?? b[4] };
  }

  /** How far the flat ceiling is raised over the cells under each ceiling model that hangs above the room (`CEILING_RELIEF`): the depth of the flattened slab. */
  private ceilingLifts(models: ReadonlySet<string>): Record<string, number> {
    const out: Record<string, number> = {};
    for (const model of models) {
      const relief = CEILING_RELIEF[model];
      const fit = relief === undefined ? null : this.tileFit(model, relief);
      if (fit) out[model] = (fit.top - fit.bottom) * fit.scale[1] + CEILING_GAP;
    }
    return out;
  }

  /** The 3D ceilings within `ceilingWindow` cells: the flat back of each slab lies a hair under the flat ceiling, its relief hangs into the room. */
  private pushCeiling(force: boolean): void {
    const map = this.map;
    const owner = `${this.owner}:ceiling`;
    if (!map || this.ceilingCells.length === 0 || !this.floorFocus) {
      this.props.removeOwner(owner);
      this.ceilingShown = null;
      this.props.flush();
      return;
    }
    const at = this.floorFocus;
    if (!force && this.ceilingShown && this.ceilingShown.x === at.x && this.ceilingShown.y === at.y) return;
    this.ceilingShown = { ...at };
    const near = ceilingWindow(this.fogDensity, this.ceilingShare());
    const height = wallHeightOf(map);
    const list: PropInstance[] = [];
    for (const i of this.ceilingCells) {
      const x = i % map.width;
      const y = (i - x) / map.width;
      if (Math.abs(x - at.x) > near || Math.abs(y - at.y) > near) continue;
      const model = ceilingModelAt(map, x, y);
      const relief = model ? CEILING_RELIEF[model] : undefined;
      const fit = model ? this.tileFit(model, relief) : null;
      if (!model || !fit) continue;
      // a flattened ceiling hangs above the room, its lowest point at the height of the flat ceiling (which `meshInterior` raised to its back); the others hang from the flat ceiling
      const y0 = (relief === undefined ? height - CEILING_GAP - fit.top * fit.scale[1] : height - fit.bottom * fit.scale[1]) - ceilingDropOf(map);
      list.push({ model, x: cellCenterX(x), y: y0, z: cellCenterZ(y), rotY: 0, scale: fit.scale[0], scaleXYZ: fit.scale, atOrigin: true });
    }
    this.props.setInstances(owner, list);
    this.props.flush();
  }

  /**
   * The instances of one block of the half-timbered town wall (1.3.10, `render/townWall.ts`): all its pieces share the frame's origin, so they get the frame's transform. The frame's width is the
   * cell's (blocks side by side show one log between them) and its height the wall's (a little of it in the floor), the depth grows like the width (the logs stay round); the middle plane lies on the
   * wall face (`x`, `z` is its middle, `nx`, `nz` its normal, into the cell). A single element stands in the middle of the frame's opening, which the log on the right narrows: the door (1.3.14: the leaf in the
   * opening of the door frame, `DOOR_LEAF`, its foot on the upper edge of the lower beam), the window (as wide as `WINDOW_FIT`, `WINDOW_DEPTH` of the depth its proportions
   * give). 1.3.12: the block is as wide as the distance between two logs (`FRAME_PERIOD`) and stands with the middle of its log on the cell's corner.
   */
  private townBlockInstances(pieces: readonly string[], x: number, z: number, nx: number, nz: number, height: number): PropInstance[] {
    const frame = this.staticInfo["tw_frame"]?.bounds;
    if (!frame) return [];
    const sunk = height * TOWN_SINK;
    const sx = CELL_SIZE / FRAME_PERIOD;
    const sy = (height + sunk) / (frame[4] - frame[1]);
    const y = -frame[1] * sy - sunk;
    const rotY = Math.atan2(nx, nz);
    const openCx = OPENING_CENTER_X;
    // 1.3.12: the frame's origin lies `edge` to the right of the face's middle, so that the middle of the log stands on the cell's corner and the middle of the opening on the cell's middle (the loaded
    // models are mirrored in x: the log on the right of the file is on the right of the viewer, against `rotY`'s own x axis). The beam of the next block, along the wall or round a corner, begins in that log.
    const edge = -openCx * sx;
    const bx = x - edge * Math.cos(rotY);
    const bz = z + edge * Math.sin(rotY);
    const out: PropInstance[] = [];
    for (const model of pieces) {
      const b = model === "tw_window" || model === "tw_door" ? this.staticInfo[model]?.bounds : undefined;
      if (!b) {
        // the infill sits `INFILL_BACK` behind the frame's middle plane: seen from the side it disappears behind the log (1.3.11, it stood too far forward)
        const back = model === "tw_frame" ? 0 : INFILL_BACK;
        out.push({ model, x: bx - nx * back, y, z: bz - nz * back, rotY, scale: sx, scaleXYZ: [sx, sy, model === "tw_frame" ? sx : sx * INFILL_DEPTH], atOrigin: true });
        continue;
      }
      const door = model === "tw_door";
      // the door leaf fills the opening of the door frame (`DOOR_LEAF`), the window keeps the proportions of its file
      const kx = door ? DOOR_LEAF.width / (b[3] - b[0]) : WINDOW_FIT / (b[3] - b[0]);
      const ky = door ? DOOR_LEAF.height / (b[4] - b[1]) : kx;
      // (the loaded models are mirrored in x against the frame of the world: the log that stands on the right of the file is on the right of the viewer too, so a shift to the left of the file goes against `rotY`'s own x axis)
      const shift = (openCx - (kx * (b[0] + b[3])) / 2) * sx;
      // the door's foot stands on the upper edge of the lower beam (`DOOR_FOOT`, the beam in front of it is seen in full), the window in the middle of the opening
      const ey = door ? y + (DOOR_FOOT - b[1] * ky) * sy : y - ((b[1] + b[4]) / 2) * ky * sy;
      // the door's front lies on the middle plane of the infill (it stands in the hole of the plaster, behind the posts of the door frame), the window in front of the plaster
      const depth = door ? DOOR_DEPTH * sx : kx * sx * WINDOW_DEPTH;
      const forward = door ? -INFILL_BACK - b[5] * depth : WINDOW_FORWARD;
      out.push({ model, x: bx - shift * Math.cos(rotY) + nx * forward, y: ey, z: bz + shift * Math.sin(rotY) + nz * forward, rotY, scale: sx, scaleXYZ: [kx * sx, ky * sy, depth], atOrigin: true });
    }
    return out;
  }

  /** The flat blocks of the faces in `hidden` (`TownFace` keys) are drawn no more (their two triangles are emptied), all others are drawn. */
  private hideFlatBlocks(hidden: Set<string>): void {
    const mesh = this.mesh;
    if (!mesh || !this.flatBase) return;
    const signature = [...hidden].sort().join(";");
    if (signature === this.flatHidden) return;
    this.flatHidden = signature;
    const indices = Uint32Array.from(this.flatBase);
    for (const f of this.townFaceList) if (hidden.has(`${f.x},${f.y},${f.dir}`)) indices.fill(0, f.flatStart, f.flatStart + f.flatCount);
    mesh.updateIndices(indices);
  }

  /** The wall pieces of "Full 3D" within `PANEL_RADIUS` cells: each stands in the cell with its back on the wall, in front of the flat wall face. */
  private pushPanels(force: boolean): void {
    const map = this.map;
    const owner = `${this.owner}:panels`;
    if (!map || (this.panelList.length === 0 && this.blockList.length === 0) || !this.floorFocus) {
      this.props.removeOwner(owner);
      this.hideFlatBlocks(new Set());
      this.panelShown = null;
      this.props.flush();
      return;
    }
    const at = this.floorFocus;
    if (!force && this.panelShown && this.panelShown.x === at.x && this.panelShown.y === at.y) return;
    this.panelShown = { ...at };
    const near = Math.max(3, Math.round(PANEL_RADIUS * this.radiusShare()));
    const height = wallHeightOf(map);
    const list: PropInstance[] = [];
    // (1.3.10) a block of a town's half-timbered wall: see `townBlockInstances`. The flat block of a face is switched off where its 3D pieces stand (1.3.11): its picture of a window or a crack
    // lay behind the glass and the seams at another place than the 3D one
    const hidden = new Set<string>();
    for (const k of this.blockList) {
      if (Math.abs(k.x - at.x) > near || Math.abs(k.y - at.y) > near) continue;
      hidden.add(`${k.x},${k.y},${k.dir}`);
      const d = FACING_DELTA[k.dir];
      list.push(...this.townBlockInstances(TOWN_PIECES[k.block], cellCenterX(k.x) + d.dx * (CELL_SIZE / 2), cellCenterZ(k.y) - d.dy * (CELL_SIZE / 2), -d.dx, d.dy, height));
    }
    this.hideFlatBlocks(hidden);
    for (const p of this.panelList) {
      if (Math.abs(p.x - at.x) > near || Math.abs(p.y - at.y) > near) continue;
      const info = this.staticInfo[p.model];
      const b = info?.bounds;
      if (!b) continue;
      // the piece is about 0.7 wide, 0.95 high and 0.08 thick: stretched to the cell's width and the wall's height (the pieces keep their proportions), and pressed to `PANEL_DEPTH`
      // whatever its own relief (the banners hang a hand's breadth from the wall; a deeper piece cut through them). An end that closes a corner reaches over the notch (`WallPanel.grow`)
      const thick = PANEL_DEPTH;
      const sx = (CELL_SIZE + thick * p.grow.length) / (b[3] - b[0]);
      const sy = height / (b[4] - b[1]);
      const sz = thick / (b[5] - b[2]);
      // the face looks into the cell: its normal is the opposite of the direction of the wall
      const d = FACING_DELTA[p.dir];
      const nx = -d.dx;
      const nz = d.dy;
      const half = CELL_SIZE / 2;
      // the middle of the wall face (on the edge of the cell), moved into the cell by half the piece's thickness: its back lies on the wall
      let cx = cellCenterX(p.x) - nx * half + nx * thick * 0.5;
      let cz = cellCenterZ(p.y) - nz * half + nz * thick * 0.5;
      // the grown ends move the middle of the piece along the wall by half of what they grow
      for (const side of p.grow) {
        cx += FACING_DELTA[side].dx * thick * 0.5;
        cz -= FACING_DELTA[side].dy * thick * 0.5;
      }
      list.push({ model: p.model, x: cx, y: -b[1] * sy, z: cz, rotY: Math.atan2(nx, nz) + PANEL_YAW, scale: sx, scaleXYZ: [sx, sy, sz], atOrigin: true });
    }
    this.props.setInstances(owner, list);
    this.props.flush();
  }

  private buildMesh(): void {
    const map = this.map!;
    this.mesh?.dispose(false, false);
    this.multi?.dispose(false, false);
    const models = hasGroundModels(this.environment) ? this.enabledModels() : new Set<string>();
    const holes = this.traps.holes();
    this.floorCells = modelFloorCells(map, holes, models);
    this.ceilingCells = modelCeilingCells(map, models);
    // a cave's walls are the old game's rock models when they are loaded; the cells next to the floor are the ones that show
    this.caveModels = caveModelKeys(map).length > 0 && caveModelKeys(map).every((k) => this.props.has(k));
    // the spaceship's walls are round where the models of the corners are loaded
    const roundKeys = roundModelKeys(map);
    this.roundModels = roundKeys.length === 2 && roundKeys.every((k) => this.props.has(k));
    this.roundList = this.roundModels ? roundCorners(map) : [];
    this.props.removeOwner(`${this.owner}:round`);
    this.caveWalls = [];
    if (this.caveModels) {
      for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
          if (map.cells[y * map.width + x] !== CELL.SOLID) continue;
          let touches = false;
          for (let dy = -1; dy <= 1 && !touches; dy++) for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && y + dy >= 0 && x + dx < map.width && y + dy < map.height && map.cells[(y + dy) * map.width + x + dx] === CELL.FLOOR) touches = true;
          if (touches) this.caveWalls.push(y * map.width + x);
        }
      }
    }
    // the doorways of a tower are three boxes with the wall's texture (48th playtest), not the frame model of the old dungeon
    const doorFrames: DoorFrame[] | undefined = map.dungeon?.tower && this.content ? this.content.actions.filter((a) => a.kind === "door").map((a) => ({ x: a.x, y: a.y, axis: a.params.axis === "x" ? "x" : "y" })) : undefined;
    const ceilingLift = this.ceilingLifts(models);
    // the cave's flat ceiling lies `lift` above the wall height when the 3D ceiling hangs under it: the rock reaches up to it
    const lift = map.kind === "cave" ? Math.max(0, ...Object.values(ceilingLift)) : 0;
    this.caveWallStretch = lift > 0 ? (wallHeightOf(map) - ceilingDropOf(map) + lift + CAVE_WALL_OVERLAP - (1.5 - CAVE_WALL_HALF * 1.75)) / (2 * CAVE_WALL_HALF * 1.75) : 1;
    const geo = meshInterior(map, new Set(), { models, holes, townWall: townWallActive(map), modelWalls: this.caveModels, roundWalls: this.roundModels, flatTiles: this.flatTiles ?? undefined, ceilingLift, ...(doorFrames ? { doorFrames } : {}) });
    const mesh = new Mesh(`interior:${map.key}`, this.r.scene);
    const vd = new VertexData();
    vd.positions = geo.positions;
    vd.normals = geo.normals;
    vd.uvs = geo.uvs;
    vd.colors = geo.colors;
    vd.indices = geo.indices;
    vd.applyToMesh(mesh, false);
    // a town of Fantastic Islands switches the flat blocks off beside the party (`hideFlatBlocks`): its indices can be changed
    this.townFaceList = geo.townFaces;
    this.flatBase = geo.townFaces.length > 0 ? Uint32Array.from(geo.indices) : null;
    this.flatHidden = "";
    if (this.flatBase) mesh.setIndices(Uint32Array.from(geo.indices), null, true);
    mesh.hasVertexAlpha = false;
    const multi = new MultiMaterial("interior", this.r.scene);
    const index = new Map<string, number>();
    mesh.subMeshes = [];
    const vertexCount = geo.positions.length / 3;
    for (const g of geo.groups) {
      let i = index.get(g.material);
      if (i === undefined) {
        i = multi.subMaterials.length;
        multi.subMaterials.push(this.material(g.material, map));
        index.set(g.material, i);
      }
      new SubMesh(i, 0, vertexCount, g.start, g.count, mesh);
    }
    mesh.material = multi;
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    this.mesh = mesh;
    this.multi = multi;
    // the wall pieces belong to the faces of this mesh: only "Full 3D" draws them
    this.panelList = hasWallModels(this.environment) ? geo.panels : [];
    this.blockList = hasWallModels(this.environment) ? geo.townFaces : [];
    this.pushFloor(true);
    this.pushCeiling(true);
    this.pushPanels(true);
    // the models of a cave's rock and of the round corners are chosen from the cells: a changed map (a wall that gave way) shows them again at once, not with the next step
    if (this.floorFocus) {
      this.caveShown = null;
      this.roundShown = false;
      this.pushCaveWalls(this.floorFocus.x, this.floorFocus.y);
      this.pushRoundCorners(this.floorFocus.x, this.floorFocus.y);
    }
  }

  /**
   * In "Full 3D" a wall that gave way is the user's broken wall piece (`BROKEN_PIECES`: the wall with a hole and its rubble) instead of the old model, stretched like
   * the other wall pieces to the cell's width and the wall's height and standing across the passage. False when the environment or the map has none.
   */
  /**
   * Where a broken wall's slab stands in its cell (7. 11. 2026): flush with the walls beside it, on the cell's edge, not in the middle of the passage. The edge is the one
   * towards the more open side (a street, not the one-cell pocket behind a brittle wall; a tie takes the lower coordinate). Returns the offset of the slab's middle from the
   * cell's middle for a slab `thick` deep: its outer face lies on the edge.
   */
  private brokenWallShift(map: InteriorMap, cx: number, cy: number, alongX: boolean, thick: number, out = 0, uid = ""): { dx: number; dz: number; sx: number; sz: number } {
    // the two cells the passage joins, the one at the lower coordinate first; `sign` is the way to it in the world (z runs against y)
    const sides = alongX
      ? [{ x: cx - 1, y: cy, sx: -1, sz: 0 }, { x: cx + 1, y: cy, sx: 1, sz: 0 }]
      : [{ x: cx, y: cy - 1, sx: 0, sz: 1 }, { x: cx, y: cy + 1, sx: 0, sz: -1 }];
    const open = (s: { x: number; y: number }) => [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([ox, oy]) => {
      const nx = s.x + ox!;
      const ny = s.y + oy!;
      return !(nx === cx && ny === cy) && nx >= 0 && ny >= 0 && nx < map.width && ny < map.height && map.cells[ny * map.width + nx] === CELL.FLOOR;
    }).length;
    // 53rd playtest, point 11 (Sanctum of Caelimaa 42/35): the side is the one the party comes from, the one it reaches from the way in without going through this wall; the pocket behind it
    // (a 3 x 2 treasure chamber has more open neighbours than the street) took the slab to its own edge, with the slopes of the hole facing the chamber. Where both sides or neither
    // are reached (a wall that joins two parts of a place), the more open side decides as before.
    const reached = this.reachableWithout(map, cx, cy);
    const reachedSides = reached ? sides.filter((s) => reached.has(s.y * map.width + s.x)) : [];
    // 1.3.4: the side the party broke the wall from comes first (`brokenFrom`): the wall "jumped back" by a cell when the guess below named the other side (a tower's floors are not joined
    // by floor cells, so from the way in neither side is reached, and the more open side is a coin toss)
    const from = this.brokenFrom(uid);
    const stood = from ? sides.find((s) => s.x === from.x && s.y === from.y) : undefined;
    const pick = stood ?? (reachedSides.length === 1 ? reachedSides[0]! : open(sides[1]!) > open(sides[0]!) ? sides[1]! : sides[0]!);
    // `out`: how far the slab's outer face stands beyond the edge, towards the open side (the wall pieces of "Full 3D" stand that far in front of the wall)
    const reach = CELL_SIZE / 2 + out - thick / 2;
    return { dx: pick.sx * reach, dz: pick.sz * reach, sx: pick.sx, sz: pick.sz };
  }

  /** The floor cells (`y * width + x`) the party reaches from the way in without stepping on cell (`cx`, `cy`), or null when the map has no spawn. */
  private reachableWithout(map: InteriorMap, cx: number, cy: number): Set<number> | null {
    if (!map.spawn) return null;
    const seen = new Set<number>();
    const skip = cy * map.width + cx;
    const queue = [map.spawn.y * map.width + map.spawn.x];
    seen.add(queue[0]!);
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head]!;
      const x = i % map.width;
      const y = (i - x) / map.width;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
        if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue;
        const j = ny * map.width + nx;
        if (j === skip || seen.has(j) || map.cells[j] !== CELL.FLOOR) continue;
        seen.add(j);
        queue.push(j);
      }
    }
    return seen;
  }

  /**
   * The cell the party stood on when it broke the wall `uid`, from the marker `<uid>@<x>,<y>` that `Game` keeps in the set of broken walls next to the uid itself (it is saved with it), or
   * undefined for a wall without one (a save from before 1.3.4, a campaign wall).
   */
  private brokenFrom(uid: string): { x: number; y: number } | undefined {
    if (!uid) return undefined;
    for (const entry of this.brokenWalls) {
      if (!entry.startsWith(`${uid}@`)) continue;
      const [x, y] = entry.slice(uid.length + 1).split(",").map(Number);
      if (Number.isInteger(x) && Number.isInteger(y)) return { x: x!, y: y! };
    }
    return undefined;
  }

  private pushBrokenPiece(instances: PropInstance[], map: InteriorMap, alongX: boolean, x: number, z: number, cx: number, cy: number, uid: string): boolean {
    if (townWallActive(map)) {
      // a block like the others (`townBlockInstances`), standing on the edge of the cell towards the side the party is on, its front (the rim of the hole) to that side
      if (!TOWN_BROKEN.every((k) => this.props.has(k))) return false;
      const edge = this.brokenWallShift(map, cx, cy, alongX, 0, 0, uid);
      instances.push(...this.townBlockInstances(TOWN_BROKEN, x + edge.dx, z + edge.dz, edge.sx, edge.sz, wallHeightOf(map)));
      return true;
    }
    const fort = map.theme.wall === FORT_WALL;
    const piece = fort ? FORT_BROKEN : hasWallModels(this.environment) ? BROKEN_PIECES[wallModelOfTexture(map.theme.wall) ?? ""] : undefined;
    const b = piece ? this.staticInfo[piece]?.bounds : undefined;
    if (!piece || !b || !this.props.has(piece)) return false;
    const thick = fort ? b[5] - b[2] : PANEL_DEPTH * 2;
    const sx = CELL_SIZE / (b[3] - b[0]);
    const sy = wallHeightOf(map) / (b[4] - b[1]);
    const sz = thick / (b[5] - b[2]);
    // the fortress piece stands with the face of its wall on the edge (`FORT_BROKEN_HALF_WALL`), the others with their outer face
    const shift = this.brokenWallShift(map, cx, cy, alongX, thick, fort ? thick / 2 - FORT_BROKEN_HALF_WALL * sz : 0, uid);
    // the broken side faces the side the slab stands on (the party's): turned by the side, not by the axis alone, which put the hole's slopes towards the pocket when the street lay on the other side
    // (the fortress piece by half a circle more, bug_fix_85)
    instances.push({ model: piece, x: x + shift.dx, y: -b[1] * sy, z: z + shift.dz, rotY: Math.atan2(shift.sx, shift.sz) + (fort ? Math.PI : 0), scale: sx, scaleXYZ: [sx, sy, sz], atOrigin: true });
    return true;
  }

  /** Shows the layout of a changed map (campaign maps change when walls break, doors open or blocks move). */
  refresh(map: InteriorMap): void {
    this.map = map;
    this.buildMesh();
  }

  /** Rebuilds wall geometry after a wall was broken (the map cell must already be floor). `from` is the cell the party broke it from: the slab stands on that side, where the whole wall's face was. */
  wallBroken(uid: string, from?: { x: number; y: number }): void {
    this.brokenWalls.add(uid);
    if (from) this.brokenWalls.add(`${uid}@${from.x},${from.y}`);
    this.buildMesh();
    this.buildObjects();
  }

  /** Cells (`y * width + x`) that look like wall although they are floor: closed doors and walls that can be broken. */
  private wallLike = new Set<number>();
  /** Cells (`y * width + x`) that an object stands on (a chest, a statue, a person): another object does not turn its front to them. */
  private objectCells = new Set<number>();

  /**
   * The chests of a version whose chest has a lid of its own (Fantastic Islands, 1.3.15): the body as it stands, by the uid of its action, how far each lid is open (0 shut, 1 open; a chest used earlier is open at
   * once) and the lids that are swinging up right now (seconds gone).
   */
  private lidBodies: { uid: string; body: PropInstance }[] = [];
  private lidOpen = new Map<string, number>();
  private lidSwing = new Map<string, number>();

  /** The props of keys and key cards (before their turn) and how far they have turned. */
  private spinners: PropInstance[] = [];
  private spin = 0;
  /** Magic flames standing as objects (decoration, shrines): they float on the spot like static monsters. */
  private flames: PropInstance[] = [];
  private clock = 0;
  /** Quest 2's heads (42nd playtest, point 5): the facing each was last drawn with, the turns to start at the next redraw (seconds) and the turns under way. */
  private headFacings = new Map<string, number>();
  private turnPending = new Map<string, number>();
  private turning = new Map<string, { t: number; seconds: number; delta: number }>();
  private turners: { uid: string; prop: PropInstance }[] = [];

  /** The next redraw turns the head `uid` a quarter circle over `seconds` instead of setting it to its new facing at once. */
  startHeadTurn(uid: string, seconds: number): void {
    this.turnPending.set(uid, Math.max(0.2, seconds));
  }

  /** The ovens of the place as drawn (action uid -> middle of the model and its turn), filled by `buildObjects`. */
  private readonly ovens = new Map<string, { x: number; z: number; rotY: number }>();

  /** Where the oven of the action stands and which way it looks, for its fire and smoke (`crystalLamps`); undefined while it is not drawn. */
  ovenSpot(uid: string): { x: number; z: number; rotY: number } | undefined {
    return this.ovens.get(uid);
  }

  private buildObjects(): void {
    const map = this.map!;
    let instances: PropInstance[] = [];
    this.lidBodies = [];
    this.spinners = [];
    this.turners = [];
    this.ovens.clear();
    this.wallLike = new Set(this.content!.actions.filter((a) => a.kind === "door" || (a.kind === "breakable_wall" && !this.brokenWalls.has(a.uid))).map((a) => a.y * map.width + a.x));
    this.objectCells = new Set(this.content!.actions.filter((a) => a.kind !== "service" && a.kind !== "trap" && a.kind !== "transfer" && a.kind !== "ambush" && !this.wallLike.has(a.y * map.width + a.x)).map((a) => a.y * map.width + a.x));
    for (const a of this.content!.actions) {
      const x = cellCenterX(a.x);
      const z = cellCenterZ(a.y);
      const h = hash2(0x51, a.x, a.y) >>> 0;
      // a key or key card that has been taken is gone from its chest
      if (a.kind === "treasure" && typeof a.params.quest === "string" && Number(a.params.chest) !== CRATE_ITEM && this.opened.has(a.uid)) continue;
      // so is an emptied heap of treasure
      if (heapGone(a, this.opened)) continue;
      // a themed place shows the old items of its style (a barrel, a bone pile, a banner) instead of a chest or well picked by chance
      const themed = themedProp(a, x, z, (this.faceOpen(map, a, h >>> 8) * 180) / Math.PI, this.staticInfo, this.opened, this.content ?? undefined, ceilingHeightOf(map));
      // the oven's fire and chimney lie at spots of its model: the lamp of the place asks where it stands and which way it looks (`ovenSpot`)
      if (themed && shownItem(a) === OVEN_ITEM) this.ovens.set(a.uid, { x: themed.x, z: themed.z, rotY: themed.rotY });
      // a head of the ring that is not there leaves its cell empty
      if (!themed && a.kind === "head") continue;
      if (themed && a.kind === "head" && a.params.mode === "rotate") {
        const facing = headFacing(a, this.opened);
        const before = this.headFacings.get(a.uid);
        this.headFacings.set(a.uid, facing);
        const pending = this.turnPending.get(a.uid);
        this.turnPending.delete(a.uid);
        // always clockwise, a quarter at a time (`turnHead`): the way to the new facing is (new - old) mod 4 quarters
        if (pending !== undefined && before !== undefined && before !== facing) this.turning.set(a.uid, { t: 0, seconds: pending, delta: (((facing - before + 4) % 4) * Math.PI) / 2 });
        if (this.turning.has(a.uid)) {
          this.turners.push({ uid: a.uid, prop: themed });
          continue;
        }
      }
      // the wooden support beam stands on the edge between two cells, where the beams of the ceiling run (48th playtest, point 6)
      if (themed && shownItem(a) === SUPPORT_BEAM) this.setOnCellEdge(themed, a);
      if (themed) {
        // a banner or a carving hangs a hand's breadth from the flat wall: with the 3D wall pieces on it stands out of the wall by their depth too, or their stones cut through the cloth
        if (shownItem(a) === WALL_CRYSTAL_ITEM || shownItem(a) === TORCHLIGHT_ITEM) {
          // the wall holder of quest_8 stands out of whatever the wall is made of: the rock of a cave, the 3D pieces of a dungeon wall, or nothing at all on a flat wall (the crystal in its mouth moves along, `setCrystals`)
          const out = this.holderOut();
          themed.x += Math.sin(themed.rotY) * out;
          themed.z += Math.cos(themed.rotY) * out;
        } else if ((this.panelList.length > 0 || this.blockList.length > 0) && WALL_HUNG.has(shownItem(a) ?? -1)) {
          themed.x += Math.sin(themed.rotY) * PANEL_DEPTH;
          themed.z += Math.cos(themed.rotY) * PANEL_DEPTH;
        } else if (DECO_ITEMS.has(shownItem(a) ?? -1)) {
          // bug_fix_59, point 1: a flat wall (the tower's in every environment, every wall in "Flat" and "3D Floor/Ceiling") has no stones to hide the sunk plate in: the relief hangs with its plate flush
          const out = decoSink(shownItem(a)!, this.staticInfo);
          themed.x += Math.sin(themed.rotY) * out;
          themed.z += Math.cos(themed.rotY) * out;
        }
        if (a.kind === "treasure" && typeof a.params.chest === "number" && SPINNING_ITEMS.has(a.params.chest)) this.spinners.push(themed);
        else this.addObject(instances, themed, a.uid);
        continue;
      }
      switch (a.kind) {
        case "treasure":
          this.addObject(instances, { model: CHESTS[h % CHESTS.length]!, x, y: 0, z, rotY: this.faceOpen(map, a, h >>> 8), scale: 0.85 }, a.uid);
          break;
        case "shrine": {
          const model = SHRINES[h % SHRINES.length]!;
          instances.push({ model, x, y: 0, z, rotY: this.faceOpen(map, a, h >>> 8), scale: model === "obj_altar" ? ALTAR_SCALE : 1.5 });
          break;
        }
        case "service": {
          const lot = map.lots.find((l) => l.door.x === a.x && l.door.y === a.y);
          instances.push(this.shopSign(map, `obj_sign_${String(a.params.service)}`, a, lot?.door.facing ?? "S", lot?.inline === true));
          break;
        }
        case "fountain":
          instances.push({ model: "obj_fountain", x, y: 0, z, rotY: 0, scale: 1.3 });
          break;
        case "lore": {
          const object = typeof a.params.object === "string" ? TOWN_OBJECTS[a.params.object] : undefined;
          // statues look at the fountain in the middle of the square
          if (object) instances.push({ model: object.model, x, y: 0, z, rotY: this.faceSquare(map, a), scale: object.scale });
          break;
        }
        case "breakable_wall": {
          if (this.brokenWalls.has(a.uid) && this.pushBrokenPiece(instances, map, a.params.axis === "x", x, z, a.x, a.y, a.uid)) break;
          const look = brokenWallLook(map);
          if (!look || !this.brokenWalls.has(a.uid) || !this.props.has(look.model)) break;
          // In "Full 3D" the walls beside it wear wall pieces that stand `PANEL_DEPTH` in front of the wall: the slab is as deep as two of them and centred on the edge, so its
          // face is flush with them (from the side it showed a step, and the slab's blue edge, 7. 11. 2026, 47th playtest). Otherwise it is pressed flat across the edge.
          const panelled = hasWallModels(this.environment) && wallModelOfTexture(map.theme.wall) !== undefined;
          const slab = panelled ? PANEL_DEPTH * 2 : BROKEN_SLAB_DEPTH;
          const shift = this.brokenWallShift(map, a.x, a.y, a.params.axis === "x", panelled ? slab : 0, panelled ? PANEL_DEPTH : 0, a.uid);
          // The slopes of its hole face the open side (the street), not the pocket: the glTF model's relief lies on its local -x, which has to point to the open side
          // (the first fix turned it by the axis alone, so it faced the pocket whenever the street lay on the other side; 47th playtest, point 9)
          const yaw = Math.atan2(shift.sz, -shift.sx) + (look.glb ? 0 : Math.PI);
          // the old block models hang off their origin (the city's slab lies 1.4 units beside it): they are put by their middle and then on the cell's edge
          // (`brokenWallShift`), flush with the walls beside. By the origin the broken wall stood a cell away from the one that gave way (7. 11. 2026). The register's bounds are
          // glTF's, and Babylon mirrors a glTF in x (`CellStyle.model.yaw`), so the middle of the model lies at (-middle x, middle z) here; `PropInstance.center` would take
          // the register's side and move it twice as far the wrong way
          // The slab (0.3 deep) is pressed flat to `BROKEN_SLAB_DEPTH` and stands across the edge itself: a deeper one was flush with the wall on one side only, and from the other its
          // edge and the end of the passage walls showed a step (the blue side of the slab, 7. 11. 2026)
          const b = this.staticInfo[look.model]?.bounds;
          const depth = b ? slab / (b[3] - b[0]) : look.scale[0];
          const mx = b ? (-(b[0] + b[3]) / 2) * depth : 0;
          const mz = b ? ((b[2] + b[5]) / 2) * look.scale[2] : 0;
          const mid = { x: mx * Math.cos(yaw) + mz * Math.sin(yaw), z: -mx * Math.sin(yaw) + mz * Math.cos(yaw) };
          instances.push({ model: look.model, x: x + shift.dx - mid.x, y: 0, z: z + shift.dz - mid.z, rotY: yaw, scale: look.scale[0], scaleXYZ: [depth, look.scale[1], look.scale[2]] });
          break;
        }
        default:
          break;
      }
    }
    const pillar = PILLAR_MODELS[map.kind];
    if (pillar && this.props.has(pillar)) {
      // the model is 2 high and 2.5 wide, its columns centred on the corners of the cell: 1.5 makes them one cell apart, and the height
      // reaches the ceiling (the old game used 2.05 for the 4.2 of its fortress walls)
      const height = wallHeightOf(map) / 2;
      // one column: the model is 2 high, so scale 1.5 reaches the town's wall height of 3 and makes it 0.9 wide; the columns sit where the four-pillar
      // model had them, on the corners of the cell
      if (SINGLE_PILLARS.has(pillar)) {
        const reach = CELL_SIZE / 2;
        for (const p of map.pillars ?? []) {
          for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
            instances.push({ model: pillar, x: cellCenterX(p.x) + sx * reach, y: 0, z: cellCenterZ(p.y) + sz * reach, rotY: 0, scale: height, scaleXYZ: [height, height, height] });
          }
        }
      } else for (const p of map.pillars ?? []) instances.push({ model: pillar, x: cellCenterX(p.x), y: 0, z: cellCenterZ(p.y), rotY: 0, scale: 1.5, scaleXYZ: [1.5, height, 1.5] });
    }
    // the models of the debug showcase that no old item stands for, turned to look south at the party
    for (const e of map.showcase?.extras ?? []) instances.push({ model: e.model, x: cellCenterX(e.x), y: e.lift ?? 0, z: cellCenterZ(e.y), rotY: Math.PI, scale: e.scale, ...(e.height ? { scaleXYZ: [e.scale, e.scale * e.height, e.scale] as [number, number, number] } : {}) });
    const flameModel = itemModelKey(MAGIC_FLAMES_ITEM);
    this.flames = flameModel ? instances.filter((p) => p.model === flameModel) : [];
    if (this.flames.length > 0) instances = instances.filter((p) => p.model !== flameModel);
    this.props.setInstances(this.owner, instances);
    this.pushSpinners();
    this.pushFlames();
    this.pushTurners();
    this.pushLids();
    this.props.flush();
  }

  /** An object goes among the instances; a chest of a version with lids (`LID_OF`) is noted, so that its lid is drawn apart (`pushLids`). */
  private addObject(instances: PropInstance[], prop: PropInstance, uid: string): void {
    instances.push(prop);
    if (chestLidProp(prop, this.staticInfo, 0) && this.props.has(LID_OF[prop.model]!)) this.lidBodies.push({ uid, body: prop });
  }

  /** The lids of the chests, shut, swinging or open: they have an owner of their own, redrawn while one swings. */
  private pushLids(): void {
    const lids: PropInstance[] = [];
    for (const { uid, body } of this.lidBodies) {
      const swing = this.lidSwing.get(uid);
      const lid = chestLidProp(body, this.staticInfo, swing !== undefined ? lidEase(swing / LID_SECONDS) : (this.lidOpen.get(uid) ?? 0));
      if (lid) lids.push(lid);
    }
    this.props.setInstances(`${this.owner}:lid`, lids);
  }

  /** A chest was opened: its lid swings up (a chest that is not drawn with a lid of its own just counts as open). */
  openChest(uid: string): void {
    if ((this.lidOpen.get(uid) ?? 0) >= 1 || this.lidSwing.has(uid)) return;
    if (this.lidBodies.some((l) => l.uid === uid)) this.lidSwing.set(uid, 0);
    else this.lidOpen.set(uid, 1);
  }

  /** The heads that are turning: they have an owner of their own, redrawn every frame with the angle still to go. */
  private pushTurners(): void {
    this.props.setInstances(`${this.owner}:turn`, this.turners.map(({ uid, prop }) => {
      const turn = this.turning.get(uid)!;
      const k = Math.min(1, turn.t / turn.seconds);
      return { ...prop, rotY: prop.rotY - turn.delta * (1 - k * k * (3 - 2 * k)) };
    }));
  }

  /** Keys and key cards turn slowly about their own axis; they have an owner of their own, redrawn every frame. */
  private pushSpinners(): void {
    this.props.setInstances(`${this.owner}:spin`, this.spinners.map((p) => ({ ...p, center: true, rotY: p.rotY + this.spin })));
  }

  private pushFlames(): void {
    this.props.setInstances(`${this.owner}:float`, this.flames.map((p) => ({ ...p, y: p.y + floatY(this.clock, p.x * 7 + p.z * 13) })));
  }

  /** Draws the objects again, after one of them changed (a key was taken out of its chest). */
  refreshObjects(): void {
    if (this.map && this.content) this.buildObjects();
  }

  /**
   * A hanging shop sign, placed like the signs of the old Fountain Head: the model's origin is the middle of the street
   * cell next to the house wall, and the model reaches from there to the wall (its bracket is on the wall, the board
   * hangs 0.7 to 1.5 units out in the street). The sign goes on the wall beside the door niche, not in front of the door.
   */
  private shopSign(map: InteriorMap, model: string, door: ActionInstance, facing: Facing, inline = false): PropInstance {
    const out = FACING_DELTA[facing]; // grid delta of the outward direction
    const ox = out.dx;
    const oz = -out.dy; // world z grows north, grid y grows south
    // the side of the niche that has a house wall next to it (a niche at the corner of a house has the street on one side)
    let side = 1;
    const wallAt = (s: number) => map.cells[(door.y + s * -ox) * map.width + (door.x + s * -oz)] === CELL.BUILDING;
    if (!wallAt(1) && wallAt(-1)) side = -1;
    // a shop of the old ground plans is a cell of the street itself: the sign hangs over it
    let px = cellCenterX(door.x) + (inline ? 0 : (ox + side * -oz) * CELL_SIZE);
    let pz = cellCenterZ(door.y) + (inline ? 0 : (oz + side * ox) * CELL_SIZE);
    // lowest point of the board: 2.0 model units above the origin, which the original placed 0.9 above the floor;
    // the loaded model extends along -x from its origin, so +x of the model points away from the wall
    let rotY = Math.atan2(-oz, ox);
    if (inline) {
      // the bracket sits on a wall at the side of the street, so the board stands across the way and is read from the street; hung from the
      // wall that carries the door it would be seen edge-on by everyone who walks up to the shop (the sixteenth-playtest follow-up)
      const solidAt = (x: number, y: number) => map.cells[y * map.width + x] !== CELL.FLOOR;
      const beside = (s: number) => ({ x: door.x + s * -out.dy, y: door.y + s * out.dx });
      const walls = [1, -1].filter((s) => solidAt(beside(s).x, beside(s).y));
      if (walls.length > 0) {
        const wallSide = walls[(hash2(0x73, door.x, door.y) >>> 4) % walls.length]!;
        // 1.3.11 (Fantastic Islands' town wall): the windows beside a door take the middle of the side wall, so the sign hangs from its front end, at the street (`SIGN_FORWARD`)
        if (townWallActive(map)) {
          px += ox * SIGN_FORWARD;
          pz += oz * SIGN_FORWARD;
        }
        // grid delta of the side wall; the model's +x points away from it
        rotY = Math.atan2(-(wallSide * out.dx), -(wallSide * -out.dy));
      } else {
        // the street runs along the wall of the door: the bracket goes on that wall one cell along the street, beside the door, never on it
        // (the generator leaves the wall standing on both sides of its door, so the cell beside is a wall)
        const along = [1, -1].filter((s) => {
          const c = beside(s);
          return !solidAt(c.x, c.y) && solidAt(c.x - out.dx, c.y - out.dy);
        });
        if (along.length > 0) {
          const c = beside(along[(hash2(0x73, door.x, door.y) >>> 4) % along.length]!);
          px = cellCenterX(c.x);
          pz = cellCenterZ(c.y);
        }
      }
    }
    if (townWallActive(map)) {
      // (the model's hook points to its local -x, which the yaw turns to the way of the wall: the street lies the other way)
      px += Math.cos(rotY) * SIGN_OUT;
      pz -= Math.sin(rotY) * SIGN_OUT;
    }
    return { model, x: px, y: 0.9 + 2 * SIGN_SCALE - (townWallActive(map) ? SIGN_DOWN : 0), z: pz, rotY, scale: SIGN_SCALE };
  }

  /**
   * Yaw that puts an object's back to a wall and its front to the open room (the old maps turn their chests the same way). The
   * models face north at yaw 0 and the yaw is the compass bearing, as for the campaign's items. Where two sides qualify (a corner)
   * or none does (a pillar in the open), `pick` decides, so the choice stays stable.
   */
  /**
   * Moves a flat prop (the support beam: a truss 3 wide and 0.4 thick) from the middle of its cell to the edge of the cell on its `side` (E or S, the action says so, and its bearing
   * turns the plane across that side), so that it stands between two cells in line with the beams of the ceiling (whose frame runs along the cell edges; 48th playtest, point 6).
   */
  private setOnCellEdge(p: PropInstance, a: ActionInstance): void {
    if (a.params.side !== "E" && a.params.side !== "S") return;
    p.x += Math.round(Math.sin(p.rotY)) * (CELL_SIZE / 2);
    p.z += Math.round(Math.cos(p.rotY)) * (CELL_SIZE / 2);
  }

  private faceOpen(map: InteriorMap, a: ActionInstance, pick: number): number {
    return faceOpenYaw(map, { wallLike: this.wallLike, objectCells: this.objectCells }, a, pick, WALL_HUNG.has(shownItem(a) ?? -1));
  }

  /** Yaw that turns an object on a square toward the middle of that square. */
  private faceSquare(map: InteriorMap, a: ActionInstance): number {
    const p = map.plaza;
    if (!p) return 0;
    const dx = p.x + (p.w - 1) / 2 - a.x;
    const dz = -(p.y + (p.h - 1) / 2 - a.y);
    return Math.atan2(dx, dz);
  }

  /** Opens or closes a door: a wooden door swaps its model at once, a gate slides out of its frame (`update`). */
  setDoor(uid: string, open: boolean): void {
    this.doors.set(uid, open);
  }

  isDoorClosed(uid: string): boolean {
    return this.doors.isClosed(uid);
  }

  /** Can the party step into the cell of this door? A sliding door that is still opening cannot be walked through yet (`InteriorDoors.isPassable`). */
  isDoorPassable(uid: string): boolean {
    return this.doors.isPassable(uid);
  }

  /** Seconds a sliding door needs to open or close (the length of its sound). */
  set slideSeconds(seconds: number) {
    this.doors.slideSeconds = seconds;
  }

  /** Seconds a wooden door needs to swing open (the length of its sound). */
  set swingSeconds(seconds: number) {
    this.doors.swingSeconds = seconds;
  }

  /** A pit went off: the floor under it is cut out and the pit model takes its place. It stays open. */
  openPit(uid: string): void {
    if (this.traps.openPit(uid)) this.buildMesh();
  }

  /** A guillotine or spear trap went off (the old game's animations). */
  playTrap(uid: string): void {
    this.traps.play(uid);
  }

  trapJustSprung(uid: string): boolean {
    return this.traps.justSprung(uid);
  }

  update(dt: number): void {
    this.doors.update(dt);
    this.traps.update(dt);
    if (this.lidSwing.size > 0) {
      for (const [uid, t] of this.lidSwing) {
        if (t + dt >= LID_SECONDS) {
          this.lidSwing.delete(uid);
          this.lidOpen.set(uid, 1);
        } else this.lidSwing.set(uid, t + dt);
      }
      this.pushLids();
      this.props.flush();
    }
    if (this.turners.length > 0) {
      let finished = false;
      for (const { uid } of this.turners) {
        const turn = this.turning.get(uid)!;
        turn.t += dt;
        if (turn.t >= turn.seconds) {
          this.turning.delete(uid);
          finished = true;
        }
      }
      // the finished head goes back among the ordinary objects
      if (finished) this.buildObjects();
      else {
        this.pushTurners();
        this.props.flush();
      }
    }
    if (this.spinners.length === 0 && this.flames.length === 0) return;
    if (this.spinners.length > 0) {
      this.spin = (this.spin + dt * SPIN_SPEED) % (2 * Math.PI);
      this.pushSpinners();
    }
    if (this.flames.length > 0) {
      this.clock += dt;
      this.pushFlames();
    }
    this.props.flush();
  }

  /** Wall cells that are sinking into the floor right now (`sinkWall`): the way to stop each of them. */
  private sinking = new Set<() => void>();

  /**
   * A wall cell that gives way (the seal of an end room): the map beneath is open already, the wall itself goes down into the floor over `seconds`, as long as
   * the sound of the stone (35th playtest: the wall used to stand there until the next step). A cave's rock is a model, every other wall a piece of the wall mesh,
   * so the piece that sinks is a box with the wall's texture or the rock model itself.
   */
  sinkWall(x: number, y: number, seconds: number): void {
    const map = this.map;
    if (!map || seconds <= 0) return;
    const h = wallHeightOf(map);
    const cx = cellCenterX(x);
    const cz = cellCenterZ(y);
    const scene = this.r.scene;
    const owner = `${this.owner}:sink`;
    let box: Mesh | null = null;
    if (!this.caveModels) {
      // the four faces with the texture of the wall once over the whole height, as `meshInterior` draws them (a stock box laid the picture on its side), and a cap for when the top sinks below the eyes
      const x0 = cellX(x);
      const x1 = x0 + CELL_SIZE;
      const z1 = cellZ(y);
      const z0 = z1 - CELL_SIZE;
      const positions: number[] = [];
      const normals: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      const face = (n: [number, number, number], bl: [number, number], br: [number, number]): void => {
        const base = positions.length / 3;
        positions.push(bl[0], 0, bl[1], bl[0], h, bl[1], br[0], h, br[1], br[0], 0, br[1]);
        for (let k = 0; k < 4; k++) normals.push(...n);
        uvs.push(0, 0, 0, 1, 1, 1, 1, 0);
        indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
      };
      face([0, 0, -1], [x0, z0], [x1, z0]);
      face([0, 0, 1], [x1, z1], [x0, z1]);
      face([1, 0, 0], [x1, z0], [x1, z1]);
      face([-1, 0, 0], [x0, z1], [x0, z0]);
      const cap = positions.length / 3;
      positions.push(x0, h, z1, x1, h, z1, x1, h, z0, x0, h, z0);
      for (let k = 0; k < 4; k++) normals.push(0, 1, 0);
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      indices.push(cap, cap + 2, cap + 1, cap, cap + 3, cap + 2);
      box = new Mesh(`sinking-wall:${x},${y}`, scene);
      const data = new VertexData();
      data.positions = positions;
      data.normals = normals;
      data.uvs = uvs;
      data.indices = indices;
      data.applyToMesh(box, false);
      box.material = this.material("wall", map);
      box.isPickable = false;
    }
    const rotY = (((hash2(0x3a, x, y) >>> 8) % 4) * Math.PI) / 2;
    const started = performance.now();
    const stop = (): void => {
      scene.onBeforeRenderObservable.remove(observer);
      box?.dispose(false, false);
      if (!box) {
        this.props.removeOwner(owner);
        this.props.flush();
      }
      this.sinking.delete(stop);
    };
    const observer = scene.onBeforeRenderObservable.add(() => {
      const t = Math.min(1, (performance.now() - started) / (seconds * 1000));
      // the stone starts slowly, as if it had to break loose
      const drop = h * (t * t * (3 - 2 * t));
      if (box) box.position.y = -drop;
      else {
        this.props.setInstances(owner, [this.caveWallPiece(cx, drop, cz, rotY)]);
        this.props.flush();
      }
      if (t >= 1) stop();
    });
    this.sinking.add(stop);
  }

  /**
   * quest_8, the crystal paths (quest document 1.10): what the light of the place looks like now. The crystal in the mouth of each wall holder and the crystals the party has set down
   * (a holder with a crystal in it) are tinted by the colour of their light (`PropRenderer.tinted`), and the lines of light shine at the height of the crystals' middles. `null`
   * takes it all away. Called whenever the light is worked out again, so the owner is replaced as a whole.
   */
  setCrystals(scene: CrystalScene | null): void {
    if (!this.owner) return;
    const owner = `${this.owner}:crystals`;
    const instances: PropInstance[] = [];
    const bounds = this.staticInfo["obj_crystal"]?.bounds;
    const half = bounds ? (bounds[4] - bounds[1]) / 2 : 0.95;
    const out = this.holderOut();
    const halos: Halo[] = [];
    for (const w of scene?.walls ?? []) {
      const key = this.props.tinted("obj_crystal", w.color, w.glow);
      // the crystal lies in the round mouth of the holder with its tip out of the wall (`WALL_CRYSTAL_ALONG` in front of the holder's middle, which stands `1.5 - CRYSTAL_BURY - back - out` from the cell's middle)
      const rotY = (BEARING_OF[w.dir] * Math.PI) / 180;
      const holder = wallHolderDistance(this.staticInfo, out);
      const along = WALL_CRYSTAL_ALONG - holder;
      instances.push({ model: key, x: cellCenterX(w.x) + Math.sin(rotY) * along, y: CRYSTAL_MID - half * WALL_CRYSTAL_SCALE, z: cellCenterZ(w.y) + Math.cos(rotY) * along, rotY, rotX: Math.PI / 2, scale: WALL_CRYSTAL_SCALE });
      // the soft glow hangs at the tip: seen from across the room it is all there is of a crystal of this size
      const tip = WALL_CRYSTAL_TIP - holder + HALO_OUT;
      halos.push({ x: cellCenterX(w.x) + Math.sin(rotY) * tip, y: CRYSTAL_MID, z: cellCenterZ(w.y) + Math.cos(rotY) * tip, color: w.color, size: w.glow >= GLOW_LIT ? HALO_SIZE : HALO_SIZE_WAITING });
    }
    for (const s of scene?.stands ?? []) {
      instances.push({ model: "obj_crystal_holder", x: cellCenterX(s.x), y: 0, z: cellCenterZ(s.y), rotY: 0, scale: FLOOR_HOLDER_SCALE });
      instances.push({ model: this.props.tinted("obj_crystal", s.color, s.glow), x: cellCenterX(s.x), y: STAND_LIFT, z: cellCenterZ(s.y), rotY: 0, scale: CRYSTAL_SCALE });
      if (s.glow >= GLOW_LIT) halos.push({ x: cellCenterX(s.x), y: CRYSTAL_MID, z: cellCenterZ(s.y), color: s.color, size: HALO_SIZE });
    }
    this.props.setInstances(owner, instances);
    this.props.flush();
    this.glow.show(this.linesToTips(scene, out), CRYSTAL_MID, true, halos);
  }

  /**
   * How far a wall holder of quest_8 stands out of the wall in front of the cell's edge: the rock of a cave is a bulge, the 3D pieces of a dungeon wall stand `PANEL_DEPTH` in front of it, a flat wall (the
   * tower's, and every wall in the lower environments) is the edge itself.
   */
  private holderOut(): number {
    if (this.map?.kind === "cave") return CAVE_HOLDER_OUT;
    return this.panelList.length > 0 || this.blockList.length > 0 ? PANEL_DEPTH : 0;
  }

  /**
   * The lines of light start at the tip of a wall crystal and end at it (a source or a target), not at the middle of the cell in front of the wall: the tip lies about half a cell in front of the wall, so a line
   * from the cell's middle left a gap between the crystal and its light. Cells may be fractional here: the ribbon is laid between points.
   */
  private linesToTips(scene: CrystalScene | null, out: number): LightLine[] {
    if (!scene) return [];
    const tip = (WALL_CRYSTAL_TIP - wallHolderDistance(this.staticInfo, out)) / CELL_SIZE;
    return scene.lines.map((line) => {
      const points = line.points.map((p) => ({ ...p }));
      const first = points[0]!;
      const second = points[1];
      const last = points[points.length - 1]!;
      const before = points[points.length - 2];
      for (const w of scene.walls) {
        const d = FACING_DELTA[w.dir];
        // a source: the line leaves the wall's cell the way out of the wall; a target: it arrives there coming from the room
        if (second && w.x === first.x && w.y === first.y && Math.sign(second.x - first.x) === d.dx && Math.sign(second.y - first.y) === d.dy) {
          first.x += d.dx * tip;
          first.y += d.dy * tip;
        }
        if (before && w.x === last.x && w.y === last.y && Math.sign(before.x - last.x) === d.dx && Math.sign(before.y - last.y) === d.dy) {
          last.x += d.dx * tip;
          last.y += d.dy * tip;
        }
      }
      return { ...line, points };
    });
  }

  dispose(): void {
    for (const stop of [...this.sinking]) stop();
    this.props.setReference(null);
    this.props.setWallTint(null);
    this.props.setRise(null);
    this.rise = 0;
    if (this.owner) {
      this.props.removeOwner(this.owner);
      this.props.removeOwner(`${this.owner}:floor`);
      this.props.removeOwner(`${this.owner}:ceiling`);
      this.props.removeOwner(`${this.owner}:panels`);
      this.props.removeOwner(`${this.owner}:walls`);
      this.props.removeOwner(`${this.owner}:round`);
      this.props.removeOwner(`${this.owner}:spin`);
      this.props.removeOwner(`${this.owner}:float`);
      this.props.removeOwner(`${this.owner}:turn`);
      this.props.removeOwner(`${this.owner}:lid`);
      this.props.removeOwner(`${this.owner}:gate`);
      this.props.removeOwner(`${this.owner}:stairdoor`);
      this.props.removeOwner(`${this.owner}:crystals`);
    }
    this.headFacings.clear();
    this.turnPending.clear();
    this.turning.clear();
    this.turners = [];
    this.spinners = [];
    this.flames = [];
    this.caveWalls = [];
    this.caveShown = null;
    this.caveModels = false;
    this.roundList = [];
    this.roundShown = false;
    this.roundModels = false;
    this.floorCells = [];
    this.floorShown = null;
    this.ceilingCells = [];
    this.ceilingShown = null;
    this.panelList = [];
    this.blockList = [];
    this.panelShown = null;
    this.props.flush();
    this.mesh?.dispose(false, false);
    this.multi?.dispose(false, false);
    this.doors.dispose();
    this.traps.dispose();
    this.glow.dispose();
    this.mesh = null;
    this.multi = null;
    this.owner = "";
  }
}
