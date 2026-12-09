/**
 * Monsters whose model is a file of the user's own (`tools/assets/sources/models`, `new:` = that folder) and not the animated glb of the old game. Pure data: the asset pipeline
 * (`buildMonsters`) and the tests read it. The user's files carry the Mixamo rig (`mixamorig:RightHand`, joints in metres) where the old ones have `RightHand` in centimetres.
 */
/**
 * How an item lies in a hand of a Mixamo-rigged model, fixed (`MIXAMO_GRIP` of `render/equipment.ts` holds the same numbers for the swords of Classic): `rotation` is the quaternion (x, y, z, w) of the item in the
 * joint's frame, `position` its place in the old rig's centimetres, `scale` the item's size (the joint's units, metres). Measured with `tools/dev/check-grip.ts`, which prints them.
 */
export interface MonsterGrip {
  rotation: readonly [number, number, number, number];
  position: readonly [number, number, number];
  scale?: number;
}

export interface UserMonsterModel {
  /** `new:<file without .glb>`. */
  file: string;
  /** The static model (`wpn_*`) the monster holds in its right hand in place of the one of the old table (`anim_weapon`): a figure of Fantastic Islands that the old game never armed. */
  weapon?: string;
  /** Where the monster's items lie in its hands, by hand, in place of the plain fit (a model whose hands the old numbers do not suit). */
  grips?: Partial<Record<"right" | "left", MonsterGrip>>;
  /** The turn (degrees, clockwise seen from above) an attack clip is drawn with so that the shot points at the party (`ATTACK_TURN` of `render/monsters.ts` holds the old Archer's 120): measured as the direction from the draw hand to the bow hand in the clip. */
  attackTurn?: number;
  /**
   * A static model that stands in water (the Abyss Kraken, 1.3.4): the share of its height (0 = the lowest point, 1 = the top) at which the water reaches in the deepest position of its bob. The model is sunk by
   * that much, so the lower edge of its beak stays at the surface and never goes under it. Only where the monster stands at the water height (`WATER_HEIGHT`), not on the floor of the showcase.
   */
  waterline?: number;
  /** World scale of the model (the old `anim_scale`). */
  scale: number;
  /** Turns the model about the vertical axis (degrees) when it is built, for a file whose figure does not face +z (every monster model must; check with `tools/dev/check-new-monsters.ts`). */
  rotateY?: number;
  /** Clips of the file to rename when it is built (`from` -> `to`), for a rig whose clips the renderer does not know (it looks for `Alert`, `Walking`, `Running`, `Dead` and the attack names). */
  clips?: Readonly<Record<string, string>>;
  /** An animated file whose origin is the middle of the figure and not its feet: it is lifted by its lowest point when it is built (a static one is lifted by the renderer). */
  groundIt?: boolean;
}

/**
 * The models of the monsters that only Fantastic Islands has (`docs/MONSTER_1.2.xlsx`, ids 92 to 116): the user's files in `tools/assets/sources-packs/fantastic/models` (`file` is `new:<name>`, built
 * by `npx tsx tools/assets/build-models.ts --pack=fantastic --monster=<ids>` into the pack, never into Classic's folder). Four of them have no skeleton (the Cinder Beetle, the Crypt Rat, the Rime
 * Wolf, the Frost Wyrm): they stand and bob like the static models of the old game (`animated` of the registry is false for them).
 */
