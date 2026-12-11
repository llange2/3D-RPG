import { flipWinding } from "./winding";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import type { Skeleton } from "@babylonjs/core/Bones/skeleton";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import "@babylonjs/core/Rendering/outlineRenderer"; // registers `renderOverlay`, the tint of a monster in another dimension
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Scene } from "@babylonjs/core/scene";
import "@babylonjs/loaders/glTF";
import { ATTACK_NAMES, BOW_MODEL, BOW_MONSTERS, SCYTHE_MODEL, SCYTHE_MONSTERS, STICK_MODEL, STICK_MONSTERS, equipmentModel } from "../data/equipment";
import { MONSTERS } from "../data/tables";
import type { BreathMouth } from "./breath";
import type { JointName, Spot } from "./monsterEmitters";
import { ACID_DRIPS, LAVA_DRIPS, SPARKLE_POINTS, type AuraBody } from "./monsterFx";
import { activePackId } from "../assets/pack";
import { savedBack, savedGrip, savedLift, savedScale, savedTurn, type GripSlot } from "../data/monster-grips";
import { personaModelId } from "../data/personas";
import { assetUrl, type MonsterModelInfo, type StaticModelInfo } from "./assets";
import { GRIP_TWEAK, GRIP_Y, MIXAMO_GRIP, holdInHand, type Hand } from "./equipment";
import { WATER_HEIGHT, usesTileModels } from "./heights";
import { FLOAT_AMPLITUDE, floatY } from "./itemProps";
import { toStandardMaterial } from "./props";

/** One unit of the user's Mixamo rigs (metres) in the old skeletons' (centimetres), for the item fit of `holdInHand`. */
const MIXAMO_UNIT = 0.01;
const IDLE_NAMES = ["Alert", "Idle_11", "Idle_9", "Idle_3"];
/**
 * The attack clips that are drawn turned about the model's vertical axis (radians, positive is clockwise seen from above): the Archer's shot is made with the body turned away from the target, so
 * that the bow points at the party it is turned clockwise (52nd playtest, point 1: the user asked for a quarter circle). Measured at the frames 30 to 56 of the clip (the bow's belly against the way
 * to the camera, `check-playtest52.ts archer`) the shot points 109 to 123 degrees past the party without a turn: 90 degrees leaves it 20 to 35 degrees off, 120 within 10 to 20. It turns in
 * `ATTACK_TURN_SPEED` radians a second when the clip starts and back when it ends.
 */
const ATTACK_TURN: Readonly<Record<string, number>> = { Archery_Shot_1: (120 * Math.PI) / 180 };
const ATTACK_TURN_SPEED = 9;
/** The longest wait for the archer's bow clip before the arrow flies (seconds). */
const BOW_CLIP_CAP = 1.6;
/** How long a monster takes to walk one tile; the game times a monster's attack after its step by it. */
export const MONSTER_STEP_SECONDS = 0.28;
const MOVE_SECONDS = MONSTER_STEP_SECONDS;
/** Gravity pulls a monster to the party in this time, without a walking clip. */
export const PULL_SECONDS = 0.2;
/** Dimensional Phasing: a monster in the other dimension is purple and half transparent. */
const PHASE_COLOR = new Color3(0.62, 0.22, 0.95);
const PHASE_ALPHA = 0.5;

/**
 * Flying monsters among the static models (the animated ones all walk): the height of the middle of the body above the floor.
 * Without an entry a static model stands on the floor. The old game hung these at the height of the heroes' eyes (origin 2.0
 * for the vampire bat, 1.6 for the screamer, 1.7 for the vulture roc); the camera here is at 1.7.
 */
const HOVER: Record<number, number> = { 62: 1.6, 74: 1.7, 75: 1.7 };

/**
 * Monsters whose model is drawn larger than the table's scale says. The Rat Overlord (91) reuses the Moose Rat's mesh at a smaller
 * footprint, so the boss looked smaller than the rats of its own pack (31st playtest, point 8); 1.4 makes it about a third taller.
 * The Top Jouster (89) is `scale=1.7` in the old game, but its case lies past the 60000 characters of `entities.py` that `readStaticMonsterMap` reads,
 * so the registry says 1 and he stood well below the Dark Pegasus (1.3), which the old game drew smaller than him (32nd playtest, point 6).
 */
const SIZE_FACTOR: Record<number, number> = { 91: 1.4, 89: 1.7 };
/** The same for Fantastic Islands only (1.3.5): the Ninja (49) keeps Classic's old model and is drawn 15 % bigger there. */
const FANTASTIC_SIZE_FACTOR: Record<number, number> = { 49: 1.15 };

/** The size a monster is drawn at without the grip editor's say: the registry's scale with the size factors above. */
export function tableMonsterScale(defId: number, infoScale: number): number {
  return infoScale * (SIZE_FACTOR[defId] ?? 1) * (activePackId() === "fantastic" ? (FANTASTIC_SIZE_FACTOR[defId] ?? 1) : 1);
}

/** The size a monster is drawn at: the one the grip editor saved (Fantastic Islands only, like its grips) or the table's. */
export function monsterScale(defId: number, infoScale: number): number {
  return (activePackId() === "fantastic" ? savedScale(defId) : undefined) ?? tableMonsterScale(defId, infoScale);
}

/** How far the grip editor lifted a monster over its floor, in world units at the size it is drawn at (Fantastic Islands only): the saved number is relative to the monster's size and to its floor. */
export function monsterLift(defId: number, scale: number): number {
  return (activePackId() === "fantastic" ? (savedLift(defId) ?? 0) : 0) * scale;
}

/** How far the grip editor turned a monster away from the party, in radians (Fantastic Islands only, like its other numbers); 0 faces the party. */
export function monsterTurn(defId: number): number {
  return activePackId() === "fantastic" ? ((savedTurn(defId) ?? 0) * Math.PI) / 180 : 0;
}

/**
 * Monsters that stand further from the party than their cell (units, along the line from the party to them; 1.3.5, the user: the heroes' portraits at the bottom of the screen covered the face of the low Crypt Rat
 * and Cinder Beetle). Further away they stand higher in the picture. Only the drawing moves: the cell, the aim and the reach of a blow stay.
 */
const BACK_OFF: Readonly<Record<number, number>> = { 93: 0.8, 94: 0.8 };

/** How far a monster is drawn behind its cell (world units, along the line from the party): the grip editor's number in Fantastic Islands (1.3.8), else `BACK_OFF`; undefined for one that stands on its cell. */
export function monsterBackOff(defId: number): number | undefined {
  return (activePackId() === "fantastic" ? savedBack(defId) : undefined) ?? BACK_OFF[defId];
}

