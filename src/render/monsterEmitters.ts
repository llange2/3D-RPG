/**
 * What the monsters of Fantastic Islands let off their bodies and what they do when they strike (1.4.0, the user's list of 41 monsters). Pure data: `MonsterEffects` (`render/monsterEffects.ts`) reads the tables,
 * `Effects.spawn` (`render/fx.ts`) makes the particles. Classic's monsters have none of it: the tables are only looked at in Fantastic Islands (their ids are the table's, the Classic monsters whose model Fantastic Islands
 * replaced stand under their own number).
 *
 * A point on a monster (`Spot`) is a point of its model in model units (`x` to its left as it faces the party, `y` up, `z` forward; scaled and turned with it), counted from the model's origin or, with `joint`, from that
 * joint of its skeleton, so that it follows the clip. Measured with `tools/dev/check-spots.ts`.
 */
export type Rgb = readonly [number, number, number];

/** The joints of the skeletons the effects hang on: the rigs of the user's files are Mixamo's (`mixamorig:Head`), the old ones plain (`Head`). */
export type JointName = "head" | "rhand" | "lhand" | "chest" | "hips";

export interface Spot {
  joint?: JointName;
  x?: number;
  y?: number;
  z?: number;
}

/** The looks of the particles of an emitter. */
export type EmitStyle =
  /** Blinking glints (drawn by their alpha, so that they can be dark) that drift off the spot. */
  | "glint"
  /** Soft clouds (drawn by their alpha, so that they can be black) that swell and thin out. */
  | "cloud"
  /** Tongues of the flame flipbook standing on the floor round the feet (they do not rise). */
  | "fire"
  /** Bright motes (added to the picture) that circle the spot. */
  | "orbit"
  /** Drops that fall from the body to the floor. */
  | "drop"
  /** A red light that runs to and fro between two spots (the visor of the Eradicator Unit). */
  | "sweep"
  /** A tongue of the flame flipbook standing on the spot, with the smoke over it (the candle of the Tallow Husk). */
  | "candle";

/** Where an emitter lets its particles out: round the feet (on the floor the game put the monster on), on the skin of the body, or at points of the model. */
export type EmitAt = "feet" | "skin" | Spot | readonly Spot[];

export interface Emit {
  at: EmitAt;
  style: EmitStyle;
  /** Particles per second for the whole emitter (per spot for points). */
  rate: number;
  /** The colours the particles take at random. */
  tints: readonly Rgb[];
  /** Cells of the particle sheet (`PARTICLE_CELLS`) the particles take at random (the glints, the motes, the drops). */
  cells?: readonly number[];
  /** Size of a particle in world units (the diameter at the start); a cloud swells to `grow` times it. */
  size: number;
  grow?: number;
  /** Seconds a particle lives. */
  life: number;
  /** How fast it rises (units per second; negative: it sinks), and how far from the spot it starts (units). */
  rise?: number;
  spread?: number;
  /** Peak brightness. */
  peak?: number;
  /** `skin`: the heights of the body (shares of its height, from the feet) between which the particles appear, and whether they appear on the side the party sees only. */
  between?: readonly [number, number];
  front?: boolean;
  /** `feet`: the ring of the feet in shares of the body's radius, and the height of the particles over the floor. */
  ring?: readonly [number, number];
  /** Only while the monster strikes: from and until these seconds after the blow starts (the arms of the Cult Leader are spread from 0.4 s to 1.0 s). */
  window?: readonly [number, number];
  /** `orbit`: radius and turns per second; `sweep`: the second spot of the line and the seconds of a way across. */
  radius?: number;
  turns?: number;
  to?: Spot;
  /** `sweep`: a spot the light passes in the middle of its way (1.4.1: the visor of the Eradicator Unit bulges, a straight line ran into its face); the way is the arc through the three spots. */
  via?: Spot;
  period?: number;
  /** `candle`: the height of the flame in world units (the smoke stands over it). */
  flame?: number;
  /** `candle`: no flame, only the smoke over the spot where it would stand (1.4.1, the Tallow Husk). */
  smokeOnly?: boolean;
}

