/**
 * What a living monster lets off its body (user, 29. 11. 2026, bug_fix_88; Fantastic Islands' cold breath, `breath.ts`, was the model): flames and sparks, drops of lava, clouds of cold, drops and bubbles of acid, wisps.
 * Pure data: the table says which kind each monster of the monster table has, `Effects.aura` (`render/fx.ts`) makes the particles, `Game.auraFx` hands it the body of every monster in reach. The ids of the
 * extension (92 and up) only ever meet a view in Fantastic Islands, so one table serves both versions.
 */
export type AuraKind = "flames" | "lava" | "cold" | "acid" | "wisps";

/** The box of a monster's body in the world: where its feet stand, how tall it is, and how far from its middle its skin is. */
export interface AuraBody {
  x: number;
  z: number;
  floor: number;
  height: number;
  radius: number;
}

/** Monsters this close to the party (units) throw off particles; the others are out of sight. */
export const AURA_REACH = 24;

/**
 * The kinds by id in the monster table. Flames: the monsters of fire (Fire Lizard, Fire Stalker, Mini Dragon, Dragon Lord, Major Demon); cold: the Cryo Spore and the cold creatures of Fantastic Islands that do not
 * breathe a cloud (Frost Imp, Frost Shade, Frost Giant, Frost Golem, Frost Giant King, Winter Queen: the Rime Wolf and the Frost Wyrm have `BREATH_MOUTHS`); acid: what spits, oozes or stings poison (Dragon Worm,
 * Scorpia, Plasmoid, Toxic worm, Thorn Creeper, Bog Toad, Venom Bloom, Swamp Basilisk); wisps: the ghosts (Ghost, Phantom, Mystic cloud, Sprite); lava: Cinder Beetle, Magma Crawler, Hellhound, Magma Titan.
 */
export const MONSTER_AURAS: Readonly<Record<number, readonly AuraKind[]>> = {
  // Classic
  11: ["cold"],
  21: ["acid"],
  25: ["flames"],
  26: ["flames"],
  28: ["wisps"],
  41: ["flames"],
  44: ["flames"],
  48: ["wisps"],
  55: ["wisps"],
  58: ["acid"],
  61: ["acid"],
  68: ["wisps"],
  70: ["acid"],
  83: ["flames"],
  // Fantastic Islands
  92: ["cold"],
  94: ["lava"],
  95: ["acid"],
  99: ["acid"],
  100: ["lava"],
  101: ["cold"],
  102: ["acid"],
  103: ["cold"],
  104: ["cold"],
  105: ["lava"],
  106: ["cold"],
  108: ["acid"],
  109: ["cold"],
  111: ["lava"],
};