/** What the table alone says (the editor's starting place and the one "reset" goes back to). */
export function tableBackOff(defId: number): number {
  return BACK_OFF[defId] ?? 0;
}

/**
 * The Abyss Kraken in the debug showcase (1.3.5, the user: "lower the Abyss Kraken to the red line" on a picture of it standing on the showcase's floor): the share of its height (0 the lowest point, 1 the top) that goes
 * into the floor there. The red line lies 36 of 317 pixels under the lower edge of the beak (69 % of the height, `waterline` of its registry entry), so at 65 %: the beak and the roots of the tentacles stand out, the rest is "in the water".
 */
const SHOWCASE_WATERLINE: Readonly<Record<number, number>> = { 50: 0.653 };

/** The height of the party's eyes above the floor (the camera in `engine.ts`). */
const EYE_LEVEL = 1.7;

/**
 * Static monsters without feet (heads, hands, eyes, ghosts, wizards on a cloud) float with their eyes at the height of the party's eyes, so that
 * the party looks them in the eye and the middle of the screen is where the monster looks. Where the eyes are in the model, as a share of its
 * height (0 the bottom, 1 the top), measured on the contact sheet of `npm run sheet:monsters`. A monster with feet stands on the floor.
 */
export const EYES_AT: Readonly<Record<number, number>> = {
  7: 0.5, // Carnage Hand (no eyes: the middle of the palm)
  15: 0.64, // Death Agent
  23: 0.59, // Evil Eye
  28: 0.84, // Ghost
  34: 0.66, // Guardian
  42: 0.68, // Major Devil (on a cloud of fire, bug_fix_86: his eyes in the party's eyes, he stood on the floor)
  43: 0.58, // Medusa
  48: 0.57, // Mystic cloud
  52: 0.88, // Oh No Bug
  56: 0.55, // Phase Head
  66: 0.79, // Sorcerer
  67: 0.58, // Spirit Shield
  69: 0.59, // Terminator
  77: 0.82, // Wicked Witch
  84: 0.65, // Eye Master
};

/**
 * Factor on a monster's colour texture. The old paint is dark, and some monsters are nearly black (the Moo Master's robe averages 0.08,
 * the vampires' 0.10): under the party's torch they read as unlit. A texture below the target is lifted towards it, the rest keeps the
 * factor of 1.3 that every monster had.
 */
const MONSTER_BASE_BOOST = 1.3;
const MONSTER_TARGET_MEAN = 0.34;
const MONSTER_MAX_BOOST = 3.2;
export const monsterBoost = (mean?: number): number => (mean === undefined || mean <= 0 ? MONSTER_BASE_BOOST : Math.max(MONSTER_BASE_BOOST, Math.min(MONSTER_MAX_BOOST, MONSTER_TARGET_MEAN / mean)));

interface View {
  uid: string;
  /** The model number the view was made for (a monster of the table, or a person from `PERSONA_BASE`). */
  defId: number;
  holder: TransformNode;
  groups: AnimationGroup[];
  skeletons: Skeleton[];
  animated: boolean;
  /** How far the holder's origin sits above the ground height it is given (the model's origin is its middle, not its feet, when static). */
  lift: number;
  /** Hangs in the air instead of standing (see HOVER). */
  hovers: boolean;
  info: MonsterModelInfo;
  /** A person of a campaign map: keeps the direction of its cell and loops the clip it was given, instead of turning to the party. */
  npc: NpcLook | null;
  from: { x: number; y: number; z: number };
  to: { x: number; y: number; z: number };
  t: number;
  walking: boolean;
  dying: number | null;
  attackUntil: number;
  /** The turn the running attack clip asks for and the turn drawn now (`ATTACK_TURN`). */
  attackTurn: number;
  turned: number;
  /** The bow of an Archer: in the hand during the shooting clip only. */
  bow: AbstractMesh[];
  bobSeed: number;
  /** A monster that appears out of nowhere (an ambush) fades in: seconds so far and in all. Null once it is solid. */
  fade: { t: number; seconds: number } | null;
  /** In another dimension (Dimensional Phasing): still, purple, half transparent. */
  phased: boolean;
  /** Seconds the current move takes when it is not a walk (Gravity); null for a step. */
  slide: number | null;
  /** The height of the middle of the drawn body over the holder's origin, measured once (`bodyMiddle`); null until a shot asks. */
  aim: number | null;
  /** The lowest point of the drawn body over the holder's origin, measured with `aim`; unknown until a hit asks (`hitSpot`). */
  feet?: number;
  /** How far the drawing stands from the cell's place (`BACK_OFF`), in the world; none for a monster that stands on its cell. */
  back?: { x: number; z: number };
  /** The drawn body for the particles it throws off (`bodies`): the lowest point over the holder's origin, its height and how far from the middle its skin is; measured once, when its meshes are there. */
  box?: { feet: number; height: number; radius: number };
  /** The hand joint that throws glints of magic (`HAND_GLINTS`), looked up once: undefined = not yet, null = this model has none. */
  glintJoint?: TransformNode | null;
  /** The height of the floor the game put the monster on (the `y` it was added with), before its own lift and bob: the fire and the clouds at its feet stand on it, whatever the body does. */
  ground: number;
  /** The joints of the skeleton the monster's effects hang on (`spotWorld`), looked up once by their short name (null: the model has no such joint). */
  joints?: Map<string, TransformNode | null>;
  /** A lunge in progress (`lunge`): seconds so far, the sideways shape and how much of the way to the party it covers. */
  lunge?: { t: number; seconds: number; reach: number; spins: number; gap: number; hold: number; applied: { x: number; y: number; z: number; yaw: number } };
}

const smoothStep = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** The way out and back of a lunge: 0 at the start and at the end, 1 over the middle `hold` of the time, smooth in between. */
export function lungeShape(u: number, hold: number): number {
  const out = (1 - hold) / 2;
  if (u < out) return smoothStep(u / out);
  if (u > 1 - out) return smoothStep((1 - u) / out);
  return 1;
}

/** The people whose hand throws glints of magic, by model number, with the joint (1.3.17, Fantastic Islands: the apprentice, number 50, casts a spell; `MonsterRenderer.handGlints`). */
const HAND_GLINTS: Readonly<Record<number, string>> = { [personaModelId(50)]: "RightHand" };

/** How a person of a campaign map stands: `yaw` in degrees (Babylon), `idle` the clip it loops. */
export interface NpcLook {
  yaw: number;
  idle: string;
  /** The person always looks at the party (Fantastic Islands, 1.3.17): turned towards the camera every frame, at `NPC_TURN_SPEED`, instead of standing the way `yaw` says. */
  face?: boolean;
}

