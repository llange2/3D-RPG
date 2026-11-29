/**
 * Monsters whose model is a file of the user's own (`tools/assets/sources/models`, `new:` = that folder) and not the animated glb of the old game. Pure data: the asset pipeline
 * (`buildMonsters`) and the tests read it. The user's files carry the Mixamo rig (`mixamorig:RightHand`, joints in metres) where the old ones have `RightHand` in centimetres.
 */
export interface UserMonsterModel {
  /** `new:<file without .glb>`. */
  file: string;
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
  92: { file: "new:Frost_Imp", scale: 0.88 },
  93: { file: "new:Crypt_Rat", scale: 1.3 },
  94: { file: "new:Cinder_Beetle", scale: 1.2 },
  95: { file: "new:Thorn_Creeper", scale: 1.2 },
  96: { file: "new:Hollow_Scarecrow", scale: 1.3 },
  // (1.3.2: a new file with a rig; its clips are named after the animals they come from, so they are given the names the renderer looks for: the walk, the run, the pounce as the attack, the squat as the idle, the death)
  97: { file: "new:Rime_Wolf", scale: 1.3, clips: { dog_walk: "Walking", deer_run: "Running", wolf_dead: "Dead", leopard_skill_feipu: "Left_Slash", dog_dog_squat: "Alert" }, groundIt: true },
  98: { file: "new:Ash_Cultist", scale: 1.2 },
  99: { file: "new:Bog_Toad", scale: 1.2 },
  100: { file: "new:Magma_Crawler", scale: 1.2 },
  101: { file: "new:Frost_Shade", scale: 1.4 },
  102: { file: "new:Venom_Bloom", scale: 1.5 },
  103: { file: "new:Frost_Giant", scale: 2 },
  104: { file: "new:Frost_Golem", scale: 2.2 },
  105: { file: "new:Hellhound", scale: 1.4 },
  106: { file: "new:Frost_Giant_King", scale: 2.34 },
  107: { file: "new:Hex_Warlock", scale: 1.3 },
  108: { file: "new:Swamp_Basilisk", scale: 1.3 },
  109: { file: "new:Winter_Queen", scale: 1.5 },
  110: { file: "new:Doom_Knight", scale: 1.8 },
  111: { file: "new:Magma_Titan", scale: 2.16 },
  112: { file: "new:Storm_Giant", scale: 2.4 },
  113: { file: "new:Elder_Treant", scale: 2.34 },
  // (bug_fix_88: 0 turns the wyrm's head to the party and shows its body from the side; 90, the value before, showed the head in profile looking past the party. An explicit 0 counts in the pipeline: it replaces the turn that the file carries on its root node)
  114: { file: "new:Frost_Wyrm", scale: 2, rotateY: 0 },
  115: { file: "new:Treant_King", scale: 2.2 },
  116: { file: "new:Void_Horror", scale: 2.34 },
};

/**
 * The models that Fantastic Islands draws in place of those of Classic's monsters 1 to 26 (version 1.3.2, `.ignore/fantastic_island_monsters`, prompts in `docs/MONSTER_2.1_Prompts.md`): new figures with
 * new names (`names.json` of the pack). Same build as `FANTASTIC_MONSTER_MODELS` (pack only, `--monster=<ids>`); the pack's register is merged over Classic's, so Classic keeps its models. The scales start at
 * those of the old models and are tuned to the new figures (a skeleton's figure is 1.7 high at scale 1, a static one fills about 1.9).
 */
export const FANTASTIC_REPLACEMENT_MODELS: Readonly<Record<number, UserMonsterModel>> = {
  1: { file: "new:Archer", scale: 1.3 },
  2: { file: "new:Barbarian", scale: 1.6 },
  3: { file: "new:Black_Knight", scale: 2.2 },
  4: { file: "new:Water_Imp", scale: 1 },
  5: { file: "new:Gloom_Prowler", scale: 1.8 },
  6: { file: "new:Tallow_Husk", scale: 1.1 },
  7: { file: "new:Rune_Fist", scale: 1 },
  8: { file: "new:Castle_Guard", scale: 1.4 },
  9: { file: "new:Moon_Cleric", scale: 1.4 },
  10: { file: "new:Serpent_Hypnotist", scale: 1.4 },
  11: { file: "new:Cryo_Spore", scale: 1 },
  12: { file: "new:Hexed_Jester", scale: 1.4 },
  13: { file: "new:Cyclops", scale: 1.9 },
  14: { file: "new:Nightmare_Steed", scale: 1.3 },
  15: { file: "new:Venom_Homunculus", scale: 1.4 },
  16: { file: "new:Plague_Locust", scale: 1.5 },
  17: { file: "new:Stillfang_Viper", scale: 1.3 },
  18: { file: "new:Rhino_Beetle", scale: 1.1 },
  19: { file: "new:No_Tail_Rex", scale: 1.6 },
  20: { file: "new:Dragonkin", scale: 1.4 },
  21: { file: "new:Bilge_Wyrm", scale: 1.3 },
  22: { file: "new:Pulse_Sentinel", scale: 1.8 },
  23: { file: "new:Lunatic_Eye", scale: 0.8 },
  24: { file: "new:Evil_Ranger", scale: 1.4 },
  25: { file: "new:Fire_Lizard", scale: 1.6 },
  26: { file: "new:Blaze_Elemental", scale: 1.7 },
};

export const USER_MONSTER_MODELS: Readonly<Record<number, UserMonsterModel>> = {
  // 62nd playtest, points 1 and 2 (15. 11. 2026): the Evil Paladin (54) and the Evil Wizard (79, a static cloud-rider before)
  54: { file: "new:Evil_Paladin", scale: 1.4 },
  79: { file: "new:Evil_Wizard", scale: 1.3 },
  // bug_fix_79 (22. 11. 2026): the Evil Ranger (24, a staff in his hand) and the Black Knight (3); both keep the scale of their old models (1.4, 2.2). The user's files `.ignore/Evil_Ranger.glb` (a horned knight in black plate) and `.ignore/Black_Knight.glb` (a hooded man in a cloak) hold the
  // other one's figure, so the sources carry the names of what they show
  24: { file: "new:Evil_Ranger", scale: 1.4 },
  3: { file: "new:Black_Knight", scale: 2.2 },
};
