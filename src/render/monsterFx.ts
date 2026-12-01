/**
 * What a living monster lets off its body (user, 29. 11. 2026, bug_fix_88; Fantastic Islands' cold breath, `breath.ts`, was the model): flames and sparks, drops of lava, clouds of cold, drops and bubbles of acid, wisps.
 * Pure data: the table says which kind each monster of the monster table has, `Effects.aura` (`render/fx.ts`) makes the particles, `Game.auraFx` hands it the body of every monster in reach. The ids of the
 * extension (92 and up) only ever meet a view in Fantastic Islands, so one table serves both versions.
 */
export type AuraKind = "lava" | "lavadrip" | "cold" | "acid" | "drip" | "bubbles" | "wisps" | "flame";

/** The box of a monster's body in the world: where its feet stand, how tall it is, and how far from its middle its skin is. */
export interface AuraBody {
  x: number;
  z: number;
  floor: number;
  height: number;
  radius: number;
  /** In the world: the points where acid drips off the monster (`ACID_DRIPS`), turned and scaled with it. */
  drips?: { x: number; y: number; z: number }[];
}

/**
 * Where the green slime of a model ends, so that the drops of acid fall from there (bug_fix_89, the user): in model units from the model's origin, `x` to its side (model +x is the viewer's left when it faces
 * the party), `y` up, `z` forward. Measured with a grid laid over the model (`DIST=3 ID=<id> tools/dev` idea: project model points onto the screen and read where the strands of slime end). Bog Toad: the strands
 * from its mouth down its chest and belly; Thorn Creeper: the strand under its jaws; Swamp Basilisk: the threads that hang from its chin.
 */
export const ACID_DRIPS: Readonly<Record<number, readonly { x: number; y: number; z: number }[]>> = {
  // (bug_fix_91, the user: fewer drops, one or two a second, from the middle of the mouth at the height of its lower edge. Measured at the lower lip with `tools/dev/check-mouth.ts` (x 0.17 to 0.24, y 1.39 to 1.40, z 0.16 to 0.20 on the skin);
  // the point lies 0.1 in front of it, so that the drop falls in front of the chest and not along it)
  99: [{ x: 0.2, y: 1.38, z: 0.3 }],
  95: [{ x: 0.21, y: 1.1, z: 0.3 }, { x: 0.28, y: 1.3, z: 0.3 }],
  108: [{ x: 0.54, y: 1.55, z: 0.7 }, { x: 0.47, y: 1.6, z: 0.7 }, { x: 0.6, y: 1.58, z: 0.7 }],
};

/**
 * Where the drops of lava fall from (`lavadrip`; bug_fix_91, the user: the Magma Crawler's drops came out of its body and partly lay inside it): the lower jaw of its open mouth, in model units like `ACID_DRIPS`, 0.03 in front of
 * the skin (measured with `tools/dev/check-mouth.ts`: x 0.51 to 0.55, y 1.17 to 1.19, z 0.65 to 0.67 at the jaw; the chest below lies behind it at z 0.46).
 */
export const LAVA_DRIPS: Readonly<Record<number, readonly { x: number; y: number; z: number }[]>> = {
  100: [{ x: 0.53, y: 1.17, z: 0.7 }],
};

/** Monsters this close to the party (units) throw off particles; the others are out of sight. */
export const AURA_REACH = 24;

/**
 * The kinds by id in the monster table (the first flames of the fire monsters, standing pictures, were taken out again in bug_fix_89; the Blaze Elemental burns again with the animated flipbook of Fantastic Islands, `flame`). Cold: the Cryo Spore and the cold creatures of Fantastic Islands that do not
 * breathe a cloud (Frost Imp, Frost Shade, Frost Giant, Frost Golem, Frost Giant King, Winter Queen: the Rime Wolf and the Frost Wyrm have `BREATH_MOUTHS`); acid: what spits, oozes or stings poison (Dragon Worm,
 * Scorpia, Plasmoid, Toxic worm, Venom Bloom); drip and bubbles: Thorn Creeper, Bog Toad and Swamp Basilisk, whose drops fall from where their slime ends (`ACID_DRIPS`); wisps: the ghosts (Ghost, Phantom, Mystic cloud, Sprite); lava: Cinder Beetle, Magma Crawler, Hellhound, Magma Titan.
 */
export const MONSTER_AURAS: Readonly<Record<number, readonly AuraKind[]>> = {
  // Classic (26 is the Fire Stalker there and the Blaze Elemental in Fantastic Islands: only that version has the flame picture, `Effects.aura` "flame" draws nothing without it)
  11: ["cold"],
  21: ["acid"],
  26: ["flame"],
  28: ["wisps"],
  48: ["wisps"],
  55: ["wisps"],
  58: ["acid"],
  61: ["acid"],
  68: ["wisps"],
  70: ["acid"],
  // Fantastic Islands
  92: ["cold"],
  94: ["lava"],
  95: ["drip", "bubbles"],
  99: ["drip", "bubbles"],
  100: ["lavadrip"],
  101: ["cold"],
  102: ["acid"],
  103: ["cold"],
  104: ["cold"],
  105: ["lava"],
  106: ["cold"],
  108: ["drip", "bubbles"],
  109: ["cold"],
  111: ["lava"],
};