/** A person whose clip stands turned in its own frame (the apprentice casts his spell sideways): turned back by this many degrees, so that the body, not just the root, faces the party. */
const NPC_FACE_OFFSET: Readonly<Record<number, number>> = { [personaModelId(50)]: -40 };

/** How fast a person turns to the party, radians per second (a quick turn of the head and shoulders, not a snap). */
const NPC_TURN_SPEED = 5;

/** Draws monsters: animated glb models with idle/walk/attack/dead clips, or static models that bob a little. */
export class MonsterRenderer {
  private readonly containers = new Map<number, Promise<AssetContainer | null>>();
  /** The weapons and shields (static models `wpn_*`), loaded once and instanced into every monster that holds one. */
  private readonly items = new Map<string, Promise<AssetContainer | null>>();
  private readonly views = new Map<string, View>();
  /** Views that are still waiting for their model (see `whenIdle`). */
  private readonly adding = new Set<Promise<void>>();
  private time = 0;

  constructor(
    private readonly scene: Scene,
    private readonly info: Record<string, MonsterModelInfo>,
    /** The registry of the static models, where the weapons and shields are. */
    private readonly staticInfo: Record<string, StaticModelInfo> = {},
  ) {}

  private item(key: string): Promise<AssetContainer | null> {
    let p = this.items.get(key);
    if (!p) {
      const info = this.staticInfo[key];
      p = info
        ? LoadAssetContainerAsync(assetUrl(info.file), this.scene).then((c) => {
            for (const m of c.meshes as Mesh[]) {
              if (m.material) m.material = toStandardMaterial(m.material as PBRMaterial | StandardMaterial, this.scene, monsterBoost(info.mean));
              m.isPickable = false;
            }
            return c;
          })
        : Promise.resolve(null);
      this.items.set(key, p);
    }
    return p;
  }

  /** What a monster holds, by hand: its weapon in the right, its shield in the left (MONSTER_DATA of the old game). */
  private async kit(defId: number): Promise<{ hand: Hand; container: AssetContainer; key: string; slot: GripSlot | null }[]> {
    const out: { hand: Hand; container: AssetContainer; key: string; slot: GripSlot | null }[] = [];
    for (const hand of ["right", "left"] as const) {
      const key = this.heldItem(defId, hand);
      const container = key ? await this.item(key) : null;
      if (container && key) out.push({ hand, container, key, slot: this.gripsOf(defId, hand) ?? null });
    }
    return out;
  }

  /** What a monster holds in a hand by the old tables alone (the registry entry's `weapon`, the staff, the scythe, `anim_weapon` and `anim_shield`), whatever the grip editor's file says. */
  ownItem(defId: number, hand: Hand): string | null {
    const def = MONSTERS[defId];
    // (a figure of Fantastic Islands may name its own weapon in its registry entry: the Hexed Jester and the Serpent Prophet are armed there and not in Classic)
    if (hand === "right") return this.info[String(defId)]?.weapon ?? (STICK_MONSTERS.has(defId) ? STICK_MODEL : SCYTHE_MONSTERS.has(defId) ? SCYTHE_MODEL : equipmentModel(def?.anim_weapon));
    return BOW_MONSTERS.has(defId) ? BOW_MODEL : equipmentModel(def?.anim_shield);
  }

  /** The item in a hand: the grip editor's file (Fantastic Islands only) comes first, it may name another item for the hand, or none (`null`). */
  heldItem(defId: number, hand: Hand): string | null {
    const saved = this.gripsOf(defId, hand);
    if (saved === null) return null;
    return saved?.item ?? this.ownItem(defId, hand);
  }

  /** The grip the editor saved for a hand of a monster: undefined for none (the monster holds what it always did), null for an empty hand. Classic never reads the file. */
  private gripsOf(defId: number, hand: Hand): GripSlot | null | undefined {
    return activePackId() === "fantastic" ? savedGrip(defId, hand) : undefined;
  }

  /** The grip editor keeps the Archer's bow in his hand all the time (the game shows it while he shoots only). */
  keepBowDrawn = false;

  private container(defId: number): Promise<AssetContainer | null> {
    let p = this.containers.get(defId);
    if (!p) {
      const info = this.info[String(defId)];
      if (!info) {
        p = Promise.resolve(null);
      } else {
        p = LoadAssetContainerAsync(assetUrl(info.file), this.scene).then((c) => {
          for (const m of c.meshes as Mesh[]) {
            if (info.fromObj && m.getTotalVertices() > 0) flipWinding(m as Mesh);
            if (m.material) {
              const std = toStandardMaterial(m.material as PBRMaterial | StandardMaterial, this.scene, monsterBoost(info.mean));
              // no `twoSidedLighting`: after `flipWinding` it turns the normals of the outer faces inside out, and under the party's
              // torch the 45 monsters from OBJ files (Cobra Fiend, Cult Leader, ...) stayed black; in daylight it did not show
              if (info.fromObj) std.backFaceCulling = false;
              m.material = std;
            }
            m.isPickable = false;
            if (m.skeleton) m.alwaysSelectAsActiveMesh = true; // skinned bounds are not reliable
          }
          return c;
        });
      }
      this.containers.set(defId, p);
    }
    return p;
  }

  async preload(ids: number[]): Promise<void> {
    await Promise.all([...new Set(ids)].map((id) => Promise.all([this.container(id), this.kit(id)])));
  }

  has(uid: string): boolean {
    return this.views.has(uid);
  }

  /** Resolves when every `add` called so far has finished, so the loading screen can wait for the monsters of a new map. */
  async whenIdle(progress?: (share: number) => void): Promise<void> {
    // `progress` gets the share of the monsters that were being added at the start and are done now (the loading screen's number: a map with many monsters waits here for seconds)
    const total = this.adding.size;
    while (this.adding.size > 0) {
      if (!progress) await Promise.allSettled([...this.adding]);
      else {
        await Promise.race([...this.adding].map((p) => p.then(undefined, () => undefined)));
        progress(Math.max(0, Math.min(1, 1 - this.adding.size / Math.max(1, total))));
      }
    }
  }

  /** Whether the registry of the model set in use has a model for this id (the persona models only exist once the assets were rebuilt). */
  knows(defId: number): boolean {
    return this.info[String(defId)] !== undefined;
  }

