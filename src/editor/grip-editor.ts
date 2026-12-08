/**
 * The grip editor (`grip-editor.html`, dev server only): shows a monster of Fantastic Islands with the items in its hands and lets the user move, turn and scale them with gizmos like in Blender, in any
 * clip of the monster. Saving writes `src/data/monster-grips.json` through the dev server (`vite.config.ts`, `/__grips`); the game reads that file before any other source (`MonsterRenderer.kit`).
 *
 * Everything is kept in the joint's own frame, the way the game stores it (`GripSlot`): the Mixamo joints are mirrored (a negative scale in their world matrix), so a drag is never decomposed in the
 * world: the item's new world matrix is multiplied back with the inverse of the joint's world matrix at the start of the drag, which cancels the mirror, and only that local matrix is taken apart.
 */
import "@babylonjs/core/Meshes/Builders/groundBuilder";
// picking (the gizmos' arrows under the mouse) is a side effect that the engine does not pull in by itself
import "@babylonjs/core/Culling/ray";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { PositionGizmo } from "@babylonjs/core/Gizmos/positionGizmo";
import { RotationGizmo } from "@babylonjs/core/Gizmos/rotationGizmo";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { UtilityLayerRenderer } from "@babylonjs/core/Rendering/utilityLayerRenderer";
import { Scene } from "@babylonjs/core/scene";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import { initPack, packMonsterNames } from "../assets/pack";
import { applyMonsterNames } from "../data/monsterNames";
import { EQUIPMENT_MODELS, PACK_EQUIPMENT } from "../data/equipment";
import { jointUnit, monsterGrips, setMonsterGrips, type GripSlot, type Hand, type MonsterGrips, type MonsterGripFile } from "../data/monster-grips";
import { INTERIOR_THEMES } from "../data/interior-themes";
import { isRobot } from "../data/robot-sounds";
import { MONSTERS, monsterIdsOf } from "../data/tables";
import { EYE_HEIGHT } from "../game/player";
import { GRIP_TWEAK, GRIP_Y, handTransform } from "../render/equipment";
import { createRenderer } from "../render/engine";
import { CELL_SIZE } from "../render/interiorMesher";
import { fetchMergedJson, TextureCache, type MonsterModelInfo, type StaticModelInfo } from "../render/assets";
import { WATER_HEIGHT } from "../render/heights";
import { registryFile } from "../render/modelSet";
import { MonsterRenderer, monsterLift, monsterScale, tableBackOff, tableMonsterScale } from "../render/monsters";
import { autoSlot } from "./auto-position";

const UID = "m";
const HANDS: readonly Hand[] = ["right", "left"];
/** The middle of the palm along the fingers, in centimetres of the old rig (`PALM` of `render/equipment.ts`). */
const PALM_CM = 6;
/** The game camera's field of view (`render/engine.ts`, vertical) and the editor camera's own: the "Party" view takes the game's, every other view the editor's. */
const GAME_FOV = 1.15;
const EDIT_FOV = 0.8;

interface HandState {
  item: string | null;
  rotation: Quaternion;
  /** Centimetres of the old rig, as saved. */
  position: Vector3;
  /** Centimetres, 40 is the old fit's size. */
  size: number;
  reference: boolean;
}
type States = Record<Hand, HandState>;
type Status = "saved" | "default" | "auto";

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const r4 = (n: number): number => Math.round(n * 10000) / 10000;
const r2 = (n: number): number => Math.round(n * 100) / 100;

/** The file as it is on disk; the preview file the renderer reads is this one with the monster in the editor replaced. */
let saved: MonsterGripFile = structuredClone(monsterGrips());
let monsterId = 0;
let states: States = emptyStates();
let baseline = "";
let status: Status = "default";
let activeHand: Hand = "right";
let mode: "move" | "rotate" | "off" = "move";
/**
 * What the gizmo works on: the item, in the world's axes or the hand joint's, or (1.3.7) "monster": the monster itself, so that it can be lined up by hand (to look at a grip from the side it is
 * meant to be seen from). The monster's place along the floor and its tilt are view settings (not saved); its turn about the vertical axis is saved with it (`turn`, 1.3.17).
 */
type Frame = "world" | "hand" | "monster";
const FRAMES: readonly Frame[] = ["world", "hand", "monster"];
let frame: Frame = "world";
/**
 * Where the user has put the monster on the floor (its holder's place along the floor and its turn, the world's axes); every monster that opens takes it over. The height is not part of it
 * (1.3.8): it belongs to the one monster, `liftNow`, and the next monster stands on its floor again (it sank into the floor with the height of the one before).
 */
const monsterPose = { position: Vector3.Zero(), rotation: Quaternion.Identity() };
/** The camera is set up for the first monster only: switching monsters keeps the view (the party view in particular), or no row of monsters could be checked from one place. */
let framed = false;
let pivot: "item" | "hand" = "item";
let order: number[] = [];
let monsters!: MonsterRenderer;
let monsterInfo!: Record<string, MonsterModelInfo>;
let staticInfo!: Record<string, StaticModelInfo>;
let scene!: Scene;
let camera!: ArcRotateCamera;
let busy = false;

function emptyStates(): States {
  const one = (): HandState => ({ item: null, rotation: Quaternion.Identity(), position: Vector3.Zero(), size: 40, reference: false });
  return { right: one(), left: one() };
}

function slotOf(s: HandState): GripSlot | null {
  if (s.item === null) return null;
  return { item: s.item, rotation: [r4(s.rotation.x), r4(s.rotation.y), r4(s.rotation.z), r4(s.rotation.w)], position: [r2(s.position.x), r2(s.position.y), r2(s.position.z)], size: r2(s.size), ...(s.reference ? { reference: true as const } : {}) };
}

function entryOf(st: States): MonsterGrips {
  return { right: slotOf(st.right), left: slotOf(st.left) };
}

/**
 * The size of the monster on the screen (1.3.7) and the one the table gives it (`tableMonsterScale`). The size is saved with the hands, only when it differs from the table's: a monster
 * the user did not resize keeps following the table.
 */
let scaleNow = 1;
let scaleTable = 1;
/**
 * How high the body stands over its floor (1.3.8), in units of the monster at scale 1 like the saved number (`MonsterGrips.lift`): relative to the floor of the place, so that the game's flat ground,
 * its 3D ground and the water's surface all take it. `baseY` is the height of the holder without it (the renderer's own stand on the editor's floor), measured after every build.
 */
let liftNow = 0;
let baseY = 0;
const SCALE_MIN = 0.1;
const SCALE_MAX = 8;
const LIFT_MAX = 10;
const r3 = (n: number): number => Math.round(n * 1000) / 1000;
/** How far the monster stands behind its cell: the depth of its place on the editor's floor (the party looks from +z). The side is only the view's and is not saved (the turn is, `turnNow`). */
const backNow = (): number => -monsterPose.position.z;
/** Puts the monster where a saved entry (or the table) has it: pushed back, in the middle sideways. */
function setBack(back: number): void {
  monsterPose.position.z = -back;
}
/** The monster's turn about the vertical axis in degrees (how far it looks away from the party, which stands at +z in the editor): the part of its pose that is saved. */
function turnNow(): number {
  const f = Vector3.Forward().applyRotationQuaternion(monsterPose.rotation);
  return Math.abs(f.x) + Math.abs(f.z) < 1e-6 ? 0 : (Math.atan2(f.x, f.z) * 180) / Math.PI;
}

