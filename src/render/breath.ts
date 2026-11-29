/**
 * The white cloud of cold breath that the frost wolf and the frost wyrm of Fantastic Islands let out in front of their mouths (user, 24. 11. 2026): one cloud every `BREATH_EVERY` seconds, as long
 * as the monster lives. Both models are static (no skeleton, no head joint), so the mouth is a point of the model, measured from the middle of its bounds in model units and turned and
 * scaled with the monster: `z` forward (the models face +z), `y` up. Measured on the models with `tools/dev/check-new-monsters.ts`.
 */
export interface BreathMouth {
  /** Sideways from the model's origin (model +x), model units; 0 when the head sits on the model's axis of facing. */
  x?: number;
  /** Forward from the model's origin, model units. */
  z: number;
  /** Up from the model's origin, model units. */
  y: number;
  /** How big the cloud is (1 = a wolf's). */
  size: number;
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

/** The monsters that breathe, by id in the monster table: Rime Wolf (97), Frost Wyrm (114). */
export const BREATH_MOUTHS: Readonly<Record<number, BreathMouth>> = {
  97: { z: 0.88, y: 0.3, size: 0.8 },
  // bug_fix_88: the wyrm's body is seen from the side and its head turned to the party, so the mouth is at the head, a little more than three quarters of the way to the end of the body (measured at `DIST=7 PACK=fantastic IDS=114 check-new-monsters.ts`)
  114: { x: 0.78, z: 0.3, y: 0.23, size: 0.8 },
};