/** What a monster does when it strikes. */
export type Strike =
  /** Out to the party and back, `spins` whole turns about itself in the middle of it; `seconds` is the whole of it (never longer than an attack clip). */
  | { k: "lunge"; seconds: number; reach: number; gap: number; spins?: number; hold?: number }
  // (1.4.1: every static monster of Fantastic Islands, which has no attack clip, comes at the party and back like this when its own table says nothing else: `STATIC_LUNGE`)
  /** A cloud that wraps the party: `count` puffs round the party's eyes, `after` seconds after the blow starts (or at the highest point of the lunge when `atLunge`). */
  | { k: "envelop"; tints: readonly Rgb[]; count: number; size: number; life: number; peak: number; after?: number; atLunge?: boolean }
  /** A stream of particles from a spot to the party: `count` of them leave one after the other over `over` seconds and take `flight` seconds to arrive, growing from `size0` to `size1`. */
  | { k: "stream"; from: Spot | readonly Spot[]; style: "cloud" | "glint" | "puff" | "ring"; cells?: readonly number[]; tints: readonly Rgb[]; count: number; over: number; flight: number; size0: number; size1: number; peak?: number; spread?: number; delay?: number; swirl?: number }
  /** Short bursts of fire at the spots (the muzzles of a weapon): `bursts` times, `gap` seconds apart. */
  | { k: "muzzle"; at: readonly Spot[]; bursts: number; gap: number; size: number; delay?: number };

const CELLS = { dot: 0, spark: 1, flame_tongue: 2, drop_teardrop: 3, ring_soft: 37, frost_glint: 18, cross_glint: 23, magic_wisp: 22, soft_star: 26, ice_shard_a: 16, ice_shard_b: 17, snowflake: 14, fire_puff_a: 32, fire_puff_b: 33, flame_cloud_a: 34, magic_spark_8: 21, flare: 15 } as const;
const GLINTS = [CELLS.frost_glint, CELLS.soft_star, CELLS.cross_glint] as const;

/** Fire that stands on the floor round the feet and does not rise (the Blaze Elemental, the Fire Lizard, the Hellhound, the Magma Crawler and Titan); a low, wide body (the Cinder Beetle) takes `fireFeet` with its own ring. */
const fireFeet = (ring: readonly [number, number] = [0.3, 1.6], size = 0.5, rate = 9): Emit => ({ at: "feet", style: "fire", rate, tints: [[1, 1, 1]], size, life: 0.9, ring, rise: 0.02, peak: 0.95 });

/** A cloud that is born round the feet, swells and thins out in the air. */
const feetCloud = (tints: readonly Rgb[], extra: Partial<Emit> = {}): Emit => ({ at: "feet", style: "cloud", rate: 9, tints, size: 0.7, grow: 2.4, life: 2, rise: 0.2, peak: 0.7, ring: [0.3, 1.5], ...extra });

/** Glints of magic over the hands (the way the apprentice casts, `handmagic` of `fx.ts`): `rate` per hand. */
const handGlints = (tints: readonly Rgb[], extra: Partial<Emit> = {}): Emit => ({ at: [{ joint: "rhand" }, { joint: "lhand" }], style: "glint", rate: 11, tints, size: 0.3, life: 0.9, rise: 0.35, spread: 0.1, ...extra });

const BLACK: readonly Rgb[] = [[0.05, 0.05, 0.07], [0.13, 0.12, 0.16]];
const GREEN_GAS: readonly Rgb[] = [[0.4, 0.85, 0.2], [0.5, 0.95, 0.25]];
/** The eyes of the Mask of Insanity and the Ghost (measured on the models with `tools/dev/check-fx140.ts`, `PICK`). */
const MASK_EYES: readonly Spot[] = [{ x: 0.105, y: -0.052, z: 0.16 }, { x: -0.105, y: -0.052, z: 0.16 }];
const SERPENT_EYES: readonly Spot[] = [{ joint: "head", x: 0.045, y: 0.12, z: 0.15 }, { joint: "head", x: -0.045, y: 0.12, z: 0.15 }];
/** The holes of the left weapon of the X-52 (a ring of six round a seventh, measured with `PICK`). */
const X52_MUZZLE: readonly Spot[] = [[0, 0], [0.028, 0], [-0.028, 0], [0.014, 0.024], [-0.014, 0.024], [0.014, -0.024], [-0.014, -0.024]].map(([dx, dy]) => ({ x: 0.265 + dx!, y: 0.17 + dy!, z: 0.4 }));