/** What would be saved for the monster on the screen: the hands and, if resized or lifted, the size and the height over the floor. */
function entryNow(): MonsterGrips {
  return {
    ...entryOf(states),
    ...(Math.abs(scaleNow - scaleTable) > 0.0005 ? { scale: r3(scaleNow) } : {}),
    ...(Math.abs(liftNow) > 0.0005 ? { lift: r3(liftNow) } : {}),
    // (how far it stands back from its cell: the depth of the view's place, `-z` is away from the party; saved when it differs from the table's, 0 included)
    ...(Math.abs(backNow() - tableBackOff(monsterId)) > 0.0005 ? { back: r3(backNow()) } : {}),
    ...(Math.abs(turnNow()) > 0.005 ? { turn: r2(turnNow()) } : {}),
  };
}

const serialize = (): string => JSON.stringify(entryNow());
const isDirty = (): boolean => serialize() !== baseline;

function stateOf(slot: GripSlot | null): HandState {
  if (!slot) return { item: null, rotation: Quaternion.Identity(), position: Vector3.Zero(), size: 40, reference: false };
  return { item: slot.item ?? null, rotation: new Quaternion(...slot.rotation).normalize(), position: new Vector3(...slot.position), size: slot.size, reference: slot.reference === true };
}

/** The file the renderer reads while the editor works: what is on disk, with the unsaved state of the monster on the screen. */
function previewFile(): MonsterGripFile {
  return { version: 1, monsters: { ...saved.monsters, [String(monsterId)]: entryNow() } };
}

// ---------------------------------------------------------------- scene

const hit = (what: string): string => `m:${what}`;
const jointOf = (hand: Hand): TransformNode | null => {
  const side = hand === "right" ? "RightHand" : "LeftHand";
  return (scene.getNodeByName(hit(`mixamorig:${side}`)) ?? scene.getNodeByName(hit(side))) as TransformNode | null;
};
const unitOf = (joint: TransformNode): number => jointUnit(joint.name.includes("mixamorig:"));
const itemMeshes = (hand: Hand): AbstractMesh[] => {
  const joint = jointOf(hand);
  return joint ? scene.meshes.filter((m) => m.name.startsWith(hit(`${hand}:`)) && m.parent === joint) : [];
};

/** Writes the state of a hand into its item's meshes (every mesh of an item carries the same transform). */
function applyState(hand: Hand): void {
  const joint = jointOf(hand);
  const s = states[hand];
  if (!joint || s.item === null) return;
  const unit = unitOf(joint);
  for (const m of itemMeshes(hand)) {
    m.position.set(s.position.x * unit, s.position.y * unit, s.position.z * unit);
    m.rotationQuaternion = s.rotation.clone();
    m.scaling.setAll(s.size * unit);
  }
}

/** Reads the transform of a hand's item the way the renderer put it. */
function readState(hand: Hand, item: string | null): HandState {
  const s: HandState = { item, rotation: Quaternion.Identity(), position: Vector3.Zero(), size: 40, reference: false };
  const joint = jointOf(hand);
  const m = itemMeshes(hand)[0];
  if (!joint || !m || item === null) return s;
  const unit = unitOf(joint);
  s.rotation = (m.rotationQuaternion ?? Quaternion.Identity()).clone();
  s.position = m.position.scale(1 / unit);
  s.size = m.scaling.x / unit;
  return s;
}

/** Removes the monster and builds it again from the preview file: after a change of item (the renderer chooses its meshes when it is built), a reset or a clip-less start. */
async function rebuild(): Promise<void> {
  const prev = currentClip();
  setMonsterGrips(previewFile());
  await addMonster(monsterId);
  if (prev) selectClip(prev.name, prev.paused, prev.progress);
  fillClips();
}

const monsterHolder = (): TransformNode | null => scene.getTransformNodeByName(`monster:${UID}`);

/** Puts the user's pose on the monster that is on the screen (a fresh holder stands at the origin, facing +z). */
function applyMonsterPose(): void {
  const holder = monsterHolder();
  if (!holder) return;
  // (along the floor only: the height is the renderer's stand plus this monster's lift)
  holder.position.x = monsterPose.position.x;
  holder.position.z = monsterPose.position.z;
  holder.rotationQuaternion = monsterPose.rotation.clone();
}

/** Builds the monster again (a new one, another one, or a new item in its hand) and keeps it where the user put it. */
async function addMonster(id: number): Promise<void> {
  monsters.clear();
  monsters.keepBowDrawn = true;
  // a sea monster stands at the height the game gives it (`monsterWorld`: the water's surface, which the editor draws at 0)
  await monsters.add(UID, id, 0, floorKind(id) === "water" ? WATER_HEIGHT : 0, 0);
  const holder = monsterHolder();
  if (holder) baseY = holder.position.y - monsterLift(id, monsterScale(id, monsterInfo[String(id)]?.scale ?? 1));
  applyMonsterPose();
  bodyMid = null;
}

/**
 * The floor the monster stands on in the editor (1.3.8): the dungeon's for everything that walks, the spaceship's for the robots, the water's for the sea monsters, as the textures of
 * the game's own places (`INTERIOR_THEMES`, `tex/tex_water`). Its surface is at 0 for all of them; the saved height is relative to it.
 */
type FloorKind = "dungeon" | "cyber" | "water";
function floorKind(id: number): FloorKind {
  const def = MONSTERS[id];
  return def?.terrain === "water" ? "water" : isRobot(id) ? "cyber" : "dungeon";
}
const FLOOR_NAME: Record<FloorKind, string> = { dungeon: "Dungeon", cyber: "Raumschiff", water: "Wasser" };
/** An odd number of cells wide, so that the origin, where the monster stands, is the middle of a cell and not a joint between four, as in the game (a monster stands in the middle of its cell). */
const FLOOR_SIZE = CELL_SIZE * 5;
let floorMaterial!: StandardMaterial;
let textures!: TextureCache;
/** Puts the floor of the monster's kind under it. */
function setFloor(id: number): void {
  const kind = floorKind(id);
  const theme = INTERIOR_THEMES[kind === "cyber" ? "cyber" : "dungeon"]!;
  const file = kind === "water" ? "tex/tex_water.webp" : `tex/${theme.floor}.webp`;
  const tex = textures.get(file);
  // one cell (CELL_SIZE) of the game shows the picture once (the water's picture runs over two cells)
  const repeat = kind === "water" ? FLOOR_SIZE / (CELL_SIZE * 2) : FLOOR_SIZE / CELL_SIZE;
  tex.uScale = repeat;
  tex.vScale = repeat;
  floorMaterial.diffuseTexture = tex;
  floorMaterial.diffuseColor = kind === "water" ? new Color3(0.6, 0.78, 0.95) : Color3.FromHexString(theme.ambient);
  $("floor-kind").textContent = `Boden: ${FLOOR_NAME[kind]}`;
}