  /** Creates the view of a monster at the given world position. Safe to call before the model has loaded. `npc` makes it a person who stands where he is put. */
  add(uid: string, defId: number, x: number, y: number, z: number, npc: NpcLook | null = null, fadeSeconds = 0): Promise<void> {
    const ticket = ++this.ticket;
    this.wanted.set(uid, ticket);
    const p: Promise<void> = this.create(uid, defId, x, y, z, npc, fadeSeconds, ticket).finally(() => {
      this.adding.delete(p);
      if (this.wanted.get(uid) === ticket) this.wanted.delete(uid);
    });
    this.adding.add(p);
    return p;
  }

  /**
   * The views still to be built, by uid, with the number of the `add` that asked for them. `remove`, `die` and `clear` strike a uid off: a model that arrives afterwards builds nothing
   * (58th playtest, point 1: a monster that fell before its model had loaded came to life where it had stood, and nothing in the game owned it any more).
   */
  private readonly wanted = new Map<string, number>();
  private ticket = 0;

  private async create(uid: string, defId: number, x: number, y: number, z: number, npc: NpcLook | null, fadeSeconds: number, ticket: number): Promise<void> {
    if (this.views.has(uid)) return;
    const info = this.info[String(defId)];
    const container = await this.container(defId);
    const kit = info?.animated ? await this.kit(defId) : [];
    if (this.wanted.get(uid) !== ticket) return;
    if (!container || !info || this.views.has(uid)) return;
    const entries = container.instantiateModelsToScene((n) => `${uid}:${n}`, false);
    const holder = new TransformNode(`monster:${uid}`, this.scene);
    for (const root of entries.rootNodes) root.parent = holder;
    // the old game's `assign_item`: the weapon in the right hand, the shield in the left, hung under the hand joints of the skeleton so that they follow its clips
    const bow: AbstractMesh[] = [];
    for (const { hand, container: itemContainer, key, slot } of kit) {
      const side = hand === "right" ? "RightHand" : "LeftHand";
      // the user's own models carry the Mixamo rig (`mixamorig:RightHand`, joints in metres where the old skeletons count centimetres)
      const joint = holder.getDescendants(false, (n) => n.name === `${uid}:${side}` || n.name === `${uid}:mixamorig:${side}`)[0] as TransformNode | undefined;
      if (!joint) continue;
      const unit = joint.name.includes("mixamorig:") ? MIXAMO_UNIT : 1;
      const copy = itemContainer.instantiateModelsToScene((n) => `${uid}:${hand}:${n}`, false);
      for (const root of copy.rootNodes) {
        for (const mesh of root.getChildMeshes(true)) {
          // (the user's Mixamo rigs hold the sword in the right hand by a measured grip, `MIXAMO_GRIP`)
          // (a version's own numbers for this model's hands come first, `info.grips`)
          // (the editor's grip beats all of them, on either kind of skeleton: its size is in centimetres, the joint's unit turns it into the joint's own)
          const fixed = slot ? { rotation: slot.rotation, position: slot.position, scale: slot.size * unit } : unit === 1 ? undefined : (info.grips?.[hand] ?? (hand === "right" ? MIXAMO_GRIP[key] : undefined));
          holdInHand(mesh, joint, hand, GRIP_Y[key] ?? 0, GRIP_TWEAK[key], unit, fixed);
          // the bow is only there while the Archer shoots
          if (key === BOW_MODEL && !this.keepBowDrawn) {
            mesh.setEnabled(false);
            bow.push(mesh);
          }
        }
        root.dispose();
      }
    }
    const scale = monsterScale(defId, info.scale);
    holder.scaling.setAll(scale);
    const hover = info.animated ? undefined : HOVER[defId];
    const eyes = info.animated ? undefined : EYES_AT[defId];
    // a static model that stands in water is sunk to its waterline (`UserMonsterModel.waterline`): the bob (0 to 0.1 above `to.y`) never lifts the part below it out and never lowers the edge under the surface
    // (the game puts a water monster at `WATER_HEIGHT`; the surface of the water itself lies there only on the rolling ground, with the tile models of the default it is level with the land at 0, 0.7 above the monster)
    // (the debug showcase has no water: the Abyss Kraken stands in the floor up to the line the user drew, `SHOWCASE_WATERLINE`, 1.3.5)
    const showcaseLine = this.showcase && !info.animated ? SHOWCASE_WATERLINE[defId] : undefined;
    const sunk =
      showcaseLine !== undefined
        ? showcaseLine * (info.bounds[4] - info.bounds[1]) * scale
        : !info.animated && info.waterline !== undefined && y <= WATER_HEIGHT + 0.001
          ? info.waterline * (info.bounds[4] - info.bounds[1]) * scale - ((usesTileModels() ? 0 : WATER_HEIGHT) - y)
          : 0;
    // a static model's origin is the middle of its mesh: standing means lifting it by its depth below the origin
    const lift = info.animated
      ? 0
      : eyes !== undefined
        ? EYE_LEVEL - (info.bounds[1] + eyes * (info.bounds[4] - info.bounds[1])) * scale
        : hover !== undefined
          ? hover - ((info.bounds[1] + info.bounds[4]) / 2) * scale
          : -info.bounds[1] * scale - sunk;
    // (the editor's lift is relative to the floor the game chose for `y`: the plateau of the 3D ground, the water's surface, the flat ground)
    // (the debug showcase has no water, and the grip editor's picture of a water monster puts its body down by `WATER_HEIGHT` with the water's surface at the floor: so does the showcase, 1.4.0, the Bilge Wyrm and the Piranha floated 0.7 higher;
    // the Abyss Kraken has its own line)
    const showcaseWater = this.showcase && showcaseLine === undefined && MONSTERS[defId]?.terrain === "water" && activePackId() === "fantastic" ? WATER_HEIGHT : 0;
    holder.position.set(x, y + lift + monsterLift(defId, scale) + showcaseWater, z);
    const view: View = {
      uid,
      defId,
      holder,
      groups: entries.animationGroups,
      skeletons: entries.skeletons,
      animated: info.animated,
      lift,
      hovers: hover !== undefined || eyes !== undefined,
      info,
      npc,
      from: { x, y: holder.position.y, z },
      to: { x, y: holder.position.y, z },
      t: 1,
      walking: false,
      dying: null,
      attackUntil: 0,
      attackTurn: 0,
      turned: 0,
      bow,
      bobSeed: Math.random() * 10,
      fade: fadeSeconds > 0 ? { t: 0, seconds: fadeSeconds } : null,
      phased: false,
      slide: null,
      aim: null,
      ground: y,
    };
    if (view.fade) this.setVisibility(view, 0);
    this.views.set(uid, view);
    this.wanted.delete(uid);
    for (const g of view.groups) g.stop();
    if (npc) holder.rotation.y = (npc.yaw * Math.PI) / 180;
    this.playIdle(view);
  }

