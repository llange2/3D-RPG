import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";

/**
 * How the old game put a weapon or shield into a monster's hand (`UrsinaActor.assign_item` of entities.py): the item hangs under the joint
 * `RightHand` or `LeftHand` of the skeleton, scaled 40 times, at a position and a heading/pitch/roll that Panda3D reads in its own frame
 * (z up, y forward, bone units in centimetres). The skeletons here are the same glTF files, whose bones live in the glTF frame (y up), so the
 * fit is turned into it once: Panda3D's glTF loader maps (x, y, z) to (x, -z, y), and a transform T in the Panda frame is C^-1 T C in the glTF one.
 */
interface PandaFit {
  pos: readonly [number, number, number];
  /** Heading about z, pitch about x, roll about y, in degrees. Panda3D applies the roll first, then the pitch, then the heading. */
  hpr: readonly [number, number, number];
  scale: number;
}

export type Hand = "right" | "left";

/**
 * Where a weapon is gripped, along its long axis in item units (-1 pommel, 1 tip): swords and the like by the hilt, hammer and axe low on the haft.
 * Read off the models' profiles; a shield has none (it is strapped on with the old numbers). The axe's haft ran a third of its length out behind the Minotaur's fist
 * at -0.4 (32nd playtest, point 5): it is gripped at its end now, the haft ends in the hand.
 */
export const GRIP_Y: Record<string, number> = { wpn_sword1: -0.78, wpn_sword2: -0.78, wpn_sword3: -0.78, wpn_axe: -0.95, wpn_hammer: -0.85 };

/**
 * A weapon that the plain grip puts wrong: the Minotaur's axe haft ran through the hand (32nd playtest, point 5, twice). `shift` moves the item in the joint's frame (centimetres:
 * the axe 6 to the front of the hand and 5 to the thumb side), `turn` tips it about the joint's axes (degrees), applied after the fit. Found by tuning against the Minotaur in the
 * showcase (Esc > Debug > Teleport to Level, cell 18/14): the haft lies in the web between the thumb and the index finger, the head above the hand and tipped to the right.
 */
export const GRIP_TWEAK: Record<string, { shift: readonly [number, number, number]; turn: readonly [number, number, number] }> = {
  wpn_axe: { shift: [5, 0, 6], turn: [-10, 0, -20] },
  // 37th playtest, point 3: the hilt of the Orc Warrior's sword and the haft of the Mad Dwarf's hammer lay at the wrist and ran through the hand. Nine
  // centimetres further along the fingers puts the grip into the fist, the hilt emerges at the thumb and index finger (found in front and behind views of both).
  wpn_sword1: { shift: [0, 9, 0], turn: [0, 0, 0] },
  wpn_sword2: { shift: [0, 9, 0], turn: [0, 0, 0] },
  wpn_sword3: { shift: [0, 9, 0], turn: [0, 0, 0] },
  wpn_hammer: { shift: [0, 9, 0], turn: [0, 0, 0] },
  // the fingers of the left hand stuck through the face of the shield (Castle Guard, Skeleton, Troll): 8 centimetres further out in the joint's z, the hand lies behind it
  wpn_shield1: { shift: [0, 0, -8], turn: [0, 0, 0] },
  wpn_shield2: { shift: [0, 0, -8], turn: [0, 0, 0] },
  wpn_shield3: { shift: [0, 0, -8], turn: [0, 0, 0] },
  // (the jouster's shield, uploaded in the grip editor: held like the other shields until a monster's own grip says otherwise)
  wpn_shield_jouster: { shift: [0, 0, -8], turn: [0, 0, 0] },
  // 52nd playtest, point 6: the Archer's bow (upright, belly towards +x, its grip half a unit along the belly) in the left hand at the frames of the draw of `Archery_Shot_1`: upright, its belly along
  // the arm that holds it, the grip in the palm. Found by trying every turn in steps of 45 degrees against the frames 30 to 56 of the clip (`check-playtest52.ts bowfit`, the same answer at each)
  wpn_bow: { shift: [-14.1, -15.1, 0], turn: [90, 45, 0] },
};

export const HAND_FIT: Record<Hand, PandaFit> = {
  right: { pos: [15, 13, 28], hpr: [0, -90, 20], scale: 40 },
  left: { pos: [0, 0, 7], hpr: [0, 180, 0], scale: 40 },
};

type Mat3 = [[number, number, number], [number, number, number], [number, number, number]];

const mul = (a: Mat3, b: Mat3): Mat3 => {
  const r: Mat3 = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) r[i]![j]! += a[i]![k]! * b[k]![j]!;
  return r;
};