/** The height of the monster's middle, where its gizmo sits (the feet are under the ground plane's reach and hide it); measured when it is first needed. */
let bodyMid: number | null = null;

/**
 * The view the party has of a monster in the game (1.3.6): the eye at `EYE_HEIGHT` over the floor, looking level at the monster from the next cell (`CELL_SIZE` away) with the game camera's field of view.
 * The way to judge a grip as the player sees it: the item's size and the hand's place at the real distance and height.
 */
function partyView(): void {
  camera.target = new Vector3(0, EYE_HEIGHT, 0);
  camera.alpha = Math.PI / 2;
  camera.beta = Math.PI / 2;
  camera.radius = CELL_SIZE;
  camera.fov = GAME_FOV;
}

/**
 * The "Party" switch (1.3.8): on, the view is the party's and fixed (no mouse, wheel or cursor key moves it, so a row of monsters is judged from one place); off, the camera is free again. Choosing any
 * other view turns it off.
 */
let partyLocked = false;
let viewCanvas!: HTMLCanvasElement;
function setParty(on: boolean): void {
  if (on === partyLocked) {
    $<HTMLInputElement>("party").checked = on;
    return;
  }
  partyLocked = on;
  $<HTMLInputElement>("party").checked = on;
  if (on) {
    partyView();
    camera.detachControl();
  } else {
    camera.fov = EDIT_FOV;
    camera.attachControl(viewCanvas, true);
  }
}

/** The drawn body's height and the height of its middle over the holder's origin, items left out (the registry's bounds are in the model's own units: the old skeletons' are a hundredth of what they show). */
function bodyExtent(): { height: number; mid: number } {
  const holder = monsterHolder();
  // (measured with the holder upright at the origin: a pose the user gave it would shift the numbers)
  const keep = holder ? { p: holder.position.clone(), q: holder.rotationQuaternion?.clone() ?? null } : null;
  if (holder && keep) {
    holder.position.setAll(0);
    holder.rotationQuaternion = Quaternion.Identity();
  }
  const box = holder?.getHierarchyBoundingVectors(true, (m) => !m.name.startsWith(hit("left:")) && !m.name.startsWith(hit("right:")));
  if (holder && keep) {
    holder.position.copyFrom(keep.p);
    holder.rotationQuaternion = keep.q;
  }
  const ok = box !== undefined && box.max.y - box.min.y > 0.2;
  return ok ? { height: box.max.y - box.min.y, mid: (box.min.y + box.max.y) / 2 } : { height: 1.8, mid: 0.9 };
}

function frameCamera(): void {
  const { height, mid } = bodyExtent();
  camera.target = new Vector3(0, mid, 0);
  camera.radius = Math.max(3, height * 2.4);
}

// ---------------------------------------------------------------- animation

const clipGroups = (): AnimationGroup[] => scene.animationGroups.filter((g) => g.name.startsWith(`${UID}:`));
const clipName = (g: AnimationGroup): string => g.name.slice(UID.length + 1);

function currentClip(): { name: string; paused: boolean; progress: number } | null {
  const g = clipGroups().find((x) => x.isStarted) ?? clipGroups().find((x) => x.isPlaying);
  if (!g) return null;
  return { name: clipName(g), paused: !g.isPlaying, progress: progressOf(g) };
}

function progressOf(g: AnimationGroup): number {
  const frame = g.animatables[0]?.masterFrame ?? g.from;
  return g.to > g.from ? Math.min(1, Math.max(0, (frame - g.from) / (g.to - g.from))) : 0;
}

function selectClip(name: string, paused = false, progress = 0): void {
  const groups = clipGroups();
  for (const g of groups) g.stop();
  const g = groups.find((x) => clipName(x) === name);
  if (!g) return;
  g.start(true, 1);
  if (paused || progress > 0) {
    g.goToFrame(g.from + progress * (g.to - g.from));
    if (paused) g.pause();
  }
  $<HTMLSelectElement>("clip").value = name;
  $("play").textContent = paused ? "Abspielen" : "Pause";
}

function fillClips(): void {
  const sel = $<HTMLSelectElement>("clip");
  const groups = clipGroups();
  sel.innerHTML = groups.map((g) => `<option value="${clipName(g)}">${clipName(g)}</option>`).join("");
  const playing = groups.find((g) => g.isPlaying);
  if (playing) sel.value = clipName(playing);
}

function togglePlay(): void {
  const g = clipGroups().find((x) => x.isStarted);
  if (!g) return;
  if (g.isPlaying) {
    g.pause();
    $("play").textContent = "Abspielen";
  } else {
    g.play(true);
    $("play").textContent = "Pause";
  }
}

// ---------------------------------------------------------------- gizmos

let proxy!: TransformNode;
let posGizmo!: PositionGizmo;
let rotGizmo!: RotationGizmo;
interface Drag {
  kind: "move" | "rotate";
  /** What the drag works on: the item in `hand`, or the monster's holder (`item` is then the holder's world matrix). */
  target: "item" | "monster";
  hand: Hand;
  item: Matrix;
  joint: Matrix;
  start: Vector3;
  startRot: Quaternion;
  pivot: Vector3;
  resume: boolean;
}
let drag: Drag | null = null;

/** The joint's axes as a right-handed turn (a mirrored joint has a left-handed frame: one axis is flipped back). */
function jointFrame(joint: TransformNode): Quaternion {
  const m = joint.computeWorldMatrix(true);
  const x = m.getRow(0)!.toVector3().normalize();
  const y = m.getRow(1)!.toVector3().normalize();
  const z = m.getRow(2)!.toVector3().normalize();
  if (Vector3.Dot(Vector3.Cross(x, y), z) < 0) x.scaleInPlace(-1);
  const out = Matrix.Identity();
  Matrix.FromXYZAxesToRef(x, y, z, out);
  return Quaternion.FromRotationMatrix(out);
}

function syncProxy(): void {
  const joint = jointOf(activeHand);
  const m = itemMeshes(activeHand)[0];
  const holder = monsterHolder();
  const onMonster = frame === "monster";
  // ("Monster" axes: the gizmo works on the monster itself, whatever it holds)
  const attach = mode === "off" ? null : onMonster ? (holder ? proxy : null) : joint && m && states[activeHand].item !== null ? proxy : null;
  posGizmo.attachedNode = mode === "move" ? attach : null;
  rotGizmo.attachedNode = mode === "rotate" ? attach : null;
  if (!attach) return;
  if (onMonster && holder) {
    bodyMid ??= bodyExtent().mid;
    // (in the middle of the body, so that the arrows are not inside the floor; the turn is about the holder's origin, `beginDrag`)
    proxy.position.copyFrom(holder.position).addInPlace(new Vector3(0, bodyMid, 0));
    proxy.rotationQuaternion!.copyFrom(Quaternion.Identity());
  } else if (joint && m) {
    proxy.position.copyFrom(m.computeWorldMatrix(true).getTranslation());
    proxy.rotationQuaternion!.copyFrom(frame === "hand" ? jointFrame(joint) : Quaternion.Identity());
  }
}