/** The always-on emitters (and, with `window`, the ones of a blow) by monster id. */
export const MONSTER_EMITTERS: Readonly<Record<number, readonly Emit[]>> = {
  // Fantastic Islands' own monsters and the Classic ones they replace
  4: [{ at: "skin", style: "drop", rate: 3, tints: [[0.45, 0.75, 1]], cells: [CELLS.drop_teardrop], size: 0.14, life: 3, between: [0.15, 0.8] }],
  9: [handGlints([[0.72, 0.42, 1], [0.55, 0.3, 0.95], [0.85, 0.62, 1]])],
  25: [fireFeet()],
  26: [fireFeet()],
  7: [{ at: { x: 0, y: -0.05, z: 0.12 }, style: "orbit", rate: 40, tints: [[0.5, 0.85, 1], [0.7, 0.95, 1], [0.4, 0.7, 1]], cells: [CELLS.soft_star, CELLS.dot], size: 0.24, life: 0.5, radius: 1.05, turns: 0.7 }],
  // the Ghost: wrapped in clouds of its blues (1.4.1, the user: no blinking at its eyes)
  28: [{ at: "skin", style: "cloud", rate: 6, tints: [[0.62, 0.8, 1], [0.38, 0.55, 0.88], [0.22, 0.34, 0.66]], size: 0.55, grow: 1.8, life: 2.2, rise: 0.15, peak: 0.5, between: [0.05, 0.95] }],
  // the Eradicator Unit: a red light runs to and fro in the red window of its eyes, with a trail (the visor, measured on the model). 1.4.1: the visor bulges (its front lies at z 0.996 in the middle and 0.905 at x 0.3,
  // z = 0.996 - 1.01 x squared, measured on the vertices at its height), so the light runs on that arc, 0.03 in front of the skin: on the straight line between the ends it vanished inside the face
  69: [{ at: { x: 0.31, y: 0.248, z: 0.93 }, via: { x: -0.007, y: 0.248, z: 1.026 }, to: { x: -0.325, y: 0.248, z: 0.93 }, style: "sweep", rate: 70, tints: [[1, 0.12, 0.1], [1, 0.45, 0.3]], size: 0.14, life: 0.35, period: 1.5 }],
  56: [
    { at: MASK_EYES, style: "glint", rate: 10, tints: [[1, 0.1, 0.1], [1, 0.3, 0.2]], cells: [CELLS.soft_star, CELLS.cross_glint], size: 0.24, life: 0.5, spread: 0.04, rise: 0.1 },
    { at: { x: 0, y: -0.19, z: 0.26 }, style: "cloud", rate: 10, tints: [[0.16, 0.15, 0.2], [0.24, 0.23, 0.28]], size: 0.4, grow: 3, life: 1.8, rise: 0.4, spread: 0.03, peak: 0.9 },
  ],
  // the Tallow Husk: smoke curls up from its candle (it moves with the head); 1.4.1, the user: no flame effect any more (the flipbook tongue is gone, the smoke stands where it stood)
  6: [{ at: { joint: "head", x: 0, y: 0.55, z: 0.08 }, style: "candle", rate: 14, tints: [[1, 1, 1]], size: 0.3, life: 0.5, flame: 0.45, smokeOnly: true }],
  38: [feetCloud([[0.3, 0.35, 0.95], [0.5, 0.25, 0.9], [0.25, 0.2, 0.7]])],
  41: [feetCloud([[1, 0.5, 0.1], [0.95, 0.35, 0.05], [1, 0.62, 0.2]])],
  43: [handGlints([[1, 0.85, 0.2], [1, 0.95, 0.55]])],
  60: [feetCloud(BLACK)],
  // the Frost Sorcerer: the cold of the Frost Shade (`FANTASTIC_AURAS`) and glints at the diamonds of his clothes (the belt buckle and the jewel of the hat, measured with `PICK`).
  // 1.4.1, the user: half as many glints and they come and go at half the speed: twice the life, a quarter of the rate (so that half as many shine at once), the drift as far as before
  66: [
    { at: [{ joint: "hips", x: 0.092, y: 0.079, z: 0.107 }, { joint: "hips", x: -0.07, y: 0.12, z: 0.1 }, { joint: "head", x: 0.222, y: 0.314, z: 0.055 }, { joint: "hips", x: 0.01, y: 0.45, z: 0.14 }], style: "glint", rate: 1.75, tints: [[0.6, 0.95, 1], [0.85, 1, 1]], cells: [CELLS.frost_glint, CELLS.cross_glint], size: 0.34, life: 1.4, spread: 0.03, rise: 0.025 },
    { at: "skin", style: "glint", rate: 2, tints: [[0.6, 0.95, 1], [0.85, 1, 1]], cells: [CELLS.frost_glint, CELLS.cross_glint], size: 0.26, life: 1.6, between: [0.35, 0.75], front: true },
  ],
  73: [feetCloud(BLACK)],
  // the Wizard: the stars of his robe blink (measured with `PICK`, counted from his hips and chest)
  79: [{ at: [{ joint: "hips", x: 0.077, y: -0.379, z: 0.123 }, { joint: "hips", x: 0.092, y: -0.166, z: 0.081 }, { joint: "hips", x: -0.252, y: -0.291, z: 0.067 }, { joint: "chest", x: -0.098, y: -0.201, z: 0.096 }, { joint: "hips", x: -0.1, y: -0.5, z: 0.14 }, { joint: "hips", x: 0.2, y: -0.45, z: 0.1 }], style: "glint", rate: 2.5, tints: [[1, 0.9, 0.45], [1, 1, 0.85]], cells: [CELLS.soft_star, CELLS.cross_glint], size: 0.3, life: 0.7, spread: 0.02, rise: 0.02 }],
  86: [handGlints([[0.88, 0.88, 0.9], [0.6, 0.6, 0.65], [0.33, 0.33, 0.37], [0.72, 0.72, 0.75]], { rate: 30, rise: 0.7, window: [0.3, 1.1] })],
  59: [handGlints([[0.65, 0.35, 1], [0.4, 0.95, 0.9], [0.55, 0.6, 1], [0.3, 0.85, 0.8]], { rate: 30, rise: 0.7, window: [0.3, 1.1] })],
  90: [feetCloud(BLACK)],
  94: [fireFeet([1, 2], 0.55, 10)],
  100: [fireFeet()],
  105: [fireFeet()],
  111: [fireFeet()],
  116: [
    feetCloud([[0.28, 0.04, 0.45], [0.2, 0.03, 0.35]]),
    { at: "skin", style: "glint", rate: 8, tints: [[1, 0.35, 0.75], [1, 0.55, 0.9]], cells: [CELLS.soft_star, CELLS.cross_glint], size: 0.28, life: 0.8, between: [0.05, 0.9] },
  ],
};