export const FANTASTIC_MONSTER_MODELS: Readonly<Record<number, UserMonsterModel>> = {
  92: { file: "new:Frost_Imp", scale: 1.012 },
  // (1.3.8: a new file of 4. 12. 2026 with a walk clip as well)
  93: { file: "new:Crypt_Rat", scale: 1.4, clips: { dog_walk: "Walking", leopard_skill_feipu: "Left_Slash", wolf_dead: "Dead", wolf_idle: "Alert" }, groundIt: true },
  94: { file: "new:Cinder_Beetle", scale: 1.2 },
  95: { file: "new:Thorn_Creeper", scale: 1.2 },
  // (bug_fix_91: the scythe stands out from the body and leans forward; checked against the attack clip, where the shaft no longer runs through the head and the chest)
  96: { file: "new:Hollow_Scarecrow", scale: 1.3, grips: { right: { rotation: [0.2003, -0.0038, 0.9746, -0.0999], position: [12.81, 25.19, -14.46], scale: 0.72 } } },
  // (1.3.2: a new file with a rig; its clips are named after the animals they come from, so they are given the names the renderer looks for: the walk, the run, the pounce as the attack, the squat as the idle, the death)
  // (1.3.8: a new file of 4. 12. 2026: the idle is now `cat_idle`, the run and the squat are gone)
  97: { file: "new:Rime_Wolf", scale: 1.3, clips: { dog_walk: "Walking", wolf_dead: "Dead", leopard_skill_feipu: "Left_Slash", cat_idle: "Alert" }, groundIt: true },
  // (1.3.5: 10 % bigger)
  98: { file: "new:Ash_Cultist", scale: 1.32 },
  99: { file: "new:Bog_Toad", scale: 1.2, rotateY: 60 },
  100: { file: "new:Magma_Crawler", scale: 1.2 },
  101: { file: "new:Frost_Shade", scale: 1.4 },
  102: { file: "new:Venom_Bloom", scale: 1.5 },
  103: { file: "new:Frost_Giant", scale: 2 },
  104: { file: "new:Frost_Golem", scale: 2.2 },
  // (1.3.5: a new file with a rig, its clips named after the animals like the Rime Wolf's: the walk, the pounce as the attack, the squat as the idle, the death)
  105: { file: "new:Hellhound", scale: 1.4, clips: { dog_walk: "Walking", wolf_dead: "Dead", leopard_skill_feipu: "Left_Slash", dog_dog_squat: "Alert" }, groundIt: true },
  106: { file: "new:Frost_Giant_King", scale: 2.34 },
  107: { file: "new:Hex_Warlock", scale: 1.3 },
  // (1.3.6: a new file with a rig and the clips of animals, named like the Hellhound's: the walk, the whip of the tail as the attack, the cat's idle, the death)
  108: { file: "new:Swamp_Basilisk", scale: 2.4, clips: { cat_idle: "Alert", dog_walk: "Walking", leopard_skill_shuaiwei1: "Left_Slash", wolf_dead: "Dead" }, groundIt: true },
  109: { file: "new:Winter_Queen", scale: 1.5 },
  // (1.3.5: the Paladin's sword, `wpn_sword3`, in the right hand, held like the Castle Guard's)
  110: { file: "new:Doom_Knight", scale: 1.8, weapon: "wpn_sword3", grips: { right: { rotation: [0.7512, 0.6259, 0.1373, 0.1584], position: [22.48, 0.33, 11.58], scale: 0.4 } } },
  111: { file: "new:Magma_Titan", scale: 1.944 },
  112: { file: "new:Storm_Giant", scale: 2.4 },
  113: { file: "new:Elder_Treant", scale: 2.106 },
  // (bug_fix_88: 0 turns the wyrm's head to the party and shows its body from the side; 90, the value before, showed the head in profile looking past the party. An explicit 0 counts in the pipeline: it replaces the turn that the file carries on its root node)
  114: { file: "new:Frost_Wyrm", scale: 2, rotateY: 0 },
  115: { file: "new:Treant_King", scale: 2.2 },
  // (1.3.5: 20 % smaller)
  116: { file: "new:Void_Horror", scale: 1.872 },
};

/**
 * The models that Fantastic Islands draws in place of those of Classic's monsters 1 to 26 (version 1.3.2, `.ignore/fantastic_island_monsters`, prompts in `docs/MONSTER_2.3_Prompts.md`, which replaced 2.2): new figures with
 * new names (`names.json` of the pack). Same build as `FANTASTIC_MONSTER_MODELS` (pack only, `--monster=<ids>`); the pack's register is merged over Classic's, so Classic keeps its models. The scales start at
 * those of the old models and are tuned to the new figures (a skeleton's figure is 1.7 high at scale 1, a static one fills about 1.9).
 */
