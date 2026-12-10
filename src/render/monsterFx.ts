import type { Ruleset } from "../core/ruleset";

/**
 * What a living monster lets off its body (user, 29. 11. 2026, bug_fix_88; Fantastic Islands' cold breath, `breath.ts`, was the model): flames and sparks, drops of lava, clouds of cold, drops and bubbles of acid, wisps.
 * Pure data: the table says which kind each monster of the monster table has, `Effects.aura` (`render/fx.ts`) makes the particles, `Game.auraFx` hands it the body of every monster in reach. The ids of the
 * extension (92 and up) only ever meet a view in Fantastic Islands, so one table serves both versions; what only Fantastic Islands' versions of Classic's monsters throw off is in `FANTASTIC_AURAS` (1.3.5).
 * `slimedrip`: rare green drops from the ends of the slime threads (`ACID_DRIPS`); `sparkle`: motes of light round the body like those of a portal; `tentacle`: turquoise motes at the points of `SPARKLE_POINTS`;
 * `mist` (1.3.18): violet clouds that swirl round the points of `SPARKLE_POINTS` and golden glints that blink there (the Mana Mist's two eyes).
 */
export type AuraKind = "lava" | "lavadrip" | "cold" | "acid" | "drip" | "bubbles" | "wisps" | "slimedrip" | "sparkle" | "tentacle" | "flame" | "mist";

/** The box of a monster's body in the world: where its feet stand, how tall it is, and how far from its middle its skin is. */
export interface AuraBody {
  x: number;
  z: number;
  floor: number;
  /** 1.4.0: the height of the floor the game put the monster on, before its own lift and bob (the fire and the clouds at its feet stand on it). */
  ground: number;
  height: number;
  radius: number;
  /** In the world: the points where acid drips off the monster (`ACID_DRIPS`) or where it sparkles (`SPARKLE_POINTS`), turned and scaled with it. */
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
  108: [{ x: 0.54, y: 1.55, z: 0.7 }, { x: 0.47, y: 1.6, z: 0.7 }, { x: 0.6, y: 1.58, z: 0.7 }],
  // 1.3.5, the Plague Locust (16): the strands of slime from its jaws hang down its chest and end at 0.85 to 0.9 above the origin (the two lower ends measured at the chest, x 0.14 to 0.21, z 0.03 to 0.12; the points lie 0.1 in front of
  // it), and a strand from the tip of its body ends at 0.2
  16: [{ x: 0.15, y: 0.85, z: 0.22 }, { x: 0.21, y: 0.9, z: 0.2 }, { x: -0.05, y: 0.2, z: 0.05 }],
};

/**
 * Where the drops of lava fall from (`lavadrip`; bug_fix_91, the user: the Magma Crawler's drops came out of its body and partly lay inside it): the lower jaw of its open mouth, in model units like `ACID_DRIPS`, 0.03 in front of
 * the skin (measured with `tools/dev/check-mouth.ts`: x 0.51 to 0.55, y 1.17 to 1.19, z 0.65 to 0.67 at the jaw; the chest below lies behind it at z 0.46).
 */
export const LAVA_DRIPS: Readonly<Record<number, readonly { x: number; y: number; z: number }[]>> = {
  100: [{ x: 0.53, y: 1.17, z: 0.7 }],
};

/**
 * The places where a monster sparkles (`tentacle`), in model units like `ACID_DRIPS`: the Nightmarish Octopus' two glowing feelers, which curve up out of its head and bend down again (measured with `tools/dev/check-mouth.ts`
 * at five points of each arc, the left one is model +x), the right one is the mirror image.
 */
export const SPARKLE_POINTS: Readonly<Record<number, readonly { x: number; y: number; z: number }[]>> = {
  84: [
    { x: 0.17, y: 0.34, z: 0.05 }, { x: 0.25, y: 0.45, z: 0.15 }, { x: 0.29, y: 0.48, z: 0.19 }, { x: 0.385, y: 0.434, z: 0.054 }, { x: 0.447, y: 0.303, z: -0.063 },
    { x: -0.17, y: 0.34, z: 0.05 }, { x: -0.25, y: 0.45, z: 0.15 }, { x: -0.29, y: 0.48, z: 0.19 }, { x: -0.385, y: 0.434, z: 0.054 }, { x: -0.447, y: 0.303, z: -0.063 },
  ],
  // 1.3.18, the Mana Mist's two eyes (Fantastic Islands' model is nothing but a pair of eyes, the cloud round them is made here; the origin of a static model is the middle of its mesh, so y 0 is the eyes' height)
  48: [{ x: 0.3, y: 0, z: 0.08 }, { x: -0.3, y: 0, z: 0.08 }],
};

