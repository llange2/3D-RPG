import type { Ruleset } from "../core/ruleset";
import type { JointName } from "./monsterEmitters";

/**
 * The white cloud of cold breath that the frost wolf and the frost wyrm of Fantastic Islands let out in front of their mouths (user, 24. 11. 2026): one cloud every `BREATH_EVERY` seconds, as long
 * as the monster lives. Both models are static (no skeleton, no head joint), so the mouth is a point of the model, measured from the middle of its bounds in model units and turned and
 * scaled with the monster: `z` forward (the models face +z), `y` up. Measured on the models with `tools/dev/check-new-monsters.ts`.
 */
export interface BreathMouth {
  /** 1.4.0: the joint of the skeleton the mouth hangs on (a monster with a skeleton: the offsets below are counted from it and follow the clip); none for a static model, whose offsets are from its origin. */
  joint?: JointName;
  /** 1.4.0: how bright the cloud is at its densest (0.65 when not given; the Minotaurs' breath is fainter than the cold's). */
  peak?: number;
  /** Sideways from the model's origin (model +x), model units; 0 when the head sits on the model's axis of facing. */
  x?: number;
  /** Forward from the model's origin, model units. */
  z: number;
  /** Up from the model's origin, model units. */
  y: number;
  /** How big the cloud is (1 = a wolf's). */
  size: number;
  /** The colour of the cloud (1.3.5); the white of cold breath when none is given. */
  tint?: readonly [number, number, number];
}

/**
 * The monsters that let out a cloud only when they attack (bug_fix_91, the user: the Cinder Beetle snorts an orange cloud in front of its mouth when it strikes): the mouth as in `BREATH_MOUTHS`
 * (a static model, measured from the middle of its bounds, `tools/dev/check-mouth.ts`) and the colour of the cloud.
 */
export const ATTACK_CLOUDS: Readonly<Record<number, BreathMouth & { tint: readonly [number, number, number] }>> = {
  94: { z: 0.95, y: -0.24, size: 1.1, tint: [1, 0.52, 0.12] },
};

/** Seconds between two clouds of one monster. */
export const BREATH_EVERY = 5;

/** The cold of the Rime Wolf's breath: a pale ice blue, a little bluer than the white of a frost cloud. */
const ICE_BLUE: readonly [number, number, number] = [0.74, 0.9, 1];

/** The monsters that breathe, by id in the monster table: Rime Wolf (97), Frost Wyrm (114). */
export const BREATH_MOUTHS: Readonly<Record<number, BreathMouth>> = {
  // (1.3.5: the Rime Wolf's new file has a skeleton and its feet at the floor, so its mouth lies at the height of its head, 1 above the origin and not 0.3; measured in the idle clip with `tools/dev/check-mouth.ts`: x -0.11, y 1.0, z 0.83. Pale ice blue)
  97: { x: -0.1, z: 0.88, y: 1.0, size: 0.8, tint: ICE_BLUE },
  // bug_fix_88: the wyrm's body is seen from the side and its head turned to the party, so the mouth is at the head, a little more than three quarters of the way to the end of the body (measured at `DIST=7 PACK=fantastic IDS=114 check-new-monsters.ts`)
  114: { x: 0.78, z: 0.3, y: 0.23, size: 0.8 },
};

/**
 * What only Fantastic Islands' versions of Classic's monsters breathe (1.3.5, the user): the Nightmare Steed (14) an orange cloud, the Bilge Wyrm (21) a light green toxic one out of its open mouth.
 * Both are static models, measured from the middle of their bounds (`tools/dev/check-mouth.ts`: the muzzle of the steed lies at z 0.81, y 0.34; the wyrm's open mouth at z 0.76, y 0.28).
 */
const FANTASTIC_BREATHS: Readonly<Record<number, BreathMouth>> = {
  14: { z: 0.88, y: 0.3, size: 0.6, tint: [1, 0.55, 0.14] },
  // (1.4.0: the new file of 9. 12. 2026 is half the size, measured with `tools/dev/check-fx140.ts`: its open mouth lies at z 0.42, y 0.21)
  21: { z: 0.45, y: 0.21, size: 0.3, tint: [0.55, 1, 0.3] },
  // the Minotaur and its King: a faint white breath from the snout (half as strong as the ice monsters', and half transparent)
  45: { joint: "head", x: 0.18, y: -0.05, z: 0.08, size: 0.3, tint: [1, 1, 1], peak: 0.33 },
  85: { joint: "head", x: 0.18, y: -0.05, z: 0.08, size: 0.3, tint: [1, 1, 1], peak: 0.33 },
};

const FANTASTIC_BREATH_MOUTHS: Readonly<Record<number, BreathMouth>> = { ...BREATH_MOUTHS, ...FANTASTIC_BREATHS };

/** The breathing monsters of a version: Classic's monsters breathe nothing (ids 92 and up only ever stand in Fantastic Islands), Fantastic Islands' versions of the Steed and the Wyrm do. */
export const breathMouths = (ruleset: Ruleset): Readonly<Record<number, BreathMouth>> => (ruleset === "fantastic" ? FANTASTIC_BREATH_MOUTHS : BREATH_MOUTHS);