  /**
   * Per mesh, not per material: the materials belong to the type of monster and are shared by every monster of it. (A mesh with a
   * visibility below 1 is drawn with alpha blending, so nothing else has to be switched.)
   */
  private setVisibility(view: View, visibility: number): void {
    for (const mesh of view.holder.getChildMeshes()) mesh.visibility = visibility;
  }

  private group(view: View, names: readonly string[]): AnimationGroup | undefined {
    for (const n of names) {
      const g = view.groups.find((x) => x.name.includes(n));
      if (g) return g;
    }
    return undefined;
  }

  private playIdle(view: View): void {
    for (const g of view.groups) g.stop();
    view.attackTurn = 0;
    for (const m of view.bow) m.setEnabled(false);
    // a person loops the clip the old game gave him (chatting, bowing, squatting), the others one of the idle clips
    const g = (view.npc ? this.group(view, [view.npc.idle]) : undefined) ?? this.group(view, IDLE_NAMES) ?? view.groups[0];
    g?.start(true, view.npc ? 1 : 0.8 + (view.bobSeed % 0.4));
  }

  /** Walks the monster to a new position (world coordinates); `seconds` for a walk that takes longer than `MONSTER_STEP_SECONDS` (the robots with two steps per tile). */
  moveTo(uid: string, x: number, y: number, z: number, seconds?: number): void {
    const v = this.views.get(uid);
    if (!v) return;
    const yy = y + v.lift;
    v.from = { x: v.holder.position.x, y: v.holder.position.y, z: v.holder.position.z };
    v.to = { x, y: yy, z };
    v.t = 0;
    v.slide = seconds ?? null;
    if (v.animated && !v.walking) {
      v.walking = true;
      for (const g of v.groups) g.stop();
      this.group(v, ["Walking"])?.start(true);
    }
  }

  /** Draws a monster to a new place in a moment, standing (Gravity): no walking clip, `PULL_SECONDS` long. */
  slideTo(uid: string, x: number, y: number, z: number, seconds = PULL_SECONDS): void {
    const v = this.views.get(uid);
    if (!v) return;
    v.from = { x: v.holder.position.x, y: v.holder.position.y, z: v.holder.position.z };
    v.to = { x, y: y + v.lift, z };
    v.t = 0;
    v.slide = seconds;
  }

  /**
   * Dimensional Phasing: the monster stops where it is (its clip is paused), turns purple and half transparent, and returns to normal
   * when it ends. The tint is an overlay and the transparency the mesh's own visibility, so the materials the type shares stay as they are.
   */
  setPhased(uid: string, on: boolean): void {
    const v = this.views.get(uid);
    if (!v || v.phased === on) return;
    v.phased = on;
    for (const mesh of v.holder.getChildMeshes()) {
      mesh.renderOverlay = on;
      if (on) {
        mesh.overlayColor = PHASE_COLOR;
        mesh.overlayAlpha = 0.4;
      }
      mesh.visibility = on ? PHASE_ALPHA : 1;
    }
    if (on) {
      v.walking = false;
      v.attackUntil = 0;
      for (const g of v.groups) g.pause();
    } else this.playIdle(v);
  }

  /** Teleports without animation. */
  place(uid: string, x: number, y: number, z: number): void {
    const v = this.views.get(uid);
    if (!v) return;
    const yy = y + v.lift;
    v.holder.position.set(x, yy, z);
    v.from = v.to = { x, y: yy, z };
    v.t = 1;
  }

  /** Where a shot at this monster should hit: the middle of its body, over the tile it walks to. Null when it has no view. */
  anchor(uid: string): { x: number; y: number; z: number } | null {
    const v = this.views.get(uid);
    if (!v) return null;
    // `to.y` is the height of the model's origin (the feet of an animated model, the middle of a static one): the shot goes to the middle of the body that is drawn, whatever its origin is
    v.aim ??= this.bodyMiddle(v);
    // (a monster that is drawn further back than its cell, `BACK_OFF`, is hit where it is drawn)
    return { x: v.to.x + (v.back?.x ?? 0), y: v.to.y + v.aim, z: v.to.z + (v.back?.z ?? 0) };
  }

  /**
   * The mouths of the monsters that breathe a visible cloud (`BREATH_MOUTHS`): where it stands in the world, the way it faces (a horizontal unit vector) and how big its cloud is. The point is
   * the model's own (forward and up from its origin, in model units) turned with the holder and scaled with it, so it follows the bobbing and the turning. A monster that is dying or in another
   * dimension has no breath.
   */
  breathers(table: Readonly<Record<number, BreathMouth>>, only?: string): { uid: string; defId: number; at: { x: number; y: number; z: number }; dir: { x: number; z: number }; size: number; peak?: number }[] {
    const out: { uid: string; defId: number; at: { x: number; y: number; z: number }; dir: { x: number; z: number }; size: number; peak?: number }[] = [];
    for (const [uid, v] of this.views) {
      if (only !== undefined && uid !== only) continue;
      const mouth = table[v.defId];
      if (!mouth || v.dying !== null || v.phased) continue;
      // (model +z is the way the monster faces, model +x lies to its side: the two axes turned with the holder; a mouth of a monster with a skeleton hangs on a joint, `spotWorld`)
      const at = this.spotWorld(uid, { ...(mouth.joint ? { joint: mouth.joint } : {}), x: mouth.x ?? 0, y: mouth.y, z: mouth.z });
      if (!at) continue;
      out.push({ uid, defId: v.defId, at, dir: { x: Math.sin(v.holder.rotation.y), z: Math.cos(v.holder.rotation.y) }, size: mouth.size * v.holder.scaling.x, ...(mouth.peak !== undefined ? { peak: mouth.peak } : {}) });
    }
    return out;
  }

  /** The names a joint of the effects goes by in the skeletons of the models (the user's Mixamo rigs, the old ones). */
  private static readonly JOINTS: Readonly<Record<JointName, readonly string[]>> = {
    head: ["mixamorig:Head", "Head"],
    rhand: ["mixamorig:RightHand", "RightHand"],
    lhand: ["mixamorig:LeftHand", "LeftHand"],
    chest: ["mixamorig:Spine2", "Spine2", "mixamorig:Spine1", "Spine1"],
    hips: ["mixamorig:Hips", "Hips"],
  };