export const FANTASTIC_REPLACEMENT_MODELS: Readonly<Record<number, UserMonsterModel>> = {
  // (1.3.2, bug_fix_91: the Archer's new file names its shot `Archery_Shot_3`; the renderer's bow logic looks for `Archery_Shot_1`)
  // (1.3.5: the shot is turned 20 degrees back counter-clockwise, so that part of his face shows; the bow stands upright in the left fist, its belly away from him and the string towards him)
  1: {
    file: "new:Archer",
    scale: 1.3,
    rotateY: 0,
    attackTurn: 80,
    clips: { Archery_Shot_3: "Archery_Shot_1" },
    grips: { left: { rotation: [-0.5134, 0.2258, 0.7493, 0.3522], position: [4.48, 0.1, 18.51], scale: 0.4 } },
  },
  2: { file: "new:Barbarian", scale: 1.6 },
  // (1.3.5: 10 % bigger, and the Paladin's sword in the right hand, held like the Castle Guard's)
  3: { file: "new:Black_Knight", scale: 1.452, weapon: "wpn_sword3", grips: { right: { rotation: [0.7512, 0.6259, 0.1373, 0.1584], position: [22.48, 0.33, 11.58], scale: 0.4 } } },
  4: { file: "new:Water_Imp", scale: 1 },
  5: { file: "new:Gloom_Prowler", scale: 1.8 },
  6: { file: "new:Tallow_Husk", scale: 1.1 },
  7: { file: "new:Rune_Fist", scale: 1 },
  // bug_fix_91, the grips (`tools/dev/check-grip.ts`): the sword in the right hand points up and out (its tip away from the body), the shield on the left arm faces the party (turned a quarter circle about the vertical axis)
  8: {
    file: "new:Castle_Guard",
    scale: 1.4,
    grips: {
      // 1.3.5: the hilt lies in front of the fist (the blade crosses in front of the hand), the shield is turned a quarter circle about its own vertical axis: it stands on edge at his side and no longer covers his body in the attack
      right: { rotation: [0.7512, 0.6259, 0.1373, 0.1584], position: [28.94, 8.25, 11.11], scale: 0.4 },
      left: { rotation: [0.9862, -0.0255, 0.0138, -0.1632], position: [-7.94, 7.38, 0.17], scale: 0.4 },
    },
  },
  9: { file: "new:Moon_Cleric", scale: 1.4 },
  // (1.3.5: the Serpent Prophet's former staff, `wpn_stick`, in the right fist)
  10: { file: "new:Serpent_Hypnotist", scale: 1.4, weapon: "wpn_stick", grips: { right: { rotation: [0.8313, 0.3876, 0.3967, -0.037], position: [0, 6, 0], scale: 0.8 } } },
  11: { file: "new:Cryo_Spore", scale: 1 },
  // (the Jester holds the Goblin's sword, `wpn_sword1`; Classic's Cursed Fool holds nothing)
  12: { file: "new:Hexed_Jester", scale: 1.4, weapon: "wpn_sword1", grips: { right: { rotation: [0.8543, 0.4841, 0.165, -0.093], position: [21.26, -8.81, 0.49], scale: 0.4 } } },
  14: { file: "new:Nightmare_Steed", scale: 1.3 },
  15: { file: "new:Venom_Homunculus", scale: 1.4, rotateY: 15 },
  16: { file: "new:Plague_Locust", scale: 1.5 },
  17: { file: "new:Stillfang_Viper", scale: 1.3 },
  18: { file: "new:Rhino_Beetle", scale: 2.4 },
  19: { file: "new:No_Tail_Rex", scale: 1.6 },
  // (the shield is 40 % smaller than the old one, scale 0.24 instead of 0.4)
  20: {
    file: "new:Dragonkin",
    scale: 1.4,
    grips: {
      // (1.3.5: the sword turned 20 degrees further out, the shield 40 degrees upright)
      right: { rotation: [0.7834, 0.5929, 0.0698, -0.1726], position: [24.32, -1.85, -4.3], scale: 0.4 },
      left: { rotation: [0.6645, 0.3666, -0.5996, -0.2541], position: [-8.05, 5.78, -0.44], scale: 0.24 },
    },
  },
  // (1.3.18: a new, static file of 9. 12. 2026 named `Bilge_Worm`, half the size of the old one (±0.5 instead of ±1), so the scale doubles: 3.9 keeps the world size of the old file at 1.95; `Bilge_Wyrm.glb` is no longer used)
  21: { file: "new:Bilge_Worm", scale: 3.9 },
  // (1.3.18: a new file of 9. 12. 2026, half the size of the old one (±0.47 instead of ±0.95), so the scale doubles: 3.0 is the world size the user had set for the old file in the grip editor (1.5 × 2); that saved size is gone)
  22: { file: "new:Pulse_Sentinel", scale: 3 },
  // (1.3.4: the Nightmarish Jellyfish replaces the Lunatic Eye; the file `Lunatic_Eye.glb` is no longer used)
  23: { file: "new:Nightmarish_Jellyfish", scale: 1.5 },
  // (the staff stands in the fist and leans out, its upper end away from the body)
  24: { file: "new:Evil_Ranger", scale: 1.4, grips: { right: { rotation: [0.8478, 0.3249, 0.4092, -0.0906], position: [0, 6, 0], scale: 0.8 } } },
  25: { file: "new:Fire_Lizard", scale: 1.6 },
  26: { file: "new:Blaze_Elemental", scale: 1.7 },
  // bug_fix_91 (1.3.2): four more of Classic's monsters get new figures in Fantastic Islands (the Ghoul, the Lich, the Mad Dwarf and the Serpent Prophet, Classic's Cult Leader; the user's files `.ignore/029_ghoul.glb`, `038_lich.glb`, `039_mad_dwarf.glb`, `081_serpent_prophet.glb`)
  // (1.3.5: 10 % bigger)
  // (1.3.7: the Ghoul is the Zombie Fox, a new file of 3. 12. 2026, `.ignore/20261203_monster/029_Zombie_Fox.glb`)
  // (a file with a rig and the clips of animals, mapped like the Rime Wolf's: the idle, the walk, the pounce as the attack, the death; it is half as long as the wolf's file, so the scale is higher)
  29: { file: "new:Zombie_Fox", scale: 2.6, clips: { fox_mon_xiaohuli_01_idle: "Alert", fox_mon_xiaohuli_01_walk: "Walking", leopard_skill_feipu: "Left_Slash", wolf_dead: "Dead" }, groundIt: true },
  // (1.3.4: the Lich holds the user's skull staff, `wpn_skull_staff`, in the right fist)
  38: { file: "new:Lich", scale: 1.4, weapon: "wpn_skull_staff", grips: { right: { rotation: [0.8478, 0.3249, 0.4092, -0.0906], position: [0, 6, 0], scale: 0.8 } } },
  // (1.3.4: the user's `Hammer.glb`, held upright by the haft's lower end like the staffs; the old fit left the new hammer's head floating beside him)
  // (1.3.7: the Mad Dwarf is the Bone Dog, `039_Bone_Dog.glb`)
  39: { file: "new:Bone_Dog", scale: 2.8, clips: { cat_idle: "Alert", dog_walk: "Walking", leopard_skill_feipu: "Left_Slash", wolf_dead: "Dead" }, groundIt: true },
  // (1.3.5: the skull staff in place of the stick; the stick went to the Serpent Hypnotist)
  81: { file: "new:Serpent_Prophet", scale: 1.4, weapon: "wpn_skull_staff", grips: { right: { rotation: [0.8153, 0.4515, 0.2561, -0.2568], position: [0, 6, 0], scale: 0.8 } } },
  // 1.3.4 (30. 11. 2026, the user's files `.ignore/20261130_monster`; the numbers in their file names are partly wrong, the names are right: `040_Abyss_Kraken` is the Octobeast (50), `075_nightmarish_octopus` the
  // Eye Master (84), `084_nightmarish_jellyfish` the Evil Eye (23)). Scales start at those of the old models; the figures with a rig are 1.7 high at scale 1, the static ones (dragon, kraken, octopus, jellyfish) fill about 1.
  33: { file: "new:Silver_Dragon", scale: 4 },
  // (the Guardian holds the sapphire sword, the Devil the devil's dagger: the grips start at the Castle Guard's sword and are tuned with `tools/dev/check-grip.ts`)
  // (1.3.5: the sword was held by its blade; turned over, the hilt in the fist, the tip up and out)
  34: { file: "new:Guardian", scale: 1.6, weapon: "wpn_saphire_sword", grips: { right: { rotation: [-0.1782, 0.813, -0.3581, -0.4231], position: [15.35, -7.1, 23.09], scale: 0.72 } } },
  41: { file: "new:Pit_Demon", scale: 1.6 },
  // (1.3.5: the dagger was upside down and hung above the hand; blade up, the hilt in the fist)
  42: { file: "new:Devil", scale: 1.4, weapon: "wpn_devil_dagger", grips: { right: { rotation: [0.1953, -0.4573, 0.0153, 0.8674], position: [17.59, -2.23, 18.83], scale: 0.4 } } },
  43: { file: "new:Medusa", scale: 1.3 },
  // (1.3.5: the axe stands up, its head above the fist, tipped out; the haft ends in the hand)
  45: { file: "new:Minotaur", scale: 1.6, grips: { right: { rotation: [0.7776, -0.0288, 0.4562, -0.4317], position: [18.27, -6.63, -21.74], scale: 0.4 } } },
  // (the lower edge of the beak lies at 69 % of the model's height, measured in front views; 68 % keeps it a hair above the water at the bottom of the bob)
  50: { file: "new:Abyss_Kraken", scale: 2.7, waterline: 0.68 },
  // (1.3.5: 10 % bigger)
  // (1.3.5: the Paladin, a model of Classic too (`USER_MONSTER_MODELS`), holds his sword and shield like the Castle Guard in Fantastic Islands)
  54: {
    file: "new:Evil_Paladin",
    scale: 1.4,
    grips: {
      right: { rotation: [0.7512, 0.6259, 0.1373, 0.1584], position: [22.48, 0.33, 11.58], scale: 0.4 },
      left: { rotation: [0.9862, -0.0255, 0.0138, -0.1632], position: [-7.94, 7.38, 0.17], scale: 0.4 },
    },
  },
  77: { file: "new:Curse_Witch", scale: 1.43 },
  84: { file: "new:Nightmarish_Octopus", scale: 1.9 },
  85: { file: "new:Minotaur_King", scale: 1.9, grips: { right: { rotation: [0.7776, -0.0288, 0.4562, -0.4317], position: [18.27, -6.63, -21.74], scale: 0.4 } } },
  // 1.3.5 (1. 12. 2026, `.ignore/20261201_monster`): the Colossus Crab replaces the Kudo Crab; a static model, 0.86 wide (the old crab was 2 wide at scale 1.8)
  37: { file: "new:Colossus_Crab", scale: 3 },
  // 1.3.6 (2. 12. 2026, `.ignore/20261202_monster`): ten more of Classic's monsters get new figures in Fantastic Islands (the Goblin, the Giant Roach, the Toxic Ooze, the Frost Sorcerer, the Hex Sprite, the Troll,
  // the Death Vulture, the Wild Fungus, the Mummy King, the Vampire King); the files of 4, 6, 15, 29, 96, 108 and 112 are new versions of figures that were already here. The scales start at those of the old models and are tuned
  31: { file: "new:Goblin", scale: 1.4, rotateY: 80 },
  52: { file: "new:Giant_Roach", scale: 1.7 },
  58: { file: "new:Toxic_Ooze", scale: 2 },
  66: { file: "new:Frost_Sorcerer", scale: 1.4 },
  68: { file: "new:Hex_Sprite", scale: 1, rotateY: 60 },
  72: { file: "new:Troll", scale: 1.6 },
  75: { file: "new:Death_Vulture", scale: 1.6 },
  78: { file: "new:Wild_Fungus", scale: 1.2 },
  90: { file: "new:Vampire_King", scale: 1.7, rotateY: 40 },
  // 1.3.6 (2. 12. 2026, `.ignore/20261202_monster_2`): five more of Classic's monsters get new figures in Fantastic Islands (the Ogre, the Orc Warrior, the Shadow Rogue, the Skeleton, the Elite Ninja); the files of 2, 3, 8, 18, 19, 26, 38,
  // 99 and 104 are new versions of figures that were already here. The scales start at those of the old models.
  51: { file: "new:Ogre", scale: 1.6 },
  53: { file: "new:Orc", scale: 1.7 },
  63: { file: "new:Shadow_Rogue", scale: 1.3 },
  64: { file: "new:Skeleton", scale: 1.3 },
  // (the file has two attack clips with names of its own, a spin jump and a high kick: the kick is the attack the renderer plays)
  65: { file: "new:Elite_Ninja", scale: 1.3, clips: { Step_in_High_Kick: "Left_Slash" } },
  // 1.3.7 (3. 12. 2026, `.ignore/20261203_monster`): the Priest of Moo and the Moo Master get new figures (the Cultist, the Cult Leader); the Mummy King (87) is Classic's again, his file of 1.3.6 is gone; the files of 29, 39 and 111 are new versions.
  59: { file: "new:Cultist", scale: 1.3 },
  86: { file: "new:Cult_Leader", scale: 1.5 },
  // (1.3.9: the Terminator (69) is Classic's static robot again; his rigged figure of 1.3.8 is gone)
  // 1.3.18 (9. 12. 2026, `.ignore/20261209`): twelve more of Classic's monsters get new figures in Fantastic Islands (the X-52, the Venom Mantis, the Mana Mist, the Mask of Insanity, the Piranha, the Reaper, the Scorpion Folk,
  // the Howling Idol, the Demon Shield, the Toxic Worm, the Zombie, the Siege Automaton); the Pulse Sentinel (22) got a new file. The static ones are ±0.5 wide, the rigged ones 1.9 high at scale 1; the scales start at the
  // world size of the old models.
  35: { file: "new:X-52", scale: 2.5 },
  40: { file: "new:Venom_Mantis", scale: 1.4 },
  48: { file: "new:Mana_Mist", scale: 1.8 },
  56: { file: "new:Mask_of_Insanity", scale: 1 },
  57: { file: "new:Piranha", scale: 2.4 },
  60: { file: "new:Reaper", scale: 1.5 },
  61: { file: "new:Scorpion_Folk", scale: 1.3 },
  62: { file: "new:Howling_Idol", scale: 1.4 },
  67: { file: "new:Demon_Shield", scale: 2.1 },
  70: { file: "new:Toxic_Worm", scale: 2.6 },
  80: { file: "new:Zombie", scale: 1.4 },
  88: { file: "new:Siege_Automaton", scale: 1.8 },
  // (1.3.18, the second batch of 9. 12. 2026: the Wizard (79) is a rigged figure with the clips Running, Walking, Alert, Dead and `mage_soell_cast_7`, which the renderer knows; the Champion Jouster (89, Classic: the Top Jouster)
  // is a rigged figure too. His table scale is 1 although `SIZE_FACTOR` of the renderer makes it 1.7 for him (a factor made for Classic's static model whose registry says 1): the grip editor's saved size of 1.6 is what is drawn)
  79: { file: "new:Wizard", scale: 1.3 },
  89: { file: "new:Champion_Jouster", scale: 1 },
};

export const USER_MONSTER_MODELS: Readonly<Record<number, UserMonsterModel>> = {
  // 1.3.5 (1. 12. 2026, `.ignore/20261201_monster`, both versions): the Cyclops and the Cyclops King (new files with a Mixamo rig) keep the scales of their old models (1.9, 2.1)
  13: { file: "new:Cyclops", scale: 1.9 },
  82: { file: "new:Cyclops_King", scale: 2.1 },
  // 62nd playtest, points 1 and 2 (15. 11. 2026): the Evil Paladin (54) and the Evil Wizard (79, a static cloud-rider before)
  54: { file: "new:Evil_Paladin", scale: 1.4 },
  79: { file: "new:Evil_Wizard", scale: 1.3 },
  // bug_fix_79 (22. 11. 2026): the Evil Ranger (24, a staff in his hand) and the Black Knight (3); both keep the scale of their old models (1.4, 2.2). The user's files `.ignore/Evil_Ranger.glb` (a horned knight in black plate) and `.ignore/Black_Knight.glb` (a hooded man in a cloak) hold the
  // other one's figure, so the sources carry the names of what they show
  24: { file: "new:Evil_Ranger", scale: 1.4 },
  3: { file: "new:Black_Knight", scale: 2.2 },
};