const transpose = (a: Mat3): Mat3 => [
  [a[0][0], a[1][0], a[2][0]],
  [a[0][1], a[1][1], a[2][1]],
  [a[0][2], a[1][2], a[2][2]],
];

const rad = (deg: number) => (deg * Math.PI) / 180;

const rotX = (a: number): Mat3 => [
  [1, 0, 0],
  [0, Math.cos(a), -Math.sin(a)],
  [0, Math.sin(a), Math.cos(a)],
];
const rotY = (a: number): Mat3 => [
  [Math.cos(a), 0, Math.sin(a)],
  [0, 1, 0],
  [-Math.sin(a), 0, Math.cos(a)],
];
const rotZ = (a: number): Mat3 => [
  [Math.cos(a), -Math.sin(a), 0],
  [Math.sin(a), Math.cos(a), 0],
  [0, 0, 1],
];

/** glTF (y up) to Panda3D (z up): (x, y, z) becomes (x, -z, y). */
const GLTF_TO_PANDA: Mat3 = [
  [1, 0, 0],
  [0, 0, -1],
  [0, 1, 0],
];

/** Unit quaternion of a rotation matrix (column vectors), by the trace method. */
function quaternionOf(m: Mat3): Quaternion {
  const trace = m[0][0] + m[1][1] + m[2][2];
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    return new Quaternion((m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s, s / 4);
  }
  if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) {
    const s = Math.sqrt(1 + m[0][0] - m[1][1] - m[2][2]) * 2;
    return new Quaternion(s / 4, (m[0][1] + m[1][0]) / s, (m[0][2] + m[2][0]) / s, (m[2][1] - m[1][2]) / s);
  }
  if (m[1][1] > m[2][2]) {
    const s = Math.sqrt(1 + m[1][1] - m[0][0] - m[2][2]) * 2;
    return new Quaternion((m[0][1] + m[1][0]) / s, s / 4, (m[1][2] + m[2][1]) / s, (m[0][2] - m[2][0]) / s);
  }
  const s = Math.sqrt(1 + m[2][2] - m[0][0] - m[1][1]) * 2;
  return new Quaternion((m[0][2] + m[2][0]) / s, (m[1][2] + m[2][1]) / s, s / 4, (m[1][0] - m[0][1]) / s);
}

/** The local transform of an item under a hand joint, in the glTF frame of the skeleton. */
export function handTransform(hand: Hand, gripY = 0, tweak?: (typeof GRIP_TWEAK)[string]): { position: Vector3; rotation: Quaternion; scale: number } {
  const fit = HAND_FIT[hand];

  const [h, p, r] = fit.hpr;
  // Panda3D composes heading (z), pitch (x) and roll (y) so that the roll is applied first
  const rotation = mul(rotZ(rad(h)), mul(rotX(rad(p)), rotY(rad(r))));
  const toGltf = transpose(GLTF_TO_PANDA);
  const [px, py, pz] = fit.pos;
  // C^-1 p
  const position = new Vector3(toGltf[0][0] * px + toGltf[0][1] * py + toGltf[0][2] * pz, toGltf[1][0] * px + toGltf[1][1] * py + toGltf[1][2] * pz, toGltf[2][0] * px + toGltf[2][1] * py + toGltf[2][2] * pz);
  const turned = mul(toGltf, mul(rotation, GLTF_TO_PANDA));
  const q = quaternionOf(turned);
  if (gripY !== 0) {
    // a held weapon: its grip (at `gripY` along the item's long axis, in item units) lies in the palm, so that the hand closes round the hilt and not round the air
    // beyond it. The old numbers put the centre of the item a fixed distance from the wrist, right for the model the old game's skeleton had and a hand's breadth too far for these.
    const blade = new Vector3(turned[0][1], turned[1][1], turned[2][1]);
    position.copyFrom(PALM).addInPlace(blade.scale(-gripY * fit.scale));
  }
  if (!tweak) return { position, rotation: q, scale: fit.scale };
  const about = (axis: Vector3, deg: number) => Quaternion.RotationAxis(axis, rad(deg));
  const turned2 = about(new Vector3(1, 0, 0), tweak.turn[0]).multiply(about(new Vector3(0, 1, 0), tweak.turn[1])).multiply(about(new Vector3(0, 0, 1), tweak.turn[2])).multiply(q);
  return { position: position.add(new Vector3(...tweak.shift)), rotation: turned2, scale: fit.scale };
}

/** The middle of the palm in the glTF frame of the hand joint, in centimetres: a hand's breadth along the fingers from the wrist. */
const PALM = new Vector3(0, 6, 0);