function beginDrag(kind: "move" | "rotate"): void {
  const onMonster = frame === "monster";
  const holder = monsterHolder();
  const joint = jointOf(activeHand);
  const m = onMonster ? holder : itemMeshes(activeHand)[0];
  if (!m || (!onMonster && !joint)) return;
  const itemWorld = m.computeWorldMatrix(true).clone();
  const jointWorld = joint ? joint.computeWorldMatrix(true).clone() : Matrix.Identity();
  const unit = joint ? unitOf(joint) : 1;
  // the animation stands still while the item is moved, or the hand would run away from under the drag (the monster's own drag leaves it running)
  const playing = onMonster ? undefined : clipGroups().find((g) => g.isPlaying);
  playing?.pause();
  drag = {
    kind,
    target: onMonster ? "monster" : "item",
    hand: activeHand,
    item: itemWorld,
    joint: jointWorld,
    start: proxy.position.clone(),
    startRot: proxy.rotationQuaternion!.clone(),
    pivot: onMonster || pivot === "item" ? itemWorld.getTranslation() : Vector3.TransformCoordinates(new Vector3(0, PALM_CM * unit, 0), jointWorld),
    resume: playing !== undefined,
  };
}

function endDrag(): void {
  if (drag?.resume) clipGroups().find((g) => g.isStarted)?.play(true);
  drag = null;
  refreshStatus();
  refreshMonsterReset();
}

function refreshMonsterReset(): void {
  $<HTMLButtonElement>("monster-reset").disabled = Math.hypot(monsterPose.position.x, monsterPose.position.z + tableBackOff(monsterId)) < 1e-4 && Quaternion.Dot(monsterPose.rotation, Quaternion.Identity()) > 0.999999 && Math.abs(liftNow) < 0.0005;
}

/** Moves the item's world matrix by what the gizmo did to the proxy since the drag began, and stores it in the joint's frame. */
function applyDrag(d: Drag): void {
  let world = d.item.clone();
  if (d.kind === "move") {
    const t = proxy.position.subtract(d.start);
    world = world.multiply(Matrix.Translation(t.x, t.y, t.z));
  } else {
    const r0 = new Matrix();
    const r1 = new Matrix();
    d.startRot.toRotationMatrix(r0);
    proxy.rotationQuaternion!.toRotationMatrix(r1);
    const delta = Matrix.Invert(r0).multiply(r1);
    const p = d.pivot;
    world = world.multiply(Matrix.Translation(-p.x, -p.y, -p.z)).multiply(delta).multiply(Matrix.Translation(p.x, p.y, p.z));
  }
  if (d.target === "monster") {
    // the holder has no parent: its world matrix is its own; the scale stays as the renderer set it
    const holder = monsterHolder();
    if (!holder) return;
    const pos = new Vector3();
    const q = new Quaternion();
    world.decompose(new Vector3(), q, pos);
    // (along the floor it is the view's pose; the height is this monster's lift over its floor)
    monsterPose.position.set(pos.x, 0, pos.z);
    monsterPose.rotation.copyFrom(q.normalize());
    applyMonsterPose();
    holder.position.y = pos.y;
    liftNow = Math.min(LIFT_MAX, Math.max(-LIFT_MAX, (pos.y - baseY) / scaleNow));
    fillLift();
    return;
  }
  const local = world.multiply(Matrix.Invert(d.joint));
  const q = new Quaternion();
  const pos = new Vector3();
  local.decompose(new Vector3(), q, pos);
  const joint = jointOf(d.hand);
  if (!joint) return;
  const unit = unitOf(joint);
  const s = states[d.hand];
  s.rotation = q.normalize();
  s.position = pos.scale(1 / unit);
  applyState(d.hand);
  fillNumbers();
}

// ---------------------------------------------------------------- panel

const msg = (text: string, error = false): void => {
  const el = $("msg");
  el.textContent = text;
  el.className = error ? "err" : "";
};

/** Sets the size of the monster on the screen (its holder; the items in its hands grow with it). */
function setMonsterSize(v: number, fromRange: boolean): void {
  scaleNow = Math.min(SCALE_MAX, Math.max(SCALE_MIN, v));
  monsterHolder()?.scaling.setAll(scaleNow);
  fillScale(fromRange);
  fillLift();
  refreshStatus();
  // a static model's feet are placed for the size it is built at (and the lift is relative to the size): once the hand has stopped, it is built again at the new one
  window.clearTimeout(rebuildTimer);
  rebuildTimer = window.setTimeout(() => {
    if (!busy && !drag) void rebuild();
  }, 300);
}
let rebuildTimer = 0;

/** Sets the height over the floor in metres at the size on the screen (the number field); the saved number is relative to the size. */
function setLift(metres: number): void {
  liftNow = Math.min(LIFT_MAX, Math.max(-LIFT_MAX, metres / scaleNow));
  const holder = monsterHolder();
  if (holder) holder.position.y = baseY + liftNow * scaleNow;
  bodyMid = null;
  fillLift();
  refreshStatus();
  refreshMonsterReset();
}

function fillLift(): void {
  const num = $<HTMLInputElement>("mlift-n");
  if (document.activeElement !== num) num.value = String(r3(liftNow * scaleNow));
  $<HTMLButtonElement>("mlift-zero").disabled = Math.abs(liftNow) < 0.0005;
  $("mlift-hint").textContent = `${r3(liftNow * scaleNow)} m über dem Boden (minus: im Boden)`;
}

function fillScale(keepRange = false): void {
  const range = $<HTMLInputElement>("mscale");
  const num = $<HTMLInputElement>("mscale-n");
  if (!keepRange) range.value = String(r3(scaleNow));
  if (document.activeElement !== num) num.value = String(r3(scaleNow));
  $<HTMLButtonElement>("mscale-table").disabled = Math.abs(scaleNow - scaleTable) <= 0.0005;
  $("mscale-hint").textContent = `Tabelle: ${r3(scaleTable)}${Math.abs(scaleNow - scaleTable) > 0.0005 ? ` · geändert (${scaleNow > scaleTable ? "+" : ""}${Math.round((scaleNow / scaleTable - 1) * 100)} %)` : ""}`;
}

function fillNumbers(): void {
  const s = states[activeHand];
  const e = s.rotation.toEulerAngles();
  const set = (id: string, v: number): void => {
    const el = $<HTMLInputElement>(id);
    if (document.activeElement !== el) el.value = String(r2(v));
  };
  set("px", s.position.x);
  set("py", s.position.y);
  set("pz", s.position.z);
  set("rx", (e.x * 180) / Math.PI);
  set("ry", (e.y * 180) / Math.PI);
  set("rz", (e.z * 180) / Math.PI);
  $<HTMLInputElement>("size").value = String(s.size);
  set("size-n", s.size);
  refreshStatus();
}