  /**
   * A point of a monster in the world now (`Spot`, `render/monsterEmitters.ts`): the offset in model units (`x` to its side, `y` up, `z` forward) turned with the holder and scaled with it, counted from the model's origin or
   * from a joint of its skeleton (which the clip moves). Null when the monster has no view, or no such joint.
   */
  spotWorld(uid: string, spot: Spot): { x: number; y: number; z: number } | null {
    const v = this.views.get(uid);
    if (!v) return null;
    let base = v.holder.position;
    if (spot.joint) {
      const joints = (v.joints ??= new Map());
      let joint = joints.get(spot.joint);
      if (joint === undefined) {
        joint = null;
        for (const name of MonsterRenderer.JOINTS[spot.joint]) {
          joint = (v.holder.getDescendants(false, (n) => n.name === `${v.uid}:${name}`)[0] as TransformNode | undefined) ?? null;
          if (joint) break;
        }
        joints.set(spot.joint, joint);
      }
      if (!joint) return null;
      base = joint.getAbsolutePosition();
    }
    const sin = Math.sin(v.holder.rotation.y);
    const cos = Math.cos(v.holder.rotation.y);
    const s = v.holder.scaling.x;
    const side = spot.x ?? 0;
    const fwd = spot.z ?? 0;
    return { x: base.x + (fwd * sin + side * cos) * s, y: base.y + (spot.y ?? 0) * s, z: base.z + (fwd * cos - side * sin) * s };
  }

  /**
   * The bodies of the living monsters whose model is in `kinds` (`MONSTER_AURAS`), for what they throw off (`Effects.aura`): where they stand, how tall they are and how far from the middle their skin is
   * (`measureBox`). A monster that is dying or in another dimension has none.
   */
  bodies(kinds: ReadonlySet<number> | Readonly<Record<number, unknown>> | ((id: number) => boolean)): (AuraBody & { uid: string; defId: number })[] {
    const out: (AuraBody & { uid: string; defId: number })[] = [];
    const wanted = (id: number): boolean => (typeof kinds === "function" ? kinds(id) : kinds instanceof Set ? kinds.has(id) : id in kinds);
    for (const [uid, v] of this.views) {
      if (!wanted(v.defId) || v.dying !== null || v.phased) continue;
      const box = v.box ?? this.measureBox(v);
      if (!box) continue;
      v.box = box;
      // (the points of `ACID_DRIPS` are model points: model +z is the way it faces, +x its side, turned and scaled with the holder)
      const turn = v.holder.rotation.y;
      const sin = Math.sin(turn);
      const cos = Math.cos(turn);
      const scale = v.holder.scaling.x;
      const drips = (ACID_DRIPS[v.defId] ?? LAVA_DRIPS[v.defId] ?? SPARKLE_POINTS[v.defId])?.map((p) => ({ x: v.holder.position.x + (p.z * sin + p.x * cos) * scale, y: v.holder.position.y + p.y * scale, z: v.holder.position.z + (p.z * cos - p.x * sin) * scale }));
      out.push({ uid, defId: v.defId, x: v.holder.position.x, z: v.holder.position.z, floor: v.holder.position.y + box.feet, ground: v.ground, height: box.height, radius: box.radius, ...(drips ? { drips } : {}) });
    }
    return out;
  }

  /**
   * The box of the body that is drawn, from its meshes (not the weapon and shield in its hands): the models of the old game carry their size in the meshes and the scale together, so the registry's bounds would be wrong
   * for some of them (the Fire Lizard came out 2 cm tall). Null while no mesh is there yet. The skin lies about where the trunk is, not at the tip of the arms or the tail: the radius is a quarter of the two widths together.
   */
  private measureBox(v: View): { feet: number; height: number; radius: number } | null {
    let lo = Infinity;
    let hi = -Infinity;
    let width = 0;
    let depth = 0;
    for (const mesh of v.holder.getChildMeshes(false)) {
      if (!mesh.isEnabled() || mesh.getTotalVertices() === 0 || /:(right|left):/.test(mesh.name)) continue;
      mesh.computeWorldMatrix(true);
      const box = mesh.getBoundingInfo().boundingBox;
      lo = Math.min(lo, box.minimumWorld.y);
      hi = Math.max(hi, box.maximumWorld.y);
      width = Math.max(width, box.maximumWorld.x - box.minimumWorld.x);
      depth = Math.max(depth, box.maximumWorld.z - box.minimumWorld.z);
    }
    if (!Number.isFinite(lo) || hi <= lo) return null;
    return { feet: lo - v.holder.position.y, height: hi - lo, radius: (width + depth) * 0.125 };
  }

  /** Where a blow or an arrow hits a monster (`anchor`) and the height of the floor under it: the lowest point of the body that is drawn, so that what flies off it falls to its feet. Null when it has no view. */
  hitSpot(uid: string): { x: number; y: number; z: number; floor: number } | null {
    const at = this.anchor(uid);
    const v = this.views.get(uid);
    if (!at || !v) return null;
    return { ...at, floor: v.to.y + (v.feet ?? 0) };
  }

  /**
   * How high the middle of a monster's body is over its holder's origin, from the meshes that are drawn (not the weapon and shield in its hands, not the bow that is hidden). The old formula took the
   * middle of the model's bounds but at least half a metre, which put every animated monster's shots at its knees (the goblin, 17. 11. 2026) and the static ones' at two thirds of their height.
   */
  private bodyMiddle(v: View): number {
    let lo = Infinity;
    let hi = -Infinity;
    for (const mesh of v.holder.getChildMeshes(false)) {
      if (!mesh.isEnabled() || mesh.getTotalVertices() === 0 || /:(right|left):/.test(mesh.name)) continue;
      mesh.computeWorldMatrix(true);
      const box = mesh.getBoundingInfo().boundingBox;
      lo = Math.min(lo, box.minimumWorld.y);
      hi = Math.max(hi, box.maximumWorld.y);
    }
    // (the lowest point of the body over the holder's origin: where what flies off a hit monster comes to rest)
    if (Number.isFinite(lo)) v.feet = lo - v.holder.position.y;
    if (!Number.isFinite(lo)) {
      const [, minY, , , maxY] = v.info.bounds;
      return Math.max(0.5, ((minY + maxY) / 2) * v.holder.scaling.y);
    }
    return (lo + hi) / 2 - v.holder.position.y;
  }

  /** Where the light of every living monster of these models hangs now: the middle of its body, over the cell it stands on (the glowing monsters, `MONSTER_LAMPS`). */
  glowing(models: ReadonlySet<number>): { uid: string; defId: number; x: number; y: number; z: number }[] {
    const out: { uid: string; defId: number; x: number; y: number; z: number }[] = [];
    for (const v of this.views.values()) {
      if (!models.has(v.defId) || v.dying !== null) continue;
      const [, minY, , , maxY] = v.info.bounds;
      const mid = ((minY + maxY) / 2) * v.holder.scaling.y;
      out.push({ uid: v.uid, defId: v.defId, x: v.holder.position.x, y: v.holder.position.y + (v.hovers ? mid : Math.min(2.2, Math.max(0.5, mid))), z: v.holder.position.z });
    }
    return out;
  }