/** Monsters this close to the party (units) throw off particles; the others are out of sight. */
export const AURA_REACH = 24;

/**
 * The kinds by id in the monster table (the first flames of the fire monsters, standing pictures, were taken out again in bug_fix_89; the Blaze Elemental burns again with the animated flipbook of Fantastic Islands, `flame`). Cold: the Cryo Spore and the cold creatures of Fantastic Islands that do not
 * breathe a cloud (Frost Imp, Frost Shade, Frost Giant, Frost Golem, Frost Giant King, Winter Queen: the Rime Wolf and the Frost Wyrm have `BREATH_MOUTHS`); acid: what spits, oozes or stings poison (Dragon Worm,
 * Scorpia, Plasmoid, Toxic worm); drip and bubbles: Bog Toad and Swamp Basilisk, whose drops fall from where their slime ends (`ACID_DRIPS`); wisps: the ghosts (Ghost, Phantom, Mystic cloud, Sprite); lava: Cinder Beetle, Magma Crawler, Hellhound, Magma Titan.
 * 1.3.5 (the user): the Thorn Creeper and the Venom Bloom drip no more, they keep their bubbles.
 */
export const MONSTER_AURAS: Readonly<Record<number, readonly AuraKind[]>> = {
  // Classic
  11: ["cold"],
  21: ["acid"],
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
  95: ["bubbles"],
  99: ["drip", "bubbles"],
  100: ["lavadrip"],
  101: ["cold"],
  102: ["bubbles"],
  103: ["cold"],
  104: ["cold"],
  105: ["lava"],
  106: ["cold"],
  108: ["drip", "bubbles"],
  109: ["cold"],
  111: ["lava"],
};

/**
 * What Fantastic Islands' versions of Classic's monsters throw off in place of the entry of `MONSTER_AURAS` (1.3.5, the user): the Plague Locust (16) lets a green drop fall from the end of its slime threads now and
 * then, the Bilge Wyrm (21) has no drops and bubbles any more (it breathes a green cloud, `breath.ts`), the Nightmarish Jellyfish (23) is surrounded by motes of light like a portal, the Nightmarish Octopus (84)
 * sparkles turquoise at its two feelers. Classic's table is not touched. The Blaze Elemental (26, the Fire Stalker in Classic) burns with the animated flame flipbook of the pack (`flame`, `Effects.aura`).
 */
export const FANTASTIC_AURAS: Readonly<Record<number, readonly AuraKind[]>> = {
  16: ["slimedrip"],
  21: [],
  23: ["sparkle"],
  // (1.4.0, the user: the fire of the Blaze Elemental, the Cinder Beetle, the Hellhound and the Magma Titan burns on the floor round their feet and no drops of lava fall: `MONSTER_EMITTERS`)
  26: [],
  94: [],
  105: [],
  111: [],
  // (1.4.0, the user: the Ghost is wrapped in clouds of its own blues, no wisps and bubbles, and its eyes blink; the Hex Sprite has no bubbles; the Frost Sorcerer is as cold as the Frost Shade; the Silver Dragon is iced; the Scorpion Folk, the Bog Toad
  // and the Swamp Basilisk have no drops, the toad twice the bubbles: `MONSTER_EMITTERS` for what is new)
  28: [],
  33: ["cold"],
  61: ["bubbles"],
  66: ["cold"],
  68: [],
  99: ["bubbles", "bubbles"],
  108: ["bubbles"],
  // (1.3.18: the Mana Mist is a pair of eyes in Fantastic Islands, the mist round them is made of violet clouds and golden glints, `mist`)
  48: ["mist"],
  84: ["tentacle"],
};

/** What a monster of the table throws off in a version of the game. */
export function auraKinds(id: number, ruleset: Ruleset): readonly AuraKind[] {
  if (ruleset === "fantastic") {
    const own = FANTASTIC_AURAS[id];
    if (own) return own;
  }
  return MONSTER_AURAS[id] ?? [];
}