function refreshStatus(): void {
  const badge = $("badge");
  const dirty = isDirty();
  badge.textContent = dirty ? "ungespeichert" : status === "saved" ? "gespeichert" : status === "auto" ? "automatisch (nicht gespeichert)" : "Standard (nicht gespeichert)";
  badge.className = dirty ? "dirty" : status === "saved" ? "saved" : status === "auto" ? "auto" : "";
}

function fillPanel(): void {
  const idx = order.indexOf(monsterId);
  $("who").textContent = `${MONSTERS[monsterId]?.name ?? "?"} (${monsterId})`;
  $("count").textContent = `${idx + 1} / ${order.length}`;
  $<HTMLSelectElement>("pick").value = String(monsterId);
  for (const h of HANDS) $(`hand-${h}`).className = h === activeHand ? "on" : "";
  const s = states[activeHand];
  const joint = jointOf(activeHand);
  $<HTMLSelectElement>("item").value = s.item ?? "";
  $<HTMLInputElement>("reference").checked = s.reference;
  const enabled = joint !== null && s.item !== null;
  for (const id of ["size", "size-n", "px", "py", "pz", "rx", "ry", "rz", "reference", "auto"]) $<HTMLInputElement>(id).disabled = !enabled && id !== "auto";
  $<HTMLButtonElement>("auto").disabled = !joint || s.item === null;
  $<HTMLSelectElement>("item").disabled = !joint;
  // (with the "Monster" axes the gizmo moves the monster: the pivot of an item does not apply, and the pose can be put back)
  for (const id of ["pivot-item", "pivot-hand"]) $<HTMLButtonElement>(id).disabled = frame === "monster";
  refreshMonsterReset();
  for (const [id, on] of [["mode-move", mode === "move"], ["mode-rotate", mode === "rotate"], ["mode-off", mode === "off"], ["frame-world", frame === "world"], ["frame-hand", frame === "hand"], ["frame-monster", frame === "monster"], ["pivot-item", pivot === "item"], ["pivot-hand", pivot === "hand"]] as const) $(id).className = on ? "on" : "";
  fillScale();
  fillLift();
  fillNumbers();
  fillEquipment();
}

function itemLabel(key: string): string {
  return key.replace(/^wpn_/, "").replace(/_/g, " ");
}

function fillItems(): void {
  const keys = EQUIPMENT_MODELS.filter((k) => staticInfo[k]).sort((a, b) => itemLabel(a).localeCompare(itemLabel(b)));
  $<HTMLSelectElement>("item").innerHTML = `<option value="">(keins)</option>` + keys.map((k) => `<option value="${k}">${itemLabel(k)}</option>`).join("");
}

// ---------------------------------------------------------------- opening a monster

/** The old game's fit for an item in a hand, as a starting grip when the user puts a new item there. */
function fitSlot(hand: Hand, item: string): HandState {
  const t = handTransform(hand, GRIP_Y[item] ?? 0, GRIP_TWEAK[item]);
  return { item, rotation: t.rotation.clone(), position: new Vector3(t.position.x, t.position.y, t.position.z), size: t.scale, reference: false };
}

async function open(id: number, how: "saved" | "standard" = "saved"): Promise<void> {
  busy = true;
  try {
    // (the turn and the place a monster was given are its own: the next one, and the same one opened again, stands as the game puts it, facing +z in the middle of its cell, 1.3.7)
    if (id !== monsterId || how === "standard") {
      monsterPose.position.setAll(0);
      monsterPose.rotation.copyFrom(Quaternion.Identity());
    }
    monsterId = id;
    const entry = how === "saved" ? saved.monsters[String(id)] : undefined;
    // (a monster stands as far back as the game draws it: the saved number, else the table's; the editor does not run the renderer's own push)
    setBack(entry?.back ?? tableBackOff(id));
    // (1.3.17: the turn away from the party is saved with the monster, so it comes back with it, in the editor and in the game; a tilt is only the view's)
    monsterPose.rotation.copyFrom(Quaternion.RotationAxis(Vector3.Up(), ((entry?.turn ?? 0) * Math.PI) / 180));
    status = entry ? "saved" : "default";
    // what the renderer shows without the editor's entry (the old fit) or with it
    const shown = entry ? saved : { version: 1 as const, monsters: Object.fromEntries(Object.entries(saved.monsters).filter(([k]) => k !== String(id))) };
    setMonsterGrips(shown);
    setFloor(id);
    await addMonster(id);
    const next = emptyStates();
    for (const h of HANDS) {
      const item = monsters.heldItem(id, h);
      next[h] = readState(h, item);
      const slot = entry?.[h];
      if (slot) next[h].reference = slot.reference === true;
    }
    states = next;
    scaleTable = tableMonsterScale(id, monsterInfo[String(id)]?.scale ?? 1);
    scaleNow = entry?.scale ?? scaleTable;
    liftNow = entry?.lift ?? 0;
    if (!entry && how === "saved") {
      // no saved grip: the rules and the reference examples place the items (the old fit stays where they have nothing to say; "Standard" shows it as it is)
      for (const h of HANDS) {
        const joint = jointOf(h);
        const item = states[h].item;
        if (!joint || item === null) continue;
        const slot = await autoSlot({ defId: id, hand: h, item, mixamo: joint.name.includes("mixamorig:"), saved });
        if (slot) {
          states[h] = stateOf(slot);
          status = "auto";
        }
      }
      if (status === "auto") await rebuild();
    }
    baseline = serialize();
    if (!activeJoint()) activeHand = HANDS.find((h) => jointOf(h)) ?? "right";
    // (the first monster sets the camera up; after that the view stays, whichever monster comes)
    if (!framed) {
      frameCamera();
      framed = true;
    }
    fillClips();
    fillPanel();
    msg(monsterInfo[String(id)]?.animated ? "" : "Dieses Modell hat kein Skelett: es kann nichts halten.");
  } finally {
    busy = false;
  }
}

const activeJoint = (): TransformNode | null => jointOf(activeHand);

async function go(id: number, force = false): Promise<void> {
  if (busy || (id === monsterId && !force)) return;
  if (!(await guard())) {
    $<HTMLSelectElement>("pick").value = String(monsterId);
    return;
  }
  await open(id);
}

function step(delta: number): void {
  const idx = order.indexOf(monsterId);
  void go(order[(idx + delta + order.length) % order.length]!);
}

// ---------------------------------------------------------------- saving

async function post(entry: MonsterGrips | null): Promise<boolean> {
  try {
    const res = await fetch("/__grips", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: monsterId, entry }) });
    const body = (await res.json()) as { ok: boolean; file?: MonsterGripFile; error?: string };
    if (!res.ok || !body.ok || !body.file) throw new Error(body.error ?? `HTTP ${res.status}`);
    saved = body.file;
    return true;
  } catch (e) {
    msg(`Speichern fehlgeschlagen: ${(e as Error).message}`, true);
    return false;
  }
}