  /**
   * How long the archer's shot clip runs, 0 for every other attacker (55th playtest, point 3): its arrow leaves when the bow animation is over, not when it starts.
   * Capped, so that a clip with a long tail never holds up the monsters' turn.
   */
  bowSeconds(uid: string): number {
    const v = this.views.get(uid);
    if (!v || !v.animated || v.bow.length === 0) return 0;
    const g = this.group(v, ATTACK_NAMES);
    if (!g || !g.name.includes("Archery_Shot_1")) return 0;
    const fps = g.targetedAnimations[0]?.animation.framePerSecond || 30;
    return Math.min(BOW_CLIP_CAP, Math.max(0, (g.to - g.from) / fps / (g.speedRatio || 1)));
  }

  /** How long the attack clip of the monster runs, in seconds (0 for a static model, one without an attack clip, or one that is not built yet). */
  attackSeconds(uid: string): number {
    const v = this.views.get(uid);
    if (!v || !v.animated) return 0;
    const g = this.group(v, ATTACK_NAMES);
    if (!g) return 0;
    const fps = g.targetedAnimations[0]?.animation.framePerSecond || 30;
    return Math.max(0, (g.to - g.from) / fps / (g.speedRatio || 1));
  }

  /** True for a monster drawn from a static model (no clips at all): it has no attack clip, so the game gives it a lunge (`STATIC_LUNGE`). False for a view that is not built yet. */
  isStatic(uid: string): boolean {
    const v = this.views.get(uid);
    return !!v && !v.animated && !v.npc;
  }

  attack(uid: string): void {
    const v = this.views.get(uid);
    if (!v || !v.animated) return;
    const g = this.group(v, ATTACK_NAMES);
    if (!g) return;
    for (const other of v.groups) other.stop();
    g.start(false);
    const clip = ATTACK_NAMES.find((n) => g.name.includes(n));
    v.attackTurn = v.info.attackTurn !== undefined ? (v.info.attackTurn * Math.PI) / 180 : (clip && ATTACK_TURN[clip]) || 0;
    for (const m of v.bow) m.setEnabled(clip === "Archery_Shot_1");
    // (1.4.1, the user: a clip is played to its end. Fantastic Islands only: Classic's monsters go back to standing after 1.1 s, as before; the axe spin and some spells are longer than that)
    v.attackUntil = this.time + (activePackId() === "fantastic" ? Math.max(1.1, this.attackSeconds(uid)) : 1.1);
    v.walking = false;
  }

  /**
   * A quick lunge at the party and back (1.4.0; the static models have no attack clip, so this is their attack): the monster runs out to `reach` of the way that is left between it and the party once
   * `gap` is kept, stays there for the share `hold` of the time (turning `spins` whole turns about its own axis, if it is told to), and runs back to its cell. `seconds` is the whole of it: it must not last
   * longer than the clips of the other monsters (`attack`, 1.1 s), or the turn of the monsters would wait for it.
   */
  lunge(uid: string, seconds: number, reach: number, gap: number, spins = 0, hold = 0.2): void {
    const v = this.views.get(uid);
    if (!v || v.dying !== null || v.phased) return;
    // (a lunge that is still going on is ended where it is: the next one starts from the cell)
    if (v.lunge) {
      v.holder.position.x -= v.lunge.applied.x;
      v.holder.position.z -= v.lunge.applied.z;
    }
    v.lunge = { t: 0, seconds, reach, spins, gap, hold, applied: { x: 0, y: 0, z: 0, yaw: 0 } };
  }

  /** How long the lunge of this monster has been going on, as a share of its time (0 to 1; 0 when there is none): the effects that belong to its highest point (the cloud of the Mask of Insanity) ask. */
  lungeAt(uid: string): number {
    const lg = this.views.get(uid)?.lunge;
    return lg ? lg.t / lg.seconds : 0;
  }

  /**
   * The attack clip over and over (the debug showcase shows every monster once standing and once attacking): nothing ends it, so the monster never goes back to its idle clip.
   * A model without an attack clip (the static ones) keeps bobbing on its spot.
   */
  loopAttack(uid: string): void {
    const v = this.views.get(uid);
    if (!v || !v.animated) return;
    const g = this.group(v, ATTACK_NAMES);
    if (!g) return;
    for (const other of v.groups) other.stop();
    g.start(true);
    const clip = ATTACK_NAMES.find((n) => g.name.includes(n));
    v.attackTurn = v.info.attackTurn !== undefined ? (v.info.attackTurn * Math.PI) / 180 : (clip && ATTACK_TURN[clip]) || 0;
    for (const m of v.bow) m.setEnabled(clip === "Archery_Shot_1");
    v.attackUntil = 0;
    v.walking = false;
  }