/**
 * How a weapon lies in the hand of the user's Mixamo rigs (`mixamorig:RightHand`, 63rd playtest): the old fit was made for the old skeleton and laid the Evil Paladin's sword flat out sideways
 * (blade pointing away from the body, the pommel beside the fist). `rotation` is a quaternion (x, y, z, w) of the item in the hand joint's frame, `position` in the old rig's centimetres (`unit` turns
 * them into the joint's metres). Measured with `tools/dev/check-paladin-sword.ts` against the user's mock-up `.ignore/paladin.jpg` in the Alert pose seen from the front: the blade rises across the body
 * (up and towards the sword's left, 41 to 48 degrees), the cross guard just above the fist, the middle of the grip behind the hand (shifted 6 centimetres along the fingers and 6 behind the palm), the
 * pommel looking out below it. A blade in the other clips follows the hand.
 */
export const MIXAMO_GRIP: Record<string, { rotation: readonly [number, number, number, number]; position: readonly [number, number, number]; scale?: number }> = {
  wpn_sword1: { rotation: [0.8245, 0, 0.4157, 0.3838], position: [-9.96, -12.01, 15.75] },
  wpn_sword2: { rotation: [0.8245, 0, 0.4157, 0.3838], position: [-9.96, -12.01, 15.75] },
  wpn_sword3: { rotation: [0.8245, 0, 0.4157, 0.3838], position: [-9.96, -12.01, 15.75] },
  // bug_fix_79: the Evil Ranger's staff (`wpn_stick`, middle at the origin, long axis along y) stands upright in the closed fist, its middle exactly in the palm (6 centimetres along the fingers).
  // The rotation puts its axis vertical on the screen in his Alert pose seen from the front (`SCREEN=1 VARIANTS="0,1,0:0,0,0:0.8" check-stick.ts`); scale 0.8 (the fit's 0.4 would make a walking stick of 0.76
  // in the rig's metres) gives 1.5, about his height.
  wpn_stick: { rotation: [0.7164, 0, 0.5974, 0.3604], position: [0, 6, 0], scale: 0.8 },
  // the Hollow Scarecrow's scythe (Fantastic Islands): the shaft stands upright in the fist like the staff, the blade above it curving in towards the head, the foot of the shaft on the ground
  // (`SCREEN=1 ROLL=90 VARIANTS="0,1,0:-28,-4,0:0.8" MONSTER=96 PACK=fantastic check-stick.ts`; the scarecrow's fist lies 28 centimetres off the joint's axis, so the shaft is moved across to pass through it)
  // bug_fix_85: 90 % of the size (0.72 instead of 0.8), moved along its own axis by the 8 centimetres its foot would rise, so that it still stands on the ground and the shaft still runs through the fist
  // bug_fix_88: the blade points away from the body (it pointed in towards the head) and the shaft stands in the fist (it stood behind the wrist). The shaft is not on the model's own axis (it lies 0.28 model units
  // to the side of the origin, the blade reaches 0.49 to the other side): the turn by 180 degrees about the shaft is the old rotation times a half turn about the item's y axis, and the position moves by twice that
  // offset (0.28 * 0.72 * 2, along the item's x axis) so that the shaft stays where it was; then 3 centimetres towards the viewer's side of the fist (`check-stick.ts`, explicit quaternion variants)
  wpn_scythe: { rotation: [0.1716, 0.1903, 0.9477, -0.1903], position: [3.6, 20.79, -15], scale: 0.72 },
};

/**
 * Hangs a mesh of an item under the joint node of a hand with the old game's fit. `unit` is the size of one unit of the joint's space in the old rig's: 1 for the old skeletons
 * (centimetres), 0.01 for the user's Mixamo rigs (`mixamorig:RightHand`, metres, 62nd playtest). `fixed` is a measured grip that replaces the fit (`MIXAMO_GRIP`).
 */
export function holdInHand(item: TransformNode, joint: TransformNode, hand: Hand, gripY = 0, tweak?: (typeof GRIP_TWEAK)[string], unit = 1, fixed?: (typeof MIXAMO_GRIP)[string]): void {
  const t = handTransform(hand, gripY, tweak);
  item.parent = joint;
  if (fixed) {
    item.position.set(fixed.position[0] * unit, fixed.position[1] * unit, fixed.position[2] * unit);
    item.rotationQuaternion = new Quaternion(...fixed.rotation);
    item.scaling.setAll(fixed.scale ?? t.scale * unit);
    return;
  }
  item.position.copyFrom(t.position.scale(unit));
  item.rotationQuaternion = t.rotation;
  item.scaling.setAll(t.scale * unit);
}