async function save(): Promise<boolean> {
  if (busy) return false;
  if (!(await post(entryNow()))) return false;
  baseline = serialize();
  status = "saved";
  refreshStatus();
  msg(`Gespeichert: ${MONSTERS[monsterId]?.name} (${monsterId}) in src/data/monster-grips.json`);
  return true;
}

async function clearEntry(): Promise<void> {
  if (busy || !saved.monsters[String(monsterId)]) {
    msg("Für dieses Monster ist nichts gespeichert.");
    return;
  }
  if (!(await post(null))) return;
  msg("Gespeicherter Eintrag gelöscht.");
  await open(monsterId);
}

/** Asks what to do with unsaved changes; false means the user stays. */
async function guard(): Promise<boolean> {
  if (!isDirty()) return true;
  const choice = await ask(`Die Änderungen an „${MONSTERS[monsterId]?.name}“ sind nicht gespeichert.`);
  if (choice === "cancel") return false;
  if (choice === "save") return await save();
  return true;
}

function ask(text: string): Promise<"save" | "discard" | "cancel"> {
  $("dialog-text").textContent = text;
  $("dialog").classList.add("open");
  return new Promise((resolve) => {
    const done = (v: "save" | "discard" | "cancel"): void => {
      $("dialog").classList.remove("open");
      for (const [id, fn] of handlers) $(id).removeEventListener("click", fn);
      resolve(v);
    };
    const handlers: [string, () => void][] = [
      ["d-save", () => done("save")],
      ["d-discard", () => done("discard")],
      ["d-cancel", () => done("cancel")],
    ];
    for (const [id, fn] of handlers) $(id).addEventListener("click", fn);
  });
}

// ---------------------------------------------------------------- equipment

type EquipmentJob = "upload" | "rename" | "delete";
let job: { mode: EquipmentJob; key: string | null } = { mode: "upload", key: null };

const ownItem = (key: string | null): key is string => key !== null && key in PACK_EQUIPMENT;
/** The key the server makes of a name (`Wand 1` is `wpn_wand_1`; `tools/dev/equipment-route.ts` does the same). */
const idOf = (name: string): string => name.trim().toLowerCase().replace(/^wpn_/, "").replace(/[\s-]+/g, "_");

function fillEquipment(): void {
  const key = states[activeHand].item;
  const own = ownItem(key);
  $<HTMLButtonElement>("eq-rename").disabled = !own;
  $<HTMLButtonElement>("eq-delete").disabled = !own;
  $("eq-info").textContent = key === null ? "In dieser Hand liegt kein Item." : own ? `${itemLabel(key)} ist ein eigenes Item: umbenennen und löschen gehen.` : `${itemLabel(key)} ist fest eingebaut: umbenennen und löschen gehen nicht.`;
}

/** The kind of item that a file name suggests. */
function guessKind(name: string): string {
  const table: [RegExp, string][] = [[/shield/, "shield"], [/rifle|musket|carbine|gun/, "rifle"], [/bow/, "bow"], [/axe/, "axe"], [/hammer|mace/, "hammer"], [/scythe/, "scythe"], [/wand|staff|stick|rod/, "staff"], [/sword|blade|dagger|knife|saber|sabre/, "blade"]];
  return table.find(([re]) => re.test(name.toLowerCase()))?.[1] ?? "blade";
}

/** The monsters whose saved grips name an item. */
function usersOf(key: string): string[] {
  return Object.entries(saved.monsters)
    .filter(([, hands]) => HANDS.some((h) => hands[h]?.item === key))
    .map(([id]) => `${MONSTERS[Number(id)]?.name ?? "?"} (${id})`);
}

async function openEquipment(mode: EquipmentJob): Promise<void> {
  const key = states[activeHand].item;
  if (busy || (mode !== "upload" && !ownItem(key))) return;
  // the page reloads when the job is done: what is not saved would be lost
  if (!(await guard())) return;
  job = { mode, key };
  const show = (id: string, on: boolean): void => {
    $(id).style.display = on ? "" : "none";
  };
  show("eq-upload-fields", mode === "upload");
  show("eq-name-row", mode !== "delete");
  $("eq-error").textContent = "";
  $<HTMLInputElement>("eq-file").value = "";
  if (mode === "upload") {
    $("eq-title").textContent = "Equipment hochladen";
    $("eq-text").textContent = "Das Modell kommt nach Fantastic Islands (tools/assets/sources-packs/fantastic/models) und wird gebaut. Gibt es den Namen schon als eigenes Item, ersetzt die Datei dessen Modell; die Griffe bleiben.";
    $<HTMLInputElement>("eq-name").value = "";
  } else if (mode === "rename") {
    $("eq-title").textContent = "Equipment umbenennen";
    $("eq-text").textContent = `Neuer Name für ${itemLabel(key!)}. Die gespeicherten Griffe, die es nennen, ziehen mit um.`;
    $<HTMLInputElement>("eq-name").value = idOf(key!);
  } else {
    const users = usersOf(key!);
    $("eq-title").textContent = "Equipment löschen";
    $("eq-text").textContent = `${itemLabel(key!)} samt Quelldatei und gebautem Modell löschen?${users.length ? ` Die gespeicherten Griffe dieses Items bei ${users.join(", ")} werden entfernt (die Hand hält danach wieder, was sie immer hielt).` : ""}`;
  }
  $("eq-ok").textContent = mode === "upload" ? "Hochladen" : mode === "rename" ? "Umbenennen" : "Löschen";
  $("eq-dialog").classList.add("open");
  $(mode === "upload" ? "eq-file" : "eq-name").focus();
}

async function submitEquipment(): Promise<void> {
  const fail = (text: string): void => {
    $("eq-error").textContent = text;
  };
  const value = (id: string): string => $<HTMLInputElement>(id).value;
  const name = value("eq-name").trim();
  let request: () => Promise<Response>;
  let item: string | null = null;
  if (job.mode === "upload") {
    const file = $<HTMLInputElement>("eq-file").files?.[0];
    if (!file) return fail("Bitte eine .glb-Datei wählen.");
    if (!/\.glb$/i.test(file.name)) return fail("Es geht nur .glb (binäres glTF).");
    if (!idOf(name)) return fail("Bitte einen Namen eingeben.");
    const key = `wpn_${idOf(name)}`;
    item = key;
    const query = new URLSearchParams({ op: "upload", name, kind: value("eq-kind"), length: value("eq-length"), rx: value("eq-rx"), ry: value("eq-ry"), rz: value("eq-rz"), ...(ownItem(key) ? { replace: "1" } : {}) });
    request = () => fetch(`/__equipment?${query}`, { method: "POST", body: file });
  } else if (job.mode === "rename") {
    if (!idOf(name)) return fail("Bitte einen Namen eingeben.");
    item = `wpn_${idOf(name)}`;
    request = () => fetch("/__equipment", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "rename", key: job.key, to: name }) });
  } else {
    request = () => fetch("/__equipment", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "delete", key: job.key }) });
  }
  $("working").classList.add("open");
  try {
    const res = await request();
    const body = (await res.json()) as { ok: boolean; error?: string };
    if (!res.ok || !body.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
    // the server has rewritten the lists, the pack and the grips: the page starts again from them (changes that were not saved were dealt with before the dialog)
    baseline = serialize();
    location.href = `${location.pathname}?monster=${monsterId}&hand=${activeHand}${item ? `&item=${item}` : ""}`;
  } catch (e) {
    $("working").classList.remove("open");
    fail((e as Error).message);
  }
}