/** What a monster does when it strikes, by monster id. */
export const MONSTER_STRIKES: Readonly<Record<number, readonly Strike[]>> = {
  7: [{ k: "lunge", seconds: 0.8, reach: 0.8, gap: 0.9 }],
  17: [{ k: "lunge", seconds: 0.8, reach: 0.8, gap: 0.9 }],
  70: [{ k: "lunge", seconds: 0.8, reach: 0.8, gap: 0.9 }],
  74: [{ k: "lunge", seconds: 0.8, reach: 0.8, gap: 0.9 }],
  // the Demon Shield dashes out and back like every static monster (1.4.1, the user: no turns about its own axis any more)
  67: [{ k: "lunge", seconds: 0.8, reach: 0.8, gap: 0.9 }],
  // the mask flies at the party, wraps it in black smoke at the highest point and flies back
  56: [
    { k: "lunge", seconds: 1, reach: 0.95, gap: 0.7, hold: 0.3 },
    { k: "envelop", tints: BLACK, count: 26, size: 1.6, life: 1.8, peak: 0.78, after: 0.3 },
  ],
  58: [{ k: "envelop", tints: GREEN_GAS, count: 26, size: 1.6, life: 1.8, peak: 0.6, after: 0.25 }],
  // the Bilge Wyrm spits its poison: a green cloud flies from its open mouth to the party and wraps it
  21: [
    { k: "stream", from: { x: 0, y: 0.21, z: 0.42 }, style: "cloud", tints: GREEN_GAS, count: 14, over: 0.5, flight: 0.45, size0: 0.4, size1: 1.5, peak: 0.7, spread: 0.5, delay: 0.1 },
    { k: "envelop", tints: GREEN_GAS, count: 30, size: 1.7, life: 1.9, peak: 0.62, after: 0.5 },
  ],
  // the Curse Witch shoots dark and black blinking motes from her hands at the party
  77: [{ k: "stream", from: [{ joint: "rhand" }, { joint: "lhand" }], style: "glint", cells: [CELLS.soft_star, CELLS.cross_glint, CELLS.frost_glint], tints: [[0.02, 0.02, 0.03], [0.18, 0.18, 0.2], [0.3, 0.3, 0.33], [0.05, 0.04, 0.07]], count: 44, over: 0.8, flight: 0.5, size0: 0.4, size1: 0.8, peak: 1, spread: 0.5, delay: 0.25 }],
  // the Serpent Hypnotist: light violet wisps leave its eyes in a corkscrew, then fade
  10: [{ k: "stream", from: SERPENT_EYES, style: "glint", cells: [CELLS.magic_wisp], tints: [[0.82, 0.65, 1], [0.92, 0.8, 1], [0.75, 0.55, 1]], count: 30, over: 0.8, flight: 0.6, size0: 0.28, size1: 0.12, peak: 1, spread: 0.3, delay: 0.2, swirl: 0.12 }],
  // X-52: the barrels of its left weapon (the holes of the ring) spit fire
  35: [{ k: "muzzle", at: X52_MUZZLE, bursts: 5, gap: 0.11, size: 0.16, delay: 0.2 }],
  // the Elder Dragon breathes fire from its snout
  83: [{ k: "stream", from: { x: 0.686, y: -0.03, z: 1 }, style: "puff", cells: [CELLS.fire_puff_a, CELLS.fire_puff_b, CELLS.flame_cloud_a], tints: [[1, 0.55, 0.12], [1, 0.7, 0.2], [1, 0.4, 0.08]], count: 26, over: 0.6, flight: 0.45, size0: 0.35, size1: 1.4, peak: 0.7, spread: 0.45, delay: 0.1 }],
  // the Howling Idol screams: rings of sound grow out of its mouth and race at the party
  62: [{ k: "stream", from: { x: 0, y: -0.12, z: 0.22 }, style: "ring", cells: [CELLS.ring_soft], tints: [[1, 1, 1]], count: 5, over: 0.8, flight: 0.6, size0: 0.15, size1: 2, peak: 0.5, spread: 0.1, delay: 0.1 }],
  // the Silver Dragon breathes ice: snowflakes only, half the size they were (1.4.1, the user)
  33: [{ k: "stream", from: { x: -0.08, y: 0.14, z: 0.42 }, style: "puff", cells: [CELLS.snowflake], tints: [[0.7, 0.9, 1], [0.9, 1, 1]], count: 24, over: 0.55, flight: 0.45, size0: 0.075, size1: 0.225, peak: 0.9, spread: 0.4, delay: 0.1 }],
};

/**
 * 1.4.1 (the user): every static monster of Fantastic Islands (no attack clip) comes at the party and goes back when it strikes, with the lunge of this table unless its own entry of `MONSTER_STRIKES` has one.
 * It takes less than an attack clip (1.1 s), so that the turn of the monsters never waits for it.
 */
export const STATIC_LUNGE: Extract<Strike, { k: "lunge" }> = { k: "lunge", seconds: 0.8, reach: 0.8, gap: 0.9 };

export { CELLS as EMIT_CELLS, GLINTS as EMIT_GLINTS };