  /**
   * A monster falls: one with a death clip plays it to the end and is removed after it, one without (the static models and some animated
   * ones) is removed at once. `then` runs when it is gone, which is when its loot may appear.
   */
  die(uid: string, then: () => void): void {
    const v = this.views.get(uid);
    const dead = v ? this.group(v, ["Dead"]) : undefined;
    if (!v || !dead) {
      // (a view that is not built yet never will be: `remove` strikes it off the list)
      this.remove(uid);
      then();
      return;
    }
    v.dying = Number.POSITIVE_INFINITY;
    for (const g of v.groups) g.stop();
    for (const m of v.bow) m.setEnabled(false);
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      this.remove(uid);
      then();
    };
    dead.onAnimationGroupEndObservable.addOnce(finish);
    dead.start(false);
    // the end event does not come while the page is hidden and not drawing, so the clip's length is the fallback
    const fps = dead.targetedAnimations[0]?.animation.framePerSecond || 30;
    setTimeout(finish, ((dead.to - dead.from) / fps) * 1000 + 600);
  }

  /** How long the death clip of the monster lasts (0 for a model without one, or one that is not built yet: it is removed at once, `die`). */
  deathSeconds(uid: string): number {
    const v = this.views.get(uid);
    const dead = v ? this.group(v, ["Dead"]) : undefined;
    if (!dead) return 0;
    const fps = dead.targetedAnimations[0]?.animation.framePerSecond || 30;
    return (dead.to - dead.from) / fps;
  }

  remove(uid: string): void {
    this.wanted.delete(uid);
    const v = this.views.get(uid);
    if (!v) return;
    for (const g of v.groups) g.dispose();
    // The materials and textures belong to the shared container: every monster of a type uses the same ones, so
    // disposing them here turns all other monsters of that type (and every later spawn) white or black.
    v.holder.dispose(false, false);
    for (const s of v.skeletons) s.dispose();
    this.views.delete(uid);
  }

  /** True while the debug showcase is the scene (the game sets it before it adds the showcase's monsters; `clear` puts it back): the Abyss Kraken stands in the floor there, `SHOWCASE_WATERLINE`. */
  showcase = false;

  clear(): void {
    this.showcase = false;
    // the models still on their way belong to the scene that is going away: they build nothing in the next one
    this.wanted.clear();
    for (const uid of [...this.views.keys()]) this.remove(uid);
  }

  update(dt: number, camX: number, camZ: number): void {
    this.time += dt;
    for (const v of this.views.values()) {
      // (a lunge in progress is taken off first: the position below is the cell's own, the lunge is put on again at the end)
      const lg = v.lunge;
      if (lg) {
        v.holder.position.x -= lg.applied.x;
        v.holder.position.y -= lg.applied.y;
        v.holder.position.z -= lg.applied.z;
        lg.applied = { x: 0, y: 0, z: 0, yaw: 0 };
      }
      if (v.fade) {
        v.fade.t += dt;
        const done = v.fade.t >= v.fade.seconds;
        if (!v.phased) this.setVisibility(v, done ? 1 : v.fade.t / v.fade.seconds);
        if (done) v.fade = null;
      }
      if (v.t < 1) {
        v.t = Math.min(1, v.t + dt / (v.slide ?? MOVE_SECONDS));
        const e = v.t;
        v.holder.position.x = v.from.x + (v.to.x - v.from.x) * e;
        v.holder.position.y = v.from.y + (v.to.y - v.from.y) * e;
        v.holder.position.z = v.from.z + (v.to.z - v.from.z) * e;
        if (v.t >= 1) v.slide = null;
        if (v.t >= 1 && v.walking && v.dying === null) {
          v.walking = false;
          this.playIdle(v);
        }
      } else if (!v.animated && v.dying === null && !v.phased) {
        // one that stands on the ground rises from it and sinks back onto it; only a flyer swings around its height (else the feet went into the floor, Wild Fungus on the 3D ground)
        v.holder.position.y = v.to.y + floatY(this.time, v.bobSeed) + (v.hovers ? 0 : FLOAT_AMPLITUDE);
      }
      const back = monsterBackOff(v.defId);
      if (back !== undefined) {
        // (the cell's own place is `from` to `to`; the drawing stands `back` further along the line from the party)
        const e = Math.min(1, v.t);
        const bx = v.from.x + (v.to.x - v.from.x) * e;
        const bz = v.from.z + (v.to.z - v.from.z) * e;
        const d = Math.hypot(bx - camX, bz - camZ);
        const ox = d > 0.01 ? ((bx - camX) / d) * back : 0;
        const oz = d > 0.01 ? ((bz - camZ) / d) * back : 0;
        v.holder.position.x = bx + ox;
        v.holder.position.z = bz + oz;
        v.back = { x: ox, z: oz };
      }
      if (v.attackUntil > 0 && this.time > v.attackUntil && v.dying === null && !v.phased) {
        v.attackUntil = 0;
        this.playIdle(v);
      }
      if (v.dying === null && v.npc?.face) {
        // a person of Fantastic Islands keeps his eyes on the party: the way round that is shorter, at a speed
        const want = Math.atan2(camX - v.holder.position.x, camZ - v.holder.position.z) + (((NPC_FACE_OFFSET[v.defId] ?? 0) * Math.PI) / 180);
        const diff = Math.atan2(Math.sin(want - v.holder.rotation.y), Math.cos(want - v.holder.rotation.y));
        v.holder.rotation.y += Math.sign(diff) * Math.min(Math.abs(diff), NPC_TURN_SPEED * dt);
      }
      if (v.dying === null && !v.npc) {
        // face the party. The loaded models look along +z: with the former atan2(-dx, -dz) every one of the 91 showed its
        // back (checked model by model in the browser)
        const dx = camX - v.holder.position.x;
        const dz = camZ - v.holder.position.z;
        // (an attack clip that is made sideways to its target is turned in by its own quarter circle, `ATTACK_TURN`)
        const rest = v.attackTurn - v.turned;
        v.turned += Math.sign(rest) * Math.min(Math.abs(rest), ATTACK_TURN_SPEED * dt);
        v.holder.rotation.y = Math.atan2(dx, dz) + v.turned + monsterTurn(v.defId);
      }
      if (lg && v.lunge === lg) {
        lg.t += dt;
        const u = Math.min(1, lg.t / lg.seconds);
        const dx = camX - v.holder.position.x;
        const dz = camZ - v.holder.position.z;
        const d = Math.hypot(dx, dz) || 1;
        // (the way to the party that is left once the gap is kept, run out and back: `lungeShape`)
        const way = Math.max(0, d - lg.gap) * lg.reach * lungeShape(u, lg.hold);
        lg.applied = { x: (dx / d) * way, y: 0, z: (dz / d) * way, yaw: 0 };
        v.holder.position.x += lg.applied.x;
        v.holder.position.z += lg.applied.z;
        // (whole turns about its own axis in the middle of the lunge, so that it ends the way it began)
        if (lg.spins > 0) v.holder.rotation.y += Math.PI * 2 * lg.spins * smoothStep((u - (1 - lg.hold) / 2 + 0.02) / (lg.hold - 0.04));
        if (u >= 1) v.lunge = undefined;
      }
    }
  }

  count(): number {
    return this.views.size;
  }

  /**
   * Where the hands that throw glints of magic are in the world now (`HAND_GLINTS`; Fantastic Islands only): the effects raise a few blinking glints from each, every frame at the place the clip has
   * brought the joint to. The key is the view's own, so a glint belongs to its person.
   */
  handGlints(): { key: string; x: number; y: number; z: number }[] {
    const out: { key: string; x: number; y: number; z: number }[] = [];
    if (activePackId() !== "fantastic") return out;
    for (const v of this.views.values()) {
      const joint = HAND_GLINTS[v.defId];
      if (joint === undefined || v.dying !== null || v.fade) continue;
      if (v.glintJoint === undefined) v.glintJoint = (v.holder.getDescendants(false, (n) => n.name === `${v.uid}:mixamorig:${joint}` || n.name === `${v.uid}:${joint}`)[0] as TransformNode | undefined) ?? null;
      if (!v.glintJoint) continue;
      const at = v.glintJoint.getAbsolutePosition();
      out.push({ key: `glint:${v.uid}`, x: at.x, y: at.y, z: at.z });
    }
    return out;
  }
}