function wireEquipment(): void {
  $("eq-upload").addEventListener("click", () => void openEquipment("upload"));
  $("eq-rename").addEventListener("click", () => void openEquipment("rename"));
  $("eq-delete").addEventListener("click", () => void openEquipment("delete"));
  $("eq-cancel").addEventListener("click", () => $("eq-dialog").classList.remove("open"));
  $("eq-ok").addEventListener("click", () => void submitEquipment());
  $("eq-name").addEventListener("keydown", (e) => {
    if (e.key === "Enter") void submitEquipment();
  });
  // a file brings its name and a guess of its kind
  $("eq-file").addEventListener("change", () => {
    const file = $<HTMLInputElement>("eq-file").files?.[0];
    if (!file) return;
    const name = idOf(file.name.replace(/\.glb$/i, ""));
    if (!$<HTMLInputElement>("eq-name").value) $<HTMLInputElement>("eq-name").value = name;
    $<HTMLSelectElement>("eq-kind").value = PACK_EQUIPMENT[`wpn_${idOf($<HTMLInputElement>("eq-name").value)}`]?.kind ?? guessKind(name);
  });
}

// ---------------------------------------------------------------- start

async function main(): Promise<void> {
  await initPack("fantastic");
  applyMonsterNames(packMonsterNames());
  const canvas = $<HTMLCanvasElement>("view");
  viewCanvas = canvas;
  const renderer = createRenderer(canvas);
  scene = renderer.scene;
  // the game skips the picking of pointer moves; the gizmos need it to know which arrow the mouse is over
  scene.skipPointerMovePicking = false;
  renderer.setAtmosphere({ fogColor: "#23252d", fogDensity: 0, light: 1, ambient: "#ffffff", underground: false, torch: { intensity: 0, range: 10 } });
  scene.fogMode = Scene.FOGMODE_NONE;
  camera = new ArcRotateCamera("edit-camera", Math.PI / 2, Math.PI / 2.2, 5, new Vector3(0, 1, 0), scene);
  camera.minZ = 0.05;
  camera.wheelPrecision = 60;
  camera.lowerRadiusLimit = 0.4;
  camera.attachControl(canvas, true);
  scene.activeCamera = camera;
  const ground = CreateGround("edit-ground", { width: FLOOR_SIZE, height: FLOOR_SIZE }, scene);
  const gm = new StandardMaterial("edit-ground", scene);
  gm.diffuseColor = new Color3(0.2, 0.21, 0.25);
  gm.specularColor = Color3.Black();
  ground.material = gm;
  floorMaterial = gm;
  textures = new TextureCache(scene);
  ground.isPickable = false;

  [staticInfo, monsterInfo] = await Promise.all([fetchMergedJson<Record<string, StaticModelInfo>>(registryFile("static")), fetchMergedJson<Record<string, MonsterModelInfo>>(registryFile("monsters"))]);
  monsters = new MonsterRenderer(scene, monsterInfo, staticInfo);
  // (1.3.7: every monster of the version, also the static ones: they hold nothing, but their size can be set)
  order = monsterIdsOf("fantastic").filter((id) => monsterInfo[String(id)] !== undefined).sort((a, b) => MONSTERS[a]!.name.localeCompare(MONSTERS[b]!.name));
  $<HTMLSelectElement>("pick").innerHTML = order.map((id) => `<option value="${id}">${MONSTERS[id]!.name} (${id})</option>`).join("");
  fillItems();

  proxy = new TransformNode("gizmo-proxy", scene);
  proxy.rotationQuaternion = Quaternion.Identity();
  const layer = new UtilityLayerRenderer(scene);
  posGizmo = new PositionGizmo(layer);
  rotGizmo = new RotationGizmo(layer);
  for (const g of [posGizmo, rotGizmo]) g.scaleRatio = 1.4;
  posGizmo.onDragStartObservable.add(() => beginDrag("move"));
  posGizmo.onDragEndObservable.add(endDrag);
  rotGizmo.onDragStartObservable.add(() => beginDrag("rotate"));
  rotGizmo.onDragEndObservable.add(endDrag);
  scene.onBeforeRenderObservable.add(() => {
    // (the proxy carries the frame's turn: the gizmo only follows it when the axes are not the world's)
    posGizmo.updateGizmoRotationToMatchAttachedMesh = frame !== "world";
    rotGizmo.updateGizmoRotationToMatchAttachedMesh = frame !== "world";
    if (drag) applyDrag(drag);
    else syncProxy();
    const g = clipGroups().find((x) => x.isPlaying);
    if (g && document.activeElement !== $("scrub")) $<HTMLInputElement>("scrub").value = String(progressOf(g));
  });
  renderer.engine.runRenderLoop(() => scene.render());

  wire();
  const params = new URLSearchParams(location.search);
  const first = Number(params.get("monster"));
  // (after an equipment job the page reloads with the item in the hand it was in)
  if (params.get("hand") === "left" || params.get("hand") === "right") activeHand = params.get("hand") as Hand;
  await open(order.includes(first) ? first : order[0]!);
  const wanted = params.get("item");
  // (a saved grip that names the item has put it there already: a rename keeps the grip, and the page must not count as changed)
  if (wanted && EQUIPMENT_MODELS.includes(wanted) && staticInfo[wanted] && states[activeHand].item !== wanted) await chooseItem(activeHand, wanted);
  // for checks that run the editor from a script
  (window as unknown as { __grip: unknown }).__grip = {
    get states() {
      return states;
    },
    scene,
    camera,
    monsters,
    open: (id: number) => go(id, true),
    selectItem: (hand: Hand, item: string | null) => chooseItem(hand, item),
    proxy,
    gizmos: { pos: posGizmo, rot: rotGizmo },
    applyDrag: (kind: "move" | "rotate", fn: () => void) => {
      beginDrag(kind);
      fn();
      applyDrag(drag!);
      drag = null;
    },
  };
}

async function chooseItem(hand: Hand, item: string | null): Promise<void> {
  if (busy || !jointOf(hand)) return;
  busy = true;
  try {
    states[hand] = item === null ? stateOf(null) : fitSlot(hand, item);
    if (item !== null) {
      const joint = jointOf(hand);
      const slot = await autoSlot({ defId: monsterId, hand, item, mixamo: joint?.name.includes("mixamorig:") ?? false, saved });
      if (slot) states[hand] = stateOf(slot);
    }
    await rebuild();
    fillPanel();
  } finally {
    busy = false;
  }
}

function wire(): void {
  $("prev").addEventListener("click", () => step(-1));
  $("next").addEventListener("click", () => step(1));
  $("pick").addEventListener("change", (e) => void go(Number((e.target as HTMLSelectElement).value)));
  for (const h of HANDS)
    $(`hand-${h}`).addEventListener("click", () => {
      activeHand = h;
      fillPanel();
    });
  $("item").addEventListener("change", (e) => void chooseItem(activeHand, (e.target as HTMLSelectElement).value || null));
  $("mscale").addEventListener("input", (e) => setMonsterSize(Number((e.target as HTMLInputElement).value), true));
  $("mscale-n").addEventListener("input", (e) => {
    const v = Number((e.target as HTMLInputElement).value);
    if (Number.isFinite(v) && v >= SCALE_MIN) setMonsterSize(v, false);
  });
  $("mscale-table").addEventListener("click", () => setMonsterSize(scaleTable, false));
  $("mlift-n").addEventListener("input", (e) => {
    const v = Number((e.target as HTMLInputElement).value);
    if (Number.isFinite(v)) setLift(v);
  });
  $("mlift-zero").addEventListener("click", () => setLift(0));
  const num = (id: string, fn: (v: number) => void): void =>
    $(id).addEventListener("input", (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      if (!Number.isFinite(v)) return;
      fn(v);
      applyState(activeHand);
      refreshStatus();
    });
  num("size", (v) => {
    states[activeHand].size = v;
    $<HTMLInputElement>("size-n").value = String(v);
  });
  num("size-n", (v) => {
    states[activeHand].size = v;
    $<HTMLInputElement>("size").value = String(v);
  });
  for (const [axis, key] of [["x", "x"], ["y", "y"], ["z", "z"]] as const) num(`p${axis}`, (v) => (states[activeHand].position[key] = v));
  const euler = (): void => {
    const d = (id: string): number => (Number($<HTMLInputElement>(id).value) * Math.PI) / 180;
    states[activeHand].rotation = Quaternion.RotationYawPitchRoll(d("ry"), d("rx"), d("rz"));
  };
  for (const id of ["rx", "ry", "rz"]) num(id, euler);
  $("reference").addEventListener("change", (e) => {
    states[activeHand].reference = (e.target as HTMLInputElement).checked;
    refreshStatus();
  });
  const setMode = (m: typeof mode): void => {
    mode = m;
    fillPanel();
  };
  $("mode-move").addEventListener("click", () => setMode("move"));
  $("mode-rotate").addEventListener("click", () => setMode("rotate"));
  $("mode-off").addEventListener("click", () => setMode("off"));
  const setFrame = (f: Frame): void => {
    frame = f;
    fillPanel();
  };
  $("monster-reset").addEventListener("click", () => {
    monsterPose.position.setAll(0);
    setBack(tableBackOff(monsterId));
    monsterPose.rotation.copyFrom(Quaternion.Identity());
    applyMonsterPose();
    setLift(0);
    fillPanel();
  });
  $("frame-world").addEventListener("click", () => setFrame("world"));
  $("frame-hand").addEventListener("click", () => setFrame("hand"));
  $("frame-monster").addEventListener("click", () => setFrame("monster"));
  $("pivot-item").addEventListener("click", () => {
    pivot = "item";
    fillPanel();
  });
  $("pivot-hand").addEventListener("click", () => {
    pivot = "hand";
    fillPanel();
  });
  $("clip").addEventListener("change", (e) => selectClip((e.target as HTMLSelectElement).value));
  $("play").addEventListener("click", togglePlay);
  $("scrub").addEventListener("input", (e) => {
    const g = clipGroups().find((x) => x.isStarted);
    if (!g) return;
    g.pause();
    $("play").textContent = "Abspielen";
    g.goToFrame(g.from + Number((e.target as HTMLInputElement).value) * (g.to - g.from));
  });
  const view = (alpha: number, beta: number): void => {
    setParty(false);
    camera.alpha = alpha;
    camera.beta = beta;
    camera.fov = EDIT_FOV;
  };
  $("v-front").addEventListener("click", () => view(Math.PI / 2, Math.PI / 2.2));
  $("v-side").addEventListener("click", () => view(0, Math.PI / 2.2));
  $("v-back").addEventListener("click", () => view(-Math.PI / 2, Math.PI / 2.2));
  $("v-top").addEventListener("click", () => view(Math.PI / 2, 0.15));
  $("party").addEventListener("change", (e) => setParty((e.target as HTMLInputElement).checked));
  $("auto").addEventListener("click", () => void runAuto());
  $("reset").addEventListener("click", () => void reset());
  $("standard").addEventListener("click", () => {
    void (async () => {
      if (!busy && (await guard())) await open(monsterId, "standard");
    })();
  });
  wireEquipment();
  $("save").addEventListener("click", () => void save());
  $("clear").addEventListener("click", () => void clearEntry());
  window.addEventListener("keydown", (e) => {
    const inField = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      void save();
      return;
    }
    if (inField && !(e.target instanceof HTMLInputElement && e.target.type === "range")) return;
    if (e.key === "ArrowLeft") step(-1);
    else if (e.key === "ArrowRight") step(1);
    else if (e.key.toLowerCase() === "g") setMode("move");
    else if (e.key.toLowerCase() === "r") setMode("rotate");
    else if (e.key.toLowerCase() === "x") setFrame(FRAMES[(FRAMES.indexOf(frame) + 1) % FRAMES.length]!);
    else if (e.key.toLowerCase() === "p") setParty(!partyLocked);
    else if (e.key === " ") {
      e.preventDefault();
      togglePlay();
    }
  });
  window.addEventListener("beforeunload", (e) => {
    if (isDirty()) e.preventDefault();
  });
}

async function runAuto(): Promise<void> {
  if (busy) return;
  const hand = activeHand;
  const item = states[hand].item;
  const joint = jointOf(hand);
  if (!joint || item === null) return;
  busy = true;
  try {
    const slot = await autoSlot({ defId: monsterId, hand, item, mixamo: joint.name.includes("mixamorig:"), saved });
    if (!slot) {
      msg("Für dieses Item gibt es weder ein Reference Example noch eine Regel.");
      return;
    }
    const keepRef = states[hand].reference;
    states[hand] = stateOf(slot);
    states[hand].reference = keepRef;
    applyState(hand);
    fillPanel();
    msg("Auto-Position gesetzt (noch nicht gespeichert).");
  } finally {
    busy = false;
  }
}

async function reset(): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    const entry = JSON.parse(baseline) as MonsterGrips;
    states = { right: stateOf(entry.right ?? null), left: stateOf(entry.left ?? null) };
    scaleNow = entry.scale ?? scaleTable;
    liftNow = entry.lift ?? 0;
    setBack(entry.back ?? tableBackOff(monsterId));
    monsterPose.rotation.copyFrom(Quaternion.RotationAxis(Vector3.Up(), ((entry.turn ?? 0) * Math.PI) / 180));
    await rebuild();
    fillPanel();
  } finally {
    busy = false;
  }
}

void main();
