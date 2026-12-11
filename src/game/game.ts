import { SceneInstrumentation } from "@babylonjs/core/Instrumentation/sceneInstrumentation";
import { BLOCKS as CAMPAIGN_BLOCKS } from "../campaign/blocks";
import { LegacyEngine, hasItem, removeItems, textOf, tidy, trapReloading, trapRotation, type CampaignHost } from "../campaign/engine";
import { arrival, loadCampaignMap } from "../campaign/loader";
import type { CampaignMapModel } from "../campaign/model";
import { crossesSlab, slabBetween, stepFacing, type SlabMap } from "../campaign/slabs";
import { beamBetween } from "../actions/beams";
import { SETH } from "../actions/machines";
import { CAMPAIGN_START, facingOfRotation, mapSlugOf, type TrapKind } from "../campaign/types";
import { CampaignView } from "../render/campaignView";
import { ACTION_DEFS, actionTrigger, blocksCell, buildMapContent, heapGone, isLastingTrap, isReloadingTrap, isSpent, isTrapAction, isVisibleTrap, validateContent } from "../actions";
import { resolveAction, type ActionContext, type ActionOutcome, type Effect, type WallSide } from "../actions/handlers";
import type { ActionInstance, MapContent } from "../actions/types";
import { AudioManager } from "../audio/audio";
import { LAYER, Rng, rngFor, seedFromString } from "../core/rng";
import { parseRuleset } from "../core/ruleset";
import { ATTACK_CLOUDS, BREATH_EVERY, breathMouths } from "../render/breath";
import { MonsterEffects } from "../render/monsterEffects";
import { AURA_REACH, auraKinds } from "../render/monsterFx";
import { FANTASTIC_GEN_VERSION, GEN_VERSION } from "../core/version";
import { OVERWORLD_THEMES } from "../data/overworld-themes";
import { endFlag, isEndBoss, ringBlocked } from "../actions/quests";
import { colorHex, simulateCrystals, type PlacedCrystal, type WallNode } from "../actions/crystals";
import { crystalFlag, crystalMarks, crystalsIn, nextCrystalSeq, sceneOf, wallNodesOf } from "./crystalPlay";
import { CRYSTAL_HOLDER } from "../data/quest-table";
import { CRYSTAL_MID } from "../render/crystalLook";
import { ALIGNMENTS, KING_GREETING, guardsOf, type Alignment } from "../data/castles";
import { ARTIFACT_TYPE, ARTIFACT_XP, KEEPERS } from "../data/keepers";
import { sectionAt } from "../interiors/spaceship";
import { ENDING_TEXT, TERMINAL_CURSOR, TERMINAL_TEXT, TERMINAL_TITLE } from "../data/ship-texts";
import { BLACK_CARD, COMPUTER_ITEM, CONSOLE_ITEM, TEMPORAL_ITEM, SECTION_NAMES, ENGINES_FLAG, ENGINE_CRYSTAL_FLAG, LIFE_FLAG, ENGINE_HUM_LEVEL, ENGINE_HUM_SOUND, ORB, ORBS_FOR_KING, PEARL, PEARL_GOLD, PEARL_XP, POWER_CRYSTAL, SKULL, SKULLS_FOR_RING, STORAGE_BAY } from "../data/quest-table";
import { BASE_MONSTER_NAMES, CONSTANTS, MAP_ITEMS, MONSTERS, QUEST_ITEMS, RIDDLES_MASTER, RUMORS, SPELLS, TEXTS, isUndead, monsterGroup, monsterIdsOf, talentInfo } from "../data/tables";
import { CELL, FACING_DELTA, SHOWCASE_ID, generateInterior, showcaseLabelAt, hasQuartermaster, planDungeon, type Facing, type InteriorMap } from "../interiors";
import { inEndRoom } from "../interiors/endRoom";
import { hasRoundWalls } from "../interiors/roundCorners";
import { towerFloorAt } from "../interiors/stairs";
import { MONSTER_STEP_SECONDS, MonsterRenderer } from "../render/monsters";
import { TextureCache, fetchJson, fetchMergedJson, type MonsterModelInfo, type StaticModelInfo } from "../render/assets";
import { ChunkManager } from "../render/chunkManager";
import { LAMP_RANGE, VIEW_DISTANCES, VIEW_TILES, VIEW_FOG_RANGE, VIEW_SHARE, chunkRadius, createRenderer, readViewDistance, type Renderer, type Resolution, type ViewDistance } from "../render/engine";
import { groundHeightAt, setTileModels, tileCenterX, tileCenterZ } from "../render/heights";
import { doorLook, doorModelKeys, doorSound } from "../render/interiorDoors";
import { ROBOT_SOUND, ROBOT_STEP_PAUSE, firesLaser, fliesAsMissile, isRobot, robotAttackSound, robotStepSounds, robotWakeSound } from "../data/robot-sounds";
import { ENVIRONMENTS, ENVIRONMENT_NAMES, hasGroundModels } from "../render/environment";
import { INTERIOR_MODELS, InteriorView, brokenWallModelKeys, castleGateModelKeys, caveModelKeys, pillarModelKeys, roundModelKeys } from "../render/interiorView";
import { CHEST_LID_MODELS } from "../render/chestLid";
import { themeModelKeys } from "../render/interiorProps";
import { trapKindOf, trapModelKeys } from "../render/interiorTraps";
import { CRYSTAL_LAMP_REACH, CRYSTAL_PATH_LINE, CRYSTAL_PATH_LIT, CRYSTAL_PATH_WAITING, FANTASTIC_MONSTER_LAMPS, LINE_LAMP_EVERY, LOOT_LAMP, MASCOT_ORB_KEY, MASCOT_ORB_LAMP, MONSTER_LAMPS, TOWER_TORCH_LAMP, crystalLamps, itemLamp, lampSource, objectTaken, type LampKind, type LampSource, type MonsterLamp } from "../render/lamps";
import { cellsOfLine } from "../render/glowLineGeometry";
import { ceilingHeightOf, cellCenterX, cellCenterZ, environmentModels } from "../render/interiorMesher";
import { TerrainMaterials } from "../render/materials";
import { PACKS, PACK_IDS, activePackId } from "../assets/pack";
import { markResume, registryFile, takeResume } from "../render/modelSet";
import { MENU_KEY, actionOf, assignKey, defaultKeys, primaryKey, GAME_ACTIONS } from "./keybindings";
import { QUALITY_LEVELS, QUALITY_NAMES, applyQuality, qualityOf } from "./quality";
import { PropRenderer } from "../render/props";
import { Effects, type FxLamp } from "../render/fx";
import { chunkTint, hitKindOf } from "../render/hitFx";
import { EFFECT_LEVELS, EFFECT_NAMES } from "../render/fxSheets";
import { PROJECTILE_MODELS, Projectiles, RAY_LOOKS, SWARM_INSECTS, SWORD_MODELS, SWARM_INSECTS_BEHIND, flightSeconds, type BurstSpec, type Point, type ProjectileKind } from "../render/projectiles";
import { afterFrames, whenDrawable } from "../render/ready";
import { SkyDome } from "../render/sky";
import { CASTLE_RUIN_MODEL, LANDMARK_MODELS, doorBearing, groundPropLift, landmarkIsCottageAt, landmarkItemAt, setFlatGround, setRuinedCastleKinds, setUltraGround, tileModelKeys, caveFlameSpots, caveTorchSpots, towerFlameSpots, towerTorchSpots, type PropInstance } from "../render/terrainMesher";
import { FLAT_TERRAINS, type FlatRegister } from "../data/flatTerrain";
import { FlatTileSet } from "../render/flatGround";
import { ITEM_MODELS, cottageProp, itemModelKey, itemProp } from "../render/itemProps";
import { addCondition, canAct, recalcValues, xpToNextLevel } from "../sim/character";
import { OLD_AGE, anyoneOld } from "../sim/aging";
import { conditionEventText, type ConditionEvent } from "../sim/conditions";
import { cellAt, centreOn, clampCells, fitMap, panBy, zoomStep, type MapViewport, type ZoomLimits } from "./mapView";
import { drawSearchMarks, placeSeen, searchPlaces, searchTerm, SEARCH_MIN_LETTERS } from "./mapSearch";
import { monsterById } from "../sim/combat";
import { walkOnLava } from "../sim/lava";
import {
  alertMonsters, areaSpell, battleActor, cancelRifts, createEncounter, createMonster, identifyMonsters, immobilize, isAdjacent, isPhased, makeClumsy, monsterTurn, monstersReaching, closestInCone, partyAttack, phaseMonsters, phaseReach, phaseTargets, pullMonsters, weakestInCone,
  restoreRegenerators, specialSpell, spellInLine, spellRound, updateBattleMode, ELEMENTAL_STORM_ELEMENTS, GRAVITY_RADIUS, IMMOBILIZE_TURNS, MONSTER_ACTION_RADIUS, PHASE_RADIUS, PHASE_ROBOT_TEXT, PHASE_TURNS, PHASE_USED_TEXT, FANTASTIC_FREEZE_RADIUS, STAR_BURST_RADIUS, TOXIC_RADIUS, isPainable, isPhaseProof,
  type AreaSpell, type CombatEvent, type Encounter, type GridView, type MonsterInstance,
} from "../sim/encounter";
import { ACTION_MINUTES, activeCharacters, addXp, advanceTime, carriedItems, giveItem, takeItems, canSail, canSwim, hasEffect, hasLight, isDefeated, isNight, MINUTES_PER_DAY, rest, setMascot, stepMinutes, surroundings } from "../sim/party";
import { RIFT_TURNS, SPELL_AGING, castSpell, isAreaSpell, isAttackSpell, learnBlock, movesParty, needsAdjacent, lastCastOf, noteCast, quickCastOf, type FizzleReason, type PandoraOutcome, type SpellResult } from "../sim/spells";
import { canCombine, combine, combineGroups, DUPLICATION_GOLD, duplicate, duplicableSlots, ringSlots, transformRing } from "../sim/itemSpells";
import { pickGateSpot, safeCells, type Spot } from "./spellSites";
import { pickFromBackpack } from "../ui/itemSpells";
import { visibleCells } from "../sim/vision";
import type { Character, Party, Place, TimedEffect } from "../sim/types";
import { BIOME, CHUNK_SIZE, DECO, DEFAULT_WORLD_SIZE, FULL_DUNGEON_DENSITY, GROUND, TITLE_DUNGEON_DENSITY, WORLD_SIZES, isTileWalkable, isTower, parseDungeonDensity, parseWorldSize, poiEntrances, wrap, wrapDelta, type DungeonDensity, type Poi, type PoiKind, type TileInfo, type WorldSize } from "../world/types";
import { chunkSpawns, type OverworldSpawn } from "../world/spawns";
import { World } from "../world/world";
import { MinimapIcons } from "./minimapIcons";
import { MAP_OPEN_CELLS, OVERWORLD_LEGEND, type MapEvent, describeInteriorCell, describeOverworldTile, drawInteriorMap, drawOverworldMap, hasHiddenUse, interiorLegend, makeOverview } from "./minimap";
import { FACING_VEC, PlayerRig, type MoveDir } from "./player";
import { downloadText, pickTextFile } from "./fileTransfer";
import { Achievements } from "./achievements";
import { achOf, countFor, gainGold, notePassword, percentDone, progressOf } from "../sim/achievements";
import { ACHIEVEMENTS, ACHIEVEMENT_BY_ID, CUTE_FROM_TIER, CUTE_MASCOT, DRAGON_IDS, QUEST_ACHIEVEMENT, STING_DAMAGE, TERMINATOR_ID } from "../data/achievements";
import { DEBUG_MENU, DEBUG_GOLD, DEBUG_LEVELS, debugAllKeys, debugAllSpells, debugAllTalents, debugGold, debugLevels, maintainGod, setGodMode, teleportTargets } from "./debug";
import { identifyLines } from "./identify";
import { personaModelId, personaName, personaOf, personaYaw } from "../data/personas";
import { sellerParams } from "../data/talent-sellers";
import { CARAVAN_ITEM, caravansIn, caravansOf, cottageBearing, islandMapFlag, islandMapTiles, mapCottages, wagonTale, type CaravanSpot } from "../world/caravans";
import { BURNT_HUT_ITEM, HUT_ITEM, HUT_ITEMS, HUT_MODELS, HUT_RADIUS, hutGold, hutIndex, hutXpPercent, slotDistance, slotKey, type HutSpot } from "../world/huts";
import { PIRATE_RETURN_MINUTES, pirateDistance, pirateHome, pirateSail } from "../world/pirate";
import { PIRATE_SHIP_MODEL, PirateShip } from "../render/pirateShip";
import { hutScene } from "../data/hut-texts";
import { generateItem, generateRing, questItem } from "../sim/items";
import { cheats } from "../sim/cheats";
import { RANGE_TARGETS, readSettings, sfxPackFactor, writeSettings, type Settings } from "./settings";
import { Explored, fromSaveFile, spanOf, isCampaignPlace, kindOfState, newCampaignState, newGameState, readSave, describeSave, exportSaves, importSaves, writeSave, deleteNamedSave, findNamedSave, listNamedSaves, readNamedSave, writeNamedSave, LISTED_KINDS, SAVE_SLOTS, MAX_SAVE_NAME, cleanSaveName, type GameKind, type GameState, type LootPile, type PirateState, type SaveFile, type SaveSlot } from "./state";
import { openQuartermaster } from "../ui/quartermaster";
import { askSpellDetails, openInventory, pickCaster, pickHeroPortrait, pickSpell, type CharacterView, type SpellChoice } from "../ui/panels";
import { openService, serviceMusic } from "../ui/services";
import { setAnimatedTown } from "../ui/townScenes";
import { BIRD_PERCH, BLUE_MUSHROOM, CAPYBARA_ITEM, CAPYBARA_MODEL, CAPYBARA_SCALE, CAPYBARA_YAW, MASCOT_ASK, MASCOT_ITEM, isSolidSpotItem, mascotSpotItem } from "../data/mascots";
import { COTTAGE_LINES, emptyContainerLine, propLine } from "../data/prop-texts";
import { BOON_SPENT, boonText } from "../data/boon-texts";
import { BOON_HOURS, applyBoon } from "../sim/boons";
import { landmarkBoon, type LandmarkBoon } from "./landmarkBoons";
import { CAVE_EXPLORER, SENSE_STEPS, pickOf, senseFlag, senseLine, wallsSensed } from "./caveSense";
import { SKULL_MISER_MET,clueFlag, hintHeardFlag, lockSeenFlag, placeSegments, reachedFlag, shipSectionDone, unlockedFlag, worldQuestLog, type QuestLogView } from "./questLog";
import { capybaraSpot, overworldMascotSpots, townMascotSpot, type MascotSpot } from "../world/mascots";
import { START_TOWN_ID, innStart, portalStart } from "../actions";
import { scaledGold, scaledXp } from "../actions/rewardScale";
import { measureWorldSteps, rewardScaleOf } from "../actions/rewardMeasure";
import { cureEffects, protectionEffect } from "../ui/avatarFx";
import { preloadPortraits } from "../ui/portraitSheets";
import { cursorStepped, setCursorFade, tooltipBesidePointer } from "../ui/cursor";
import { assetPath, copyText, h } from "../ui/dom";
import { thousands } from "../core/format";
import { UI, randomSeed, type HudInfo, type Option } from "../ui/ui";
import { SUPPORT_BEAM, TRAP_RELOAD_STEPS, TREASURE_HEAP, type ServiceKind } from "../actions/registry";

type Mode = "title" | "overworld" | "interior";


interface CampaignRuntime {
  slug: string;
  model: CampaignMapModel;
}

interface InteriorRuntime {
  poi: Poi;
  map: InteriorMap;
  content: MapContent;
  blocked: Set<number>;
  actionAt: Map<number, ActionInstance>;
  /** Campaign maps only: cells monsters must not enter (action 26) and the model behind the map. */
  noMonster?: Set<number>;
  /** Campaign maps only: brittle walls the party can step up to (they are in `blocked` for everybody else), with the border their wall piece stands on. */
  slabs?: SlabMap;
  /** The support beams of a generated dungeon: the side (E or S) of the cell where a beam stands on the edge to its neighbour; no step crosses it (`beamBetween`). */
  beams?: Map<number, Facing>;
  campaign?: CampaignRuntime;
}

/** How much of full daylight the mended ship gets: dim enough that the blue glow of the crystals still stands out (the first version was full daylight, the user found it too bright). */
const SHIP_DAYLIGHT = 0.4;

/** Prefix of the keys in `state.opened` that say which town portals the party has touched. */
const PORTAL_KEY = "portal@";

const ATTACK_SOUND: Record<string, number> = { acid: 9025, fire: 9027, ice: 9026, magic: 9029, physical: 9015, poison: 9025 };
/** What a spell of an element throws (old items 9018 to 9022). A monster's physical shot is an arrow, a spell's is the "physical attack". */
/** How often the wisps of Toxic Cloud rise from a poisoned monster (seconds). */
const POISON_WISP_EVERY = 0.15;
/** Cold breath is made for monsters this close to the party (units); the others are out of sight. */
const BREATH_REACH = 40;
/** Seconds between two blows of a showcase monster while the party stands in front of it (1.4.0): the clip of 1.1 s and a moment of rest. */
const SHOWCASE_SWING = 2.2;
/** The rest between the end of a long clip and the next blow of a showcase monster (1.4.1). */
const SHOWCASE_PAUSE = 0.6;
/**
 * How a spell that hits several monsters is drawn: Cold Ray lines of light, Summon Snakes a coil of snakes at each monster, Fireball one bolt that bursts on the neighbours (bug_fix_79); Moon Ray and Sun Ray
 * a thick ray instead of a projectile, Deadly Swarm a swarm of insects round the first monsters of the line (bug_fix_81).
 */
type SpellStyle = "line" | "snakes" | "splash" | "moon" | "sun" | "swarm" | "storm";
const SPELL_PROJECTILE: Record<string, ProjectileKind> = { acid: "acid", poison: "acid", fire: "fire", ice: "ice", magic: "magic", physical: "physical" };
const monsterProjectile = (damageType: string): ProjectileKind => (damageType === "physical" ? "arrow" : SPELL_PROJECTILE[damageType] ?? "magic");

/** The campaign's open country. Every other campaign map is a town, castle, dungeon or cave. */
const CAMPAIGN_OUTSIDE = "outside";

/**
 * What the loading screen's percentage stands for: the map's data is in at 10 %, its models at 50 %, the scene is built at
 * 60 %; the rest is the wait until the scene can draw all of it.
 */
const LOAD_DATA = 0.1;
const LOAD_MONSTERS = 0.2;
const LOAD_MODELS = 0.5;
const LOAD_BUILT = 0.6;
/** The share of the loading bar that the reward measure of a new world takes (`measureRewards`). */
const LOAD_MEASURED = 0.6;
/** The monsters of the new map are in the scene (the wait for their models is 60 to 70 %); the rest is the wait for the scene to draw. */
const LOAD_MONSTERS_IN = 0.7;

type PartyAttackEvent = Extract<CombatEvent, { type: "party_attack" }>;

/** Meteor Shower: the fireballs start this high above the monster and fall for this long. Elemental Storm: the element appears this far from the monster's middle, towards the party. */
const METEOR_HEIGHT = 11;
const METEOR_FALL_SECONDS = 0.5;
const STORM_FRONT = 1.2;
/** Star Burst (48th playtest, point 2): a bright light at the party that dies down within 0.7 s, white first and then orange. Strong and wide, and it shows by day too. */
const STAR_BURST_LIGHT: BurstSpec = { from: [1, 1, 1], to: [1, 0.45, 0.08], peak: 14, range: 40, seconds: 0.7, daylight: 1 };
/** Fantastic Freeze (bug_fix_81): the cold light of the cloud at the party, and the light blue of the cloud itself. */
const FREEZE_LIGHT: BurstSpec = { from: [0.7, 0.9, 1], to: [0.35, 0.65, 1], peak: 6, range: 16, seconds: 0.9, daylight: 0.7 };
const FREEZE_CLOUD: readonly [number, number, number] = [0.55, 0.8, 1];
/** Mass Distortion (bug_fix_81): a flash of violet where a monster loses half its health. */
const DISTORTION_LIGHT: BurstSpec = { from: [1, 0.8, 1], to: [0.6, 0.25, 0.9], peak: 5, range: 10, seconds: 0.6, daylight: 0.7 };
/** The whirr of a flying Dancing Sword (bug_fix_83, sound 9066): full beside the party and fainter with every tile the monster is away, never silent. */
const SWOOSH_SOUND = 9066;
const SWOOSH_TILE = 3;
const swooshVolume = (tiles: number): number => Math.max(0.1, 1 - tiles / 9);
/** Deadly Swarm's own sound (the user's file, sound 9065). */
const SWARM_SOUND = 9065;
/** Holy Word (bug_fix_83): a flash of white gold where an undead monster is struck. */
const HOLY_LIGHT: BurstSpec = { from: [1, 0.97, 0.8], to: [1, 0.78, 0.35], peak: 6, range: 12, seconds: 0.8, daylight: 0.7 };
/** Elemental Storm (bug_fix_83): where the three hits stand on the monster (sideways in half a body, up in half a body; the first is high and to the left, the third low) and when each one starts. */
const STORM_SPOTS: readonly { side: number; up: number; delay: number }[] = [{ side: -0.55, up: 0.5, delay: 0 }, { side: 0.55, up: 0.05, delay: 0.15 }, { side: -0.1, up: -0.5, delay: 0.3 }];
/** The flash where a meteor lands: it must show (point 3), so it is strong and also there by day. */
const METEOR_IMPACT_LIGHT: BurstSpec = { from: [1, 0.85, 0.5], to: [1, 0.4, 0.08], peak: 7, range: 12, seconds: 0.5, daylight: 0.8 };

/** Said when a spell that would carry the party away is cast in melee, and when the party tries to step away from it. */
const IN_MELEE_SPELL = "That spell cannot be cast during a fight: the party cannot leave its field while monsters are next to it.";
/** Said when Super Shelter is cast in melee (bug_fix_85): it works only outside a fight. */
const SHELTER_IN_MELEE = "Super Shelter cannot be cast during a fight: monsters are next to the party.";
const IN_MELEE_STEP = "The party cannot step away from a fight: monsters are next to it.";
/** Climbing a staircase of a tower: this many footsteps, this far apart (seconds), while the party cannot move (48th playtest, point y). */
const STAIR_STEPS = 4;
const STAIR_STEP_SECONDS = 0.3;
/** How many open quests of the generated world the short list beside the minimap shows. */
const HUD_QUESTS = 3;
const HUD_QUEST_CHARS = 42;

/** What a spell that did not work says, by reason (the rest read "The spell fizzles (reason)"). */
const FIZZLE_TEXT: Partial<Record<FizzleReason, (caster: string) => string>> = {
  mana: (n) => `${n} lacks the spell points.`,
  in_town: () => "It is too dangerous to cast Pandora's box in a town.",
  pandora_spent: () => "Pandora's box has been opened three times today. Its rift closes until midnight.",
  in_battle: () => IN_MELEE_SPELL,
  shelter_in_battle: () => SHELTER_IN_MELEE,
  no_beacon: (n) => `${n} has not lit a fire to go back to yet. Set one first.`,
  no_food: () => "The party has no food to rest on.",
  no_effect: () => "It would have no effect.",
  cannot_revive: () => "Nobody can bring that hero back: no Endurance is left.",
  died_of_age: (n) => `${n} died of old age and can not be resurrected.`,
  no_hp: (n) => `${n} has too few hit points to pay for it.`,
  needs_target: () => "That spell needs somebody else to work on.",
  cannot_act: (n) => `${n} cannot act.`,
};

/** What a spell that lasts says when it is cast: the caster, and the hero it works on. */
const BUFF_TEXT: Partial<Record<TimedEffect["kind"], (caster: string, target: string) => string>> = {
  stone_skin: (_, t) => `${t}'s skin turns to stone: more armor, but half the speed.`,
  rage: (_, t) => `${t} flies into a rage: more damage, but half the armor.`,
  power_shield: () => "A shield of force surrounds the party and takes a tenth off every blow.",
  detect_monster: () => "The monsters of the land show themselves on the minimap.",
};

const VIEW_NAMES: Record<ViewDistance, string> = { close: "Close", medium: "Medium", far: "Far" };
/** Loudness of the music and the effects at the middle of their sliders (the volume the game was made with; the sliders of the options run from nothing to twice that). */
const MUSIC_VOLUME = 0.45;
const SFX_VOLUME = 0.7;
const musicGain = (s: Settings): number => (s.music ? MUSIC_VOLUME * (s.musicVolume / 50) : 0);
const sfxGain = (s: Settings): number => (s.sfx ? SFX_VOLUME * (s.sfxVolume / 50) * sfxPackFactor(activePackId()) : 0);
/** How much of its daytime colour the distance fog keeps at night (the sky and the ground are as dark by then, a bright fog would stand out as a white wall). */
const NIGHT_FOG = 0.05;
/** Chunks around the party (of 10 x 10 tiles) whose wild monsters are alive: nine across, which is 90 tiles, more than any view distance reaches. */
const SPAWN_CHUNKS = 4;

/** Reveal map in the campaign's outside map, which has no edge: half the side of the square it uncovers, in tiles. */
const REVEAL_RADIUS = 150;
/** Seconds between the noise of a chest opening and the sound of what is in it. */
const CHEST_SOUND_GAP = 0.35;
/** The old item "Hut" (item 45), the straw hut that stands on the open land. */
const STRAW_HUT = 45;
/** The old items "Fountain" and "Mermaid fountain": a town stands several, only one of them heals, all of them splash (36th playtest). */
const FOUNTAIN_ITEMS: readonly number[] = [2, 89];
/** How many steps over open ground from the party an ambush may put its monsters. */
const AMBUSH_REACH = 5;
/** Monsters of an ambush or a spawn action fade in over this long (seconds). */
const APPEAR_SECONDS = 0.3;
/** A Monster Hut is drawn when it lies within this many tiles of the party (the farthest view is four chunks). */
const HUT_REACH = 60;
/** The Monster Huts refill once a week of game time. */
const HUT_WEEK = 7 * MINUTES_PER_DAY;
/** Caravans are looked up for the towns within this many tiles of the party's chunk (the farthest view is four chunks). */
const CARAVAN_REACH = 40;
/** How far from the party the debug menu looks for a place to identify in the open country (tiles). */
const IDENTIFY_RADIUS = 14;
/**
 * The light the party carries (see `Atmosphere.torch`): it lights four cells around it, eight with the Light spell (two cells more than
 * at first, from the user's playtests; 1.465 * (1 - 3.5 / 25) = 1.26 keeps the near field as bright as before). Linear falloff to the range, so the intensity makes up for the near wall being less lit than with
 * the old, longer reach: it is set so that what is a cell away (3.5 units from the light) is as bright as it was with three and six
 * cells (calibrated against screenshot 18 of the old game: 1.4 * (1 - 3.5 / 10.5) = 1.26 * (1 - 3.5 / 13.5) = 0.93), and only the reach grows.
 */
/** Models of the mascots' places: the five mascots, the empty bird perch and the empty blue mushroom. */
const MASCOT_MODELS = [...Object.values(MASCOT_ITEM), BIRD_PERCH, BLUE_MUSHROOM].map((id) => itemModelKey(id)).filter((k): k is string => !!k).concat(CAPYBARA_MODEL);
/** The old item 126 "Float": the raft the party stands on while it crosses deep water (Walk on Water, Seafarer). */
const capitalise = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
/** Sleeping heroes lure monsters from this much further than they act (51st playtest, point 7), and the monsters get as many turns as it takes to cross that distance and two more. */
const CAMP_LURE = 4;
const CAMP_RADIUS = MONSTER_ACTION_RADIUS + CAMP_LURE;

const CAMP_TURNS = CAMP_RADIUS + 2;
const RAFT_ITEM = 126;
const RAFT_OWNER = "raft";
/**
 * Height of the deck above the water: the old raft stood 26 cm out of it and looked like a plate lying on the sea. Lower than about 10 cm the painted ground tiles
 * (drawn with a depth bias, `FLAT_Z_OFFSET`) swallow it a few cells away: at 6 cm only the ends of the planks showed.
 */
const RAFT_DECK = 0.3; // 51st playtest, point 16: 0.18 left the raft partly under water
/** The raft is the old model scaled evenly, see below. */
const RAFT_SCALE = 3;
/** The model's height (`Float.glb`, 0.269 high before scaling) and its lowest point, which the prop renderer rests on `y` less 2 cm. */
const RAFT_Y = RAFT_DECK + 0.02 - 0.269 * RAFT_SCALE;
/**
 * The raft is scaled evenly (stretching only its width and length made it a thin plate): the camera stands 1.7 above the water and sees the ground only from
 * about 2.6 units away, so the raft lies in front of the party and a third of its length (`RAFT_VISIBLE`) reaches into the picture.
 */
const RAFT_LENGTH = 1.89 * RAFT_SCALE;
const RAFT_VISIBLE = 1 / 3;
/** The share of the lower half of the picture that is free of the party's portraits and buttons: the visible third of the raft starts at their top edge (about 600 of 720 pixels). */
const RAFT_FREE_VIEW = 2 / 3;
/** Distance from the camera at which that edge meets the deck (camera 1.7 up, half the vertical field of view 0.575). */
const RAFT_SIGHT_START = (1.7 - RAFT_DECK) / (Math.tan(0.575) * RAFT_FREE_VIEW);
/** How far ahead of the party the raft's middle lies, so that `RAFT_VISIBLE` of its length starts at `RAFT_SIGHT_START`. */
const RAFT_AHEAD = RAFT_SIGHT_START - RAFT_LENGTH * (0.5 - RAFT_VISIBLE);

const TORCH = { range: 13.5, intensity: 1.26 };
/**
 * With the Light spell the reach stays (25 units, the user's wish) and the party stands in daylight (38th playtest, point 6): a point light at head height meets the
 * floor at a slant (at one cell away the light on the floor is only half of the light's own strength), so for the floor and the walls next to the party to be as bright as under the
 * sun the light has to be about twice as strong as the old 1.465; it still falls off linearly to nothing at the old limit.
 */
const TORCH_LIT = { range: 25, intensity: 2.7 };
/** The monsters that glow, by the number in the monster table (`MONSTER_LAMPS` names them). */
const MONSTER_GLOW: ReadonlyMap<number, MonsterLamp> = new Map(
  monsterIdsOf("fantastic")
    .map((id) => MONSTERS[id]!)
    .flatMap((m) => {
      // (by the base name: a version may show another one, 1.3.2 renames the Candle Creep, the Carnage Hand and the Fire Stalker in Fantastic Islands)
      const lamp = MONSTER_LAMPS[BASE_MONSTER_NAMES[m.id]!] ?? FANTASTIC_MONSTER_LAMPS[BASE_MONSTER_NAMES[m.id]!];
      return lamp ? [[m.id, lamp] as [number, MonsterLamp]] : [];
    }),
);
/** Lamps farther from the party than this are ignored (units); the pool serves the nearest ones. */
const LAMP_REACH = 18;
/** The lava fields round the party that glow and throw embers: how far (in fields) they are looked for and how many at the most (bug_fix_68). */
const LAVA_GLOW_RADIUS = 7;
const LAVA_GLOW_MAX = 12;
/**
 * How far a shot's light still counts: as far as the monsters act. Their radius is a square of `MONSTER_ACTION_RADIUS` tiles (3 units each), so a monster at its corner is
 * `√2` times as far; three units more let the light fade out behind the farthest one (52nd playtest, point 3: with the 18 units of the lamps a shot dimmed from 14 and was gone
 * before it reached a monster seven tiles away).
 */
const PROJECTILE_REACH = MONSTER_ACTION_RADIUS * 3 * Math.SQRT2 + 3;
const LAMP_INTENSITY = 1.7;
/** Seconds a lamp takes to fade in or out of a light of the pool. */
const LAMP_FADE = 0.4;
const LASER_LAMP_FADE = 0.08;
/** The noise of a trap going off. The pit has none here: its stones fall once, when it opens (`useAction`); the magic trap sounds like its element's spell. */
const TRAP_SOUND: Record<string, number> = { spring: 9036, guillotine: 9042, steal_gold: 9038 };

/** How the save slots are named in the load lists of the title screen and of the menu. */
const SLOT_NAMES: Record<SaveSlot, string> = { quick: "Quicksave (F5)", auto: "Autosave" };
const KIND_NAMES: Record<GameKind, string> = { world: "World", campaign: "Campaign" };
/** What the title screen hands back for a save: the file is only read when it is chosen (the named saves can be big). */
type SaveRef = () => SaveFile | null;
/** An entry of the load list in the menu: a named save, or the quicksave or autosave of a kind of game. */
type LoadPick = { id: string } | { kind: GameKind; slot: SaveSlot };
/** "World: " in front of a save's name only when saves of more than one kind of game are listed. */
const kindPrefix = (kind: GameKind): string => (LISTED_KINDS.length > 1 ? `${KIND_NAMES[kind]}: ` : "");

export class Game {
  mode: Mode = "title";
  /** The avatars of the party whose portrait sheets have been asked for (`preloadPortraits`). */
  private portraitKey = "";
  world!: World;
  state!: GameState;
  private r!: Renderer;
  private textures!: TextureCache;
  private terrain!: TerrainMaterials;
  private sky!: SkyDome;
  private props!: PropRenderer;
  private projectiles!: Projectiles;
  private effects!: Effects;
  /** Bumped when the scene changes, so effects scheduled for the old scene do nothing. */
  private fxEpoch = 0;
  /**
   * Monsters that have fallen in the simulation and whose view is still in the picture until its death has been shown (`handleEvents` runs the death later than `sim/*` decides it).
   * `pruneMonsterViews` leaves them alone.
   */
  private readonly fallen = new Set<string>();
  /** The particle groups of the Elemental Storm hits that stand on a monster (by its uid): they go at once when it dies (bug_fix_84). */
  private readonly stormGroups = new Map<string, number[]>();
  /** The monsters whose view the game itself asked for (`addMonsterView`); tools that put views into the renderer by hand are not the game's business. */
  private readonly viewed = new Set<string>();
  private pruneIn = 1;
  /** The level at which a hero was told "can advance a level" (55th playtest, point 2): the toast comes once per level, not after every kill. */
  private readonly levelToasted = new WeakMap<Character, number>();
  /** `performance.now()` until which a volley is in the air; the party does not shoot or cast in the meantime. */
  private volleyUntil = 0;
  private monsters!: MonsterRenderer;
  /** What the monsters of Fantastic Islands let off their bodies and do when they strike (1.4.0, `render/monsterEffects.ts`). */
  private monsterFx!: MonsterEffects;
  private chunks: ChunkManager | null = null;
  private interiorView!: InteriorView;
  private campaignView!: CampaignView;
  private campaignDirty = false;
  private pendingTravel: { slug: string; x: number; y: number; rot: number } | null = null;
  private pendingArrival: { x: number; y: number } | null = null;
  readonly ui = new UI();
  readonly audio = new AudioManager();
  private staticInfo: Record<string, StaticModelInfo> = {};
  private player!: PlayerRig;
  private enc: Encounter = createEncounter();
  private interior: InteriorRuntime | null = null;
  private overworldSpawns = new Map<string, OverworldSpawn[]>();
  private sceneInst!: SceneInstrumentation;
  private fog = { r: 0.8, g: 0.88, b: 0.95, d: 0.011 };
  private fpsSmooth = 60;
  private frameTimes: number[] = [];
  private busy = false;
  /** The facing the HUD showed last. */
  private hudFacing: Facing | null = null;
  private over = false;
  private minimapDirty = true;
  /** The symbols of the old game's map (one sheet); null until it has loaded, then the maps use it. */
  private minimapIcons: MinimapIcons | null = null;
  private lastAutosave = 0;
  private lootOwner = "loot";
  private lightLevel = 1;
  /** The light of the spaceship (quest_7): 0 is the dark red emergency light it starts with, 1 daylight once life support runs. It moves at the speed of the `light_on` sound. */
  private shipLight = 0;
  private shipTarget = 0;
  private shipFade = 1.44;
  private lamps: LampSource[] = [];
  /** The gold light of every pile of loot on the map (`renderLoot`). */
  private lootLamps: LampSource[] = [];
  /** The lava tiles near the party that glow and throw embers (`syncLavaGlow`): lamps for the effects only, they give no light of the pool. */
  private lavaGlow: FxLamp[] = [];
  private lavaGlowIn = 0;
  /** Whether the party stood in water on its last step in the overworld (`splashStep`: only the step into it splashes). */
  private wasWet = false;
  /** quest_8, the crystal paths (quest document 1.10): the wall crystals of the place, the crystals the party has set down, what the light looked like last time it was worked out, and its lamps. */
  private crystalWalls: WallNode[] = [];
  private crystalSet: PlacedCrystal[] = [];
  private crystalSignature = "";
  private crystalSceneKey = "";
  private crystalLampList: LampSource[] = [];
  /** The gold light of the wild Magical Orbs of the generated world (`syncMascots`); the campaign's come with `collectLamps`. */
  private mascotLamps: LampSource[] = [];
  /** The torches of the towers near the party on the open land, and the chunk they were taken for. */
  private towerLamps: LampSource[] = [];
  /** The flames of the tower torches for the effects (`syncTowerLamps`): where the fire really is, not where the light hangs. */
  private towerFlames: FxLamp[] = [];
  private towerLampsFor = "";
  /** The lights of the pool (`Renderer.lamps`) and the lamp each one holds now, with how bright it is (0 to 1). */
  private lampSlots: { lamp: LampSource | null; level: number }[] = [];
  /** Whether the lamp pool also serves the monsters that glow (`MONSTER_GLOW`): in the interiors of generated places. */
  private glowMonsters = false;
  private readonly glowModels: ReadonlySet<number> = new Set(MONSTER_GLOW.keys());
  /** Whether the overworld is drawn with the old game's tile models on flat ground (the setting, or `?tiles=`). */
  private tileModels = true;
  private viewDistance: ViewDistance = "medium";
  private settings: Settings = readSettings();
  /** The player's achievements (`game/achievements.ts`): off in the campaign and in a game in which a debug action was used. */
  readonly achievements: Achievements = Object.assign(new Achievements(), {
    enabled: () => !!this.state && !this.state.campaign && !this.state.party.ach?.cheated,
    onWriteFailed: () => this.ui.toast("Achievement progress could not be saved: the browser storage is full"),
  });
  private achievementBusy = false;
  private achievementRetry: ReturnType<typeof setTimeout> | null = null;
  /** `performance.now()` of the last update of the frame counter (it is redrawn four times a second). */
  private fpsShownAt = 0;
  /** The painted ground tiles of the flat mode; null when they are not built, and the ground stays 3D then. */
  private flatTiles: FlatTileSet | null = null;

  /** `progress` is told how far the start is (0 to 1), for the message that stands in until the first screen. */
  static async create(canvas: HTMLCanvasElement, progress?: (share: number) => void): Promise<Game> {
    const g = new Game();
    await g.init(canvas, progress);
    progress?.(1);
    return g;
  }

  // ---------------------------------------------------------------- setup

  private async init(canvas: HTMLCanvasElement, progress?: (share: number) => void): Promise<void> {
    // before any chunk is built: the terrain heights and the party's eyes depend on whether the overworld is flat (tile models)
    // generated levels are always flat: the tile models (mountains, woods) are made for level ground, rolling terrain was dropped
    this.tileModels = true;
    setTileModels(this.tileModels);
    this.viewDistance = readViewDistance(this.settings.viewDistance);
    this.r = createRenderer(canvas, this.settings.resolution);
    progress?.(0.05);
    this.audio.enableButtonSounds();
    this.audio.setMusicVolume(musicGain(this.settings));
    this.audio.sfxVolume = sfxGain(this.settings);
    setAnimatedTown(this.settings.animatedTown);
    setCursorFade(this.settings.fadeCursor);
    this.showKeyHints();
    this.textures = new TextureCache(this.r.scene);
    this.terrain = new TerrainMaterials(this.r.scene, this.textures);
    this.flatTiles = await this.loadFlatTiles();
    progress?.(0.1);
    this.sky = new SkyDome(this.r.scene, this.textures);
    this.props = new PropRenderer(this.r.scene);
    // the water of the fountains and what a spell does where it lands (Options > Graphics > Effects); the props tell it where the fountains stand
    this.effects = new Effects(this.r.scene, this.settings.effects);
    this.props.watch(this.effects);
    this.projectiles = new Projectiles(this.props, this.r.scene, this.effects);
    const [staticInfo, monsterInfo] = await Promise.all([fetchMergedJson<Record<string, StaticModelInfo>>(registryFile("static")), fetchMergedJson<Record<string, MonsterModelInfo>>(registryFile("monsters"))]);
    progress?.(0.15);
    // the models are the originals, and so is the ground: the full ground tiles of the old game
    setUltraGround(true);
    this.staticInfo = staticInfo;
    this.monsters = new MonsterRenderer(this.r.scene, monsterInfo, staticInfo);
    this.monsterFx = new MonsterEffects(this.monsters, this.effects, () => this.r.camera.globalPosition, () => activePackId() === "fantastic");
    this.interiorView = new InteriorView(this.r, this.textures, this.props, staticInfo);
    this.interiorView.setEnvironment(this.settings.environment);
    // 1.3.14: in Fantastic Islands the 3D pieces of a generated place reach as far as one sees (no change to the flat picture in the distance); the version is fixed until the game reloads
    this.interiorView.setFullRange(activePackId() === "fantastic");
    this.interiorView.setViewShare(VIEW_SHARE[this.viewDistance]);
    this.campaignView = new CampaignView(this.interiorView, this.props, staticInfo, this.monsters);
    this.campaignView.setViewShare(VIEW_SHARE[this.viewDistance]);
    this.applyGround();
    // the map symbols load beside everything else; until they are there (or if the sheet is missing) the maps are coloured squares
    void MinimapIcons.load().then((icons) => {
      this.minimapIcons = icons;
      this.minimapDirty = true;
    });
    await this.props.preload(staticInfo, [...tileModelKeys(), ...LANDMARK_MODELS, ...MASCOT_MODELS, ...HUT_MODELS, ...(itemModelKey(RAFT_ITEM) ? [itemModelKey(RAFT_ITEM)!] : []), "poi_town", "poi_castle", CASTLE_RUIN_MODEL, "poi_dungeon", "poi_cave", "poi_pyramid", "poi_tower", "obj_loot", ...PROJECTILE_MODELS, ...SWORD_MODELS], (share) => progress?.(0.15 + 0.8 * share));
    this.sceneInst = new SceneInstrumentation(this.r.scene);
    this.sceneInst.captureFrameTime = true;

    this.player = new PlayerRig({
      // in melee the party holds its field: a step is refused (the bump says why, `onBlocked`)
      // the melee flag is looked at afresh before every step: whatever ended the fight (a spell, the Wolf, a trap), a party with no monster beside it walks on
      canEnter: (x, y) => {
        if (this.enc.battleMode) updateBattleMode(this.enc, this.player.tx, this.player.ty, this.gridView());
        return !this.enc.battleMode && this.canEnter(x, y);
      },
      heightAt: (x, y) => this.heightAt(x, y),
      stepStarted: (x, y) => this.onStepStarted(x, y),
      arrived: (x, y) => void this.onArrived(x, y),
      blocked: (x, y) => void this.onBlocked(x, y),
    });

    this.ui.onCard = (i) => void this.openInventory(i);
    this.ui.onAction = (a) => void this.onAction(a);
    this.ui.onQuests = () => void this.openQuestLog();
    this.ui.onMascot = () => void this.openInventory("mascot");
    window.addEventListener("keydown", (e) => this.onKey(e));
    this.r.scene.getEngine().getRenderingCanvas()?.addEventListener("pointerdown", (e) => {
      if (e.button === 0 && this.mode !== "title" && !this.ui.modalOpen) void this.attackFocus();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.mode !== "title" && !this.over) this.save("auto");
    });
    this.r.engine.runRenderLoop(() => this.frame());
  }

  /** The register of the painted ground tiles (`npm run assets:textures`), or null when it is missing or has no plain tile for a terrain. */
  private async loadFlatTiles(): Promise<FlatTileSet | null> {
    try {
      const set = new FlatTileSet(await fetchJson<FlatRegister>("terrain/flat/tiles.json"));
      if (FLAT_TERRAINS.every((t) => set.has(t))) return set;
      console.warn("flat ground tiles: a terrain has no plain tile, the ground stays 3D");
    } catch (e) {
      console.warn("flat ground tiles are not built (npm run assets:textures), the ground stays 3D", e);
    }
    return null;
  }

  /**
   * The ground follows the environment: the painted tiles when it is flat (and built), the old ground models otherwise. That is the
   * overworld and the outdoor cells of campaign maps; the floors, ceilings and walls of the interiors follow through `InteriorView.setEnvironment`.
   * The overworld's chunks need `ChunkManager.rebuild` after a change; the interior and campaign views redraw themselves.
   */
  private applyGround(): void {
    const tiles = hasGroundModels(this.settings.environment) ? null : this.flatTiles;
    setFlatGround(tiles);
    this.interiorView.setFlatTiles(tiles);
    this.campaignView.setFlatGround(tiles !== null);
  }

  /**
   * Continues the autosave without the title screen when the page was reloaded by the game itself (`reloadPage`, after a change of the texture quality).
   * Returns false when this load is not such a reload.
   */
  async resumeAfterReload(): Promise<boolean> {
    const kind = takeResume();
    if (kind === null) return false;
    const save = readSave(kind === "campaign" ? "campaign" : "world", "auto");
    if (!save) return false;
    await this.loadFromFile(save);
    return true;
  }

  /** How often the title screen has been shown: only the first one may take the seed of the address (`?seed=`), every later one rolls a new one (bug_fix_81). */
  private titleShown = 0;

  /** Shows the title screen and starts or continues a game. */
  async start(defaultSeed: string): Promise<void> {
    this.mode = "title";
    this.ui.setHudVisible(false);
    this.audio.setAmbient(new Map());
    this.audio.playMusic(9000);
    const params = new URLSearchParams(location.search);
    // (the title shows the figure of the file: a game that ended a moment ago has written it)
    this.achievements.reload();
    const choice = await this.ui.title({
      // (the callers that come back to the title pass the seed of the game that has just ended: it is not offered again)
      seed: (this.titleShown++ === 0 && defaultSeed) || randomSeed(),
      size: parseWorldSize(params.get("size")),
      saves: this.titleSaves(),
      onOptions: () => void this.optionsMenu(),
      achievementPercent: percentDone(this.achievements.profile),
      onAchievements: () => void this.showAchievementOverview(),
      effects: this.settings.effects,
    });
    this.audio.play(9001);
    // bug_fix_59, point 7: the loading screen goes up over the title before anything else happens (reading the save, building the world, the portraits), and only then the title goes
    await this.beginLoading();
    this.ui.dismissTitle();
    try {
      if (choice.action === "load") {
        const file = choice.save();
        if (file) await this.loadFromFile(file);
        else {
          this.abortLoading();
          await this.start(defaultSeed); // the save could not be read (a damaged or removed one): back to the title
        }
      } else if (choice.action === "campaign") await this.newCampaign(choice.seed);
      // the dungeon density is no choice of the menu any more (bug_fix_59, point 6): a new game keeps the title's default; the address may still name one (the tools and the playtest links do)
      else await this.newGame(choice.seed, true, choice.size, params.has("dungeons") ? parseDungeonDensity(params.get("dungeons")) : TITLE_DUNGEON_DENSITY, true);
    } catch (error) {
      this.abortLoading();
      throw error;
    }
  }

  /**
   * What "Load game" on the title screen offers. The world and the campaign are saved apart: the autosave of each is its
   * "Continue" entry, below them come the saves made in the menu and by F8. Slots without a save are left out.
   */
  private titleSaves(): Option<SaveRef>[] {
    const out: Option<SaveRef>[] = [];
    for (const kind of LISTED_KINDS) {
      const file = readSave(kind, "auto");
      if (file) out.push({ label: `Continue the ${kind === "world" ? "world" : "campaign"}`, value: () => file, note: describeSave(file) });
    }
    const continues = out.length;
    for (const kind of LISTED_KINDS) {
      const quick = readSave(kind, "quick");
      if (quick) out.push({ label: `${kindPrefix(kind)}${SLOT_NAMES.quick}`, value: () => quick, note: describeSave(quick), apart: continues > 0 && out.length === continues });
      for (const entry of listNamedSaves(kind)) out.push({ label: `${kindPrefix(kind)}${entry.name}`, value: () => readNamedSave(entry.id), note: entry.note, apart: continues > 0 && out.length === continues });
    }
    return out;
  }

  /** A new game in the hand-built campaign maps. The seed only decides the party's password riddles. */
  async newCampaign(seed: string): Promise<void> {
    this.setSeedInUrl(seed);
    this.world = new World(seed);
    this.state = newCampaignState(seed);
    this.over = false;
    await this.beginPlay();
    this.ui.log("The campaign begins in Fountain Head. Press J for your quest log.", "info");
  }

  /** `inTown`: begin on the street in front of the inn of Starthaven (what a player gets); false begins outside on the road, for the tools that measure the overworld. */
  async newGame(seed: string, inTown = true, size: WorldSize = DEFAULT_WORLD_SIZE, dungeons: DungeonDensity = FULL_DUNGEON_DENSITY, scaled = false): Promise<void> {
    this.setSeedInUrl(seed, size, dungeons);
    // the version the player chose decides the rule set of the world (Fantastic Islands has more monsters); a saved world keeps the one it was made with
    const ruleset = parseRuleset(activePackId());
    this.world = new World(seed, size, dungeons, ruleset);
    const start = this.world.startPosition();
    this.state = newGameState(seed, start, size, dungeons, ruleset);
    // bug_fix_59, points 4 and 6: the world pays what a default world pays (gold, experience, attribute and resistance points). The measure builds every place once (a few seconds, behind the loading screen of
    // the new game); the tools and the tests that start a game without the title screen keep the plain tables (`scaled` false)
    if (scaled) this.state.scale = await this.measureRewards();
    // a new game begins in Starthaven, on the street in front of the inn, with the back to its door
    const town = inTown ? this.world.poiById(START_TOWN_ID) : null;
    if (town) {
      const map = generateInterior(this.world, town, 0);
      const spot = innStart(map, buildMapContent(this.world, town, map));
      const front = this.world.frontOf(town);
      this.state.at = { mode: "interior", poiId: town.id, x: spot.x, y: spot.y, facing: spot.facing, ret: { x: front.x, y: front.y, facing: front.side } };
    }
    this.over = false;
    await this.beginPlay();
    this.ui.log(inTown ? `A new ${WORLD_SIZES[size].label.toLowerCase()} world: seed "${seed}". You stand on a street of Starthaven, in front of the inn.` : `A new ${WORLD_SIZES[size].label.toLowerCase()} world: seed "${seed}". Starthaven lies just ${{ N: "north", E: "east", S: "south", W: "west" }[start.facing]} of you.`, "info");
  }

  /**
   * The reward factors of a new world: the measure of every place takes ten to forty seconds, so it runs in pieces and the loading screen shows how far it is (bug_fix_88: the bar stood at 0 % until it was done).
   * The measure takes the first `LOAD_MEASURED` of the bar, building the first scene the rest.
   */
  private async measureRewards(): Promise<ReturnType<typeof rewardScaleOf>> {
    const loading = this.ui.loading;
    loading.window(0, LOAD_MEASURED);
    const steps = measureWorldSteps(this.world);
    let last = performance.now();
    for (let next = steps.next(); ; next = steps.next()) {
      if (next.done) {
        loading.window(LOAD_MEASURED, 1);
        return rewardScaleOf(next.value);
      }
      // the browser draws only when the work lets it: about every 80 ms the share goes up and a frame is waited for
      if (performance.now() - last < 80) continue;
      await loading.step(next.value);
      last = performance.now();
    }
  }

  private async loadFromFile(file: ReturnType<typeof readSave> & object): Promise<void> {
    const size = parseWorldSize(file.state.size);
    const dungeons = parseDungeonDensity(file.state.dungeons);
    this.setSeedInUrl(file.seed, size, dungeons);
    const ruleset = parseRuleset(file.state.ruleset);
    this.world = new World(file.seed, size, dungeons, ruleset);
    this.state = fromSaveFile(file);
    this.over = false;
    if (file.genVersion !== GEN_VERSION) {
      this.ui.log(`This save was made with generator version ${file.genVersion}; the world may look different.`, "bad");
      if (!this.state.campaign) this.migrateSave(file.genVersion);
    } else if (ruleset === "fantastic" && file.fantasticVersion !== FANTASTIC_GEN_VERSION) {
      // (the shape of the world is the same; only the monsters of Fantastic Islands changed, so nothing has to be moved)
      this.ui.log(`This save was made with version ${file.fantasticVersion ?? 0} of the Fantastic Islands monsters; the monsters may stand elsewhere.`, "bad");
    }
    await this.beginPlay();
  }

  /**
   * A save of an older generator: the towns and the footprint of every place changed, so a position inside an interior
   * or next to a place would be a wall now. Leave the interior through its way out and forget what was explored there.
   */
  private migrateSave(fromVersion: number): void {
    const s = this.state;
    const at = s.at;
    // before version 17 the world was endless, before 19 the islands lay elsewhere (other sizes, shapes, levels per island): the coordinates mean nothing now (the
    // party could stand in the sea), so it starts again in front of Starthaven
    if (fromVersion < 19) {
      const start = this.world.startPosition();
      s.at = { mode: "overworld", x: start.x, y: start.y, facing: start.facing };
      s.explored = new Explored(spanOf(s.size));
      s.loot = {};
      s.visited = new Set();
      return;
    }
    if (at.mode === "interior" && !at.poiId.startsWith("campaign:")) s.at = { mode: "overworld", x: at.ret.x, y: at.ret.y, facing: at.ret.facing };
    // the maps the party had explored count as explored on their new layout (22. 11. 2026: they came back blank, and the party had to walk them again)
    s.explored.revealInteriors((key) => {
      const [, place = "", floor = ""] = /^in:(.*):(\d+)$/.exec(key) ?? [];
      const poi = this.world.poiById(place);
      if (!poi) return null;
      try {
        const map = generateInterior(this.world, poi, Number(floor));
        return map.width * map.height;
      } catch {
        return null;
      }
    });
  }

  /** The closest tile the party can stand on, for a position that is no longer free (a place was built over it). */
  private nearestWalkableTile(x: number, y: number): { x: number; y: number } {
    for (let r = 0; r <= 8; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (isTileWalkable(this.world.tile(x + dx, y + dy))) return { x: x + dx, y: y + dy };
        }
      }
    }
    return { x, y };
  }

  private setSeedInUrl(seed: string, size: WorldSize = DEFAULT_WORLD_SIZE, dungeons: DungeonDensity = FULL_DUNGEON_DENSITY): void {
    const params = new URLSearchParams(location.search);
    params.set("seed", seed);
    params.set("size", size);
    params.set("dungeons", dungeons);
    history.replaceState(null, "", `${location.pathname}?${params.toString()}`);
  }

  private async beginPlay(): Promise<void> {
    cheats.god = false; // the debug cheats are for one game
    this.askedPoi = null;
    // bug_fix_59, point 7: the loading screen stands before the HUD shows and before the portraits load (a way in that does not come from the title: the resume after a reload, `?autostart=1`)
    await this.beginLoading();
    this.ui.setHudVisible(true);
    // the portraits of the chosen heroes in all their states, before the first frame (45th playtest, point 5)
    await this.preloadPortraits();
    const at = this.state.at;
    if (isCampaignPlace(at) && this.state.campaign) {
      await this.openCampaignMap(at.poiId.slice("campaign:".length), { x: at.x, y: at.y, rotation: { N: 0, E: 90, S: 180, W: 270 }[at.facing] }, false);
      return;
    }
    // coming from the campaign (title screen, load, new game): its mountains, houses and fountains must not stay in the world
    this.campaignView.dispose();
    if (at.mode === "interior") {
      const poi = this.world.poiById(at.poiId);
      if (poi) {
        await this.openInterior(poi, { x: at.x, y: at.y, facing: at.facing }, at.ret);
        return;
      }
    }
    const loc = at.mode === "overworld" ? at : { x: this.world.startPosition().x, y: this.world.startPosition().y, facing: "N" as Facing };
    // 57th playtest, point 8: a party saved on deep water (the Seafarer, Walk on Water) stands there again; only a tile it cannot stand on any more (a place was built over it) is moved
    const here = this.world.tile(loc.x, loc.y);
    const onSea = here.deco === 0 && here.ground === GROUND.WATER && canSail(this.state.party);
    const free = isTileWalkable(here) || onSea ? loc : { ...loc, ...this.nearestWalkableTile(loc.x, loc.y) };
    await this.enterOverworld(free.x, free.y, loc.facing);
  }

  // ---------------------------------------------------------------- world access

  private currentTile(x: number, y: number): TileInfo {
    return this.world.tile(x, y);
  }

  private heightAt(x: number, y: number): number {
    if (this.mode === "interior") return 0;
    return groundHeightAt((tx, ty) => this.world.tile(tx, ty), x, y);
  }

  private cellIndex(x: number, y: number): number {
    return y * this.interior!.map.width + x;
  }

  private monsterAt(x: number, y: number): MonsterInstance | undefined {
    return this.enc.monsters.find((m) => m.hp > 0 && m.x === x && m.y === y);
  }

  /** The tile of a step in progress already belongs to the party: a monster that takes it meanwhile would be walked into. */
  private enteredByParty(x: number, y: number): boolean {
    const e = this.player.entering;
    return !!e && e.x === x && e.y === y;
  }

  private gridView(settled = false): GridView {
    if (this.mode === "interior" && this.interior) {
      const rt = this.interior;
      const { map } = rt;
      return {
        walkable: (x, y) => x >= 0 && y >= 0 && x < map.width && y < map.height && map.cells[y * map.width + x] === CELL.FLOOR && !rt.blocked.has(y * map.width + x) && !rt.noMonster?.has(y * map.width + x) && !this.isClosedDoor(x, y, settled) && !this.enteredByParty(x, y) && !this.mascotSpotAt(x, y) && rt.actionAt.get(y * map.width + x)?.kind !== "stairs",
        water: () => false,
        // campaign maps have open ground that blocks nothing (water) and tiles that do (mountains, forests)
        opaque: (x, y) => {
          if (x < 0 || y < 0 || x >= map.width || y >= map.height) return true;
          const i = y * map.width + x;
          const cell = map.cells[i];
          if (cell === CELL.LOW && map.styles) return !!map.styles.list[map.styles.cell[i]!]?.model;
          return cell !== CELL.FLOOR || this.isClosedDoor(x, y, settled);
        },
        // the old game kept monsters from shooting past any item that blocks a cell (a closed gate above all), and here the
        // party's arrows and spells stop there as well; generated interiors keep their own rule, where only walls and closed
        // doors stop a shot
        obstacle: (x, y) => !!rt.campaign && rt.blocked.has(y * map.width + x),
        // the party can stand in front of a brittle wall's wall piece, and nothing reaches across it
        wallBetween: (x0, y0, x1, y1) => slabBetween(rt.slabs, map.width, x0, y0, x1, y1) || beamBetween(rt.beams, map.width, x0, y0, x1, y1),
        // 62nd playtest, point 7: the corners of the spaceship are round, a diagonal shot slips past them; everywhere else a wall at the corner stops it
        roundCorners: hasRoundWalls(map),
        // a monster that has noticed the party opens the sliding doors of the spaceship (not its airlocks, they have levers)
        opensDoor: (x, y) => {
          const a = rt.actionAt.get(y * map.width + x);
          return !!a && a.kind === "door" && a.params.slide === true && !this.state.opened.has(a.uid) && !this.enteredByParty(x, y) && !this.mascotSpotAt(x, y) && !rt.noMonster?.has(y * map.width + x);
        },
      };
    }
    return {
      walkable: (x, y) => {
        const t = this.world.tile(x, y);
        // shallow water is walkable for a swimming party, but a land monster never wades into it: only water monsters (and `both`, through `water`) cross it (37th playtest, point 2)
        return isTileWalkable(t) && t.ground !== GROUND.SHALLOW && t.poiId === null && !this.enteredByParty(x, y) && !this.mascotSpotAt(x, y) && !this.caravanAt(x, y) && !this.hutAt(x, y);
      },
      water: (x, y) => {
        const g = this.world.tile(x, y).ground;
        return (g === GROUND.WATER || g === GROUND.SHALLOW) && !this.enteredByParty(x, y) && !this.pirateAt(x, y);
      },
      opaque: (x, y) => {
        const t = this.world.tile(x, y);
        return t.deco === 1 || t.ground === GROUND.MOUNTAIN || t.ground === GROUND.POI_BLOCK;
      },
      // a hut (the straw hut, item 45, and a Monster Hut) is a solid thing: no arrow, bolt or spell passes through it (36th playtest); the view stays open (it is no mountain)
      obstacle: (x, y) => !!this.hutAt(x, y) || (this.world.tile(x, y).deco === DECO.LANDMARK && landmarkItemAt(this.world.wrapX(x), this.world.wrapY(y)) === STRAW_HUT),
    };
  }

  /** `settled`: a door that is open in the state counts as open although its leaves are still moving (who is woken by an opening door does not wait for the animation). */
  private isClosedDoor(x: number, y: number, settled = false): boolean {
    const a = this.interior?.actionAt.get(this.cellIndex(x, y));
    // a sliding door that is still opening is in the way as well (`InteriorView.isDoorPassable`)
    return !!a && a.kind === "door" && (!this.state.opened.has(a.uid) || (!settled && !this.interiorView.isDoorPassable(a.uid)));
  }

  /**
   * The party has opened a door of the spaceship: the monsters in reach that now have a way to the party wake up and come for it (user, 6. 11. 2026). Before, they woke at their
   * first turn, which came only with the next step of the party, when the door had shut again behind it.
   */
  private wakeMonstersBehindDoor(): void {
    if (this.mode !== "interior" || !this.interior?.map.spaceship || this.enc.monsters.length === 0) return;
    alertMonsters(this.gridView(true), this.enc, this.player.tx, this.player.ty);
    this.announceAwakeRobots();
  }

  /** The robots that have been woken (`MonsterInstance.alerted`) and have not announced it yet. */
  private readonly announcedRobots = new WeakSet<MonsterInstance>();

  /**
   * A robot that wakes up says so, once: an alarm (Iron Wizard, Terminator) or "target acquired" (Titanic Automato, ED-409). Several robots that wake together make each
   * noise once, not as many times as they are.
   */
  private announceAwakeRobots(): void {
    const sounds = new Set<number>();
    for (const m of this.enc.monsters) {
      if (!m.alerted || m.hp <= 0 || this.announcedRobots.has(m)) continue;
      this.announcedRobots.add(m);
      const sound = robotWakeSound(m.defId);
      if (sound !== null) sounds.add(sound);
    }
    for (const sound of sounds) this.audio.play(sound);
  }

  /** How far away from a sliding door of the spaceship (in cells, the larger of the two distances) the party must be for the door to close: one cell further than it takes to open it. */
  private static readonly DOOR_CLOSE_DISTANCE = 2;

  /**
   * The doors of the spaceship that are no airlocks shut again when the party has moved a cell away from them (user, 6. 11. 2026); an airlock, once opened, stays open. A door
   * is left open while a monster is in it or an awake one next to it (it has opened it and is on its way through). `silent` for the moment a level is entered, when nothing is seen to move.
   */
  private closeSlidingDoors(silent = false): void {
    const rt = this.interior;
    if (this.mode !== "interior" || !rt?.map.spaceship) return;
    let closed = false;
    for (const a of rt.content.actions) {
      // (an airlock stays open once opened, and so does a door that had to be picked: the lock is not picked again after it shut)
      if (a.kind !== "door" || a.params.airlock === true || a.params.locked === true || !this.state.opened.has(a.uid)) continue;
      if (Math.max(Math.abs(a.x - this.player.tx), Math.abs(a.y - this.player.ty)) < Game.DOOR_CLOSE_DISTANCE) continue;
      // a monster that is in the door stays; so does one that has noticed the party and stands next to it (it has opened the door and is on its way through: shutting it
      // before its next step would keep it from ever getting through); one that sleeps next to it does not hold it
      if (this.enc.monsters.some((m) => m.hp > 0 && (m.alerted || (m.x === a.x && m.y === a.y)) && Math.max(Math.abs(a.x - m.x), Math.abs(a.y - m.y)) <= 1)) continue;
      this.state.opened.delete(a.uid);
      this.interiorView.setDoor(a.uid, false);
      closed = true;
    }
    if (closed && !silent) this.audio.play(doorSound("slide"), 0.7);
  }

  private canEnter(x: number, y: number, ghost = false): boolean {
    if (this.over) return false;
    if (this.monsterAt(x, y)) return false;
    if (this.mascotSpotAt(x, y)) return false;
    if (this.caravanAt(x, y)) return false;
    if (this.hutAt(x, y)) return false;
    if (this.pirateAt(x, y)) return false;
    if (this.mode === "interior" && this.interior) {
      const { map, blocked } = this.interior;
      if (x < 0 || y < 0 || x >= map.width || y >= map.height) return false;
      const cell = map.cells[y * map.width + x];
      if (cell === CELL.LOW) return this.canCross(x, y);
      const i = y * map.width + x;
      // bug_fix_64, point 2: a wall that is giving way is a wall until its stone has gone down into the floor (the end of the sound)
      if (this.stoneSinking(i)) return false;
      // a brittle wall's cell is open to the party from the side opposite its wall piece; the wall piece itself is a wall
      const open = !blocked.has(i) || !!this.interior.slabs?.has(i);
      // the party never walks into a staircase or a Fort door of a tower: bumping into one climbs it (`climbStairs`)
      return cell === CELL.FLOOR && open && (ghost || !(crossesSlab(this.interior.slabs, map.width, this.player.tx, this.player.ty, x, y) || beamBetween(this.interior.beams, map.width, this.player.tx, this.player.ty, x, y))) && !this.isClosedDoor(x, y) && this.interior.actionAt.get(i)?.kind !== "stairs";
    }
    const t = this.world.tile(x, y);
    // shallow water (a ford, a shore) is swum, not walked: only for the Swimmer, and for whoever can cross deep water
    if (t.ground === GROUND.SHALLOW && t.deco === 0) return this.canSwim();
    if (isTileWalkable(t)) return true;
    // the Seafarer talent and spells let the party cross deep water as long as they last (lava is walked, and burns: `lavaStep`)
    if (t.deco === 0 && t.ground === GROUND.WATER) return canSail(this.state.party);
    return false;
  }

  private canSwim(): boolean {
    return canSwim(this.state.party);
  }

  /** Wall cells whose stone is still going down (`sinkWall`), by grid index, with the wall-clock time (ms) at which the way is free. The map beneath is open already, the party is not allowed in yet. */
  private sinkingStones = new Map<number, number>();

  /** The way through the cell is shut until the stone has gone down: `seconds` is the length of the sound that goes with it (the same time `InteriorView.sinkWall` takes). */
  private holdStone(index: number, seconds: number): void {
    this.sinkingStones.set(index, performance.now() + seconds * 1000);
  }

  private stoneSinking(index: number): boolean {
    const until = this.sinkingStones.get(index);
    if (until === undefined) return false;
    if (performance.now() >= until) {
      this.sinkingStones.delete(index);
      return false;
    }
    return true;
  }

  // ---------------------------------------------------------------- mode changes

  private worldPos(x: number, y: number): { x: number; y: number; z: number } {
    if (this.mode === "interior") return { x: cellCenterX(x), y: 0, z: cellCenterZ(y) };
    return { x: tileCenterX(x), y: this.heightAt(x, y), z: tileCenterZ(y) };
  }

  /**
   * Puts the loading screen up and freezes the party, before the old scene is torn down. Every way into a map goes through
   * here and `endLoading`, like the old game's `load_entities`.
   */
  private async beginLoading(): Promise<void> {
    this.busy = true;
    this.player.locked = true;
    await this.ui.loading.show();
  }

  /**
   * The new scene is built: waits until it can draw all of it (textures in, shaders compiled, monster models instanced), so that
   * no prop shows up alone before the walls around it, and takes the loading screen down. The party can move again afterwards.
   */
  private async endLoading(): Promise<void> {
    const loading = this.ui.loading;
    loading.set(LOAD_BUILT);
    await this.monsters.whenIdle((share) => loading.set(LOAD_BUILT + (LOAD_MONSTERS_IN - LOAD_BUILT) * share));
    await loading.step(LOAD_MONSTERS_IN);
    await whenDrawable(this.r.scene, (share) => loading.set(LOAD_MONSTERS_IN + (1 - LOAD_MONSTERS_IN) * share), () => loading.paint());
    // two frames with everything in place, so that textures and buffers are on the graphics card before the screen goes
    await afterFrames(this.r.scene, 2);
    await loading.hide();
    this.player.locked = false;
  }

  /** The loading screen must not outlive a map that could not be loaded (the party would be stuck behind it). */
  private abortLoading(): void {
    void this.ui.loading.hide(0);
    this.player.locked = false;
    this.busy = false;
  }

  private async enterOverworld(x: number, y: number, facing: Facing): Promise<void> {
    await this.bindCrystals();
    await this.beginLoading();
    try {
      await this.ui.loading.step(LOAD_DATA);
      this.mode = "overworld";
      this.interior = null;
      this.interiorView.dispose();
      this.setLamps([]);
      this.monsters.clear();
      this.sceneChanged();
      this.enc = this.freshEncounter();
      this.overworldSpawns.clear();
      this.props.setInstances(this.lootOwner, []);
      this.sky.setVisible(true);
      this.chunks?.dispose();
      // bug_fix_64, point 4: the castles of the kings that lost stand as ruins (every entry builds the chunks anew, so the kinds are set here)
      const winner = [...this.state.opened].find((k) => k.startsWith("king:winner="))?.split("=")[1];
      setRuinedCastleKinds(winner ? ALIGNMENTS.filter((k) => k !== winner) : []);
      this.chunks = new ChunkManager(this.world, this.r, this.terrain, this.props, chunkRadius(this.viewDistance), this.effects);
      this.state.at = { mode: "overworld", x, y, facing };
      const p = this.worldPos(x, y);
      this.player.place(x, y, facing, p.x, p.z);
      await this.ui.loading.step(LOAD_MONSTERS);
      this.chunks.update(x, y);
      await this.ui.loading.step(0.35);
      this.chunks.loadAll();
      await this.ui.loading.step(LOAD_MODELS);
      this.syncOverworldMonsters();
      await this.ui.loading.step(0.55);
      this.renderLoot();
      this.markExplored();
      this.updateAmbient();
      await this.endLoading();
    } catch (e) {
      this.abortLoading();
      throw e;
    }
    this.audio.playMusic(2);
    this.busy = false;
    this.refresh();
  }

  /** Builds and shows the interior of a POI. `at` and `ret` are used when a save is restored. */
  private async openInterior(poi: Poi, at?: { x: number; y: number; facing: Facing }, ret?: { x: number; y: number; facing: Facing }): Promise<void> {
    // "Cuteness over Function": a cave or dungeon of level 3 and more entered without the Capybara loses it for this game (a town, a castle, level 1 and level 2 are free: the Capybara sits in the start town, and a first level 2 place is easily entered before it is found)
    if ((poi.kind === "cave" || poi.kind === "dungeon") && poi.tier >= CUTE_FROM_TIER && this.state.party.mascot !== CUTE_MASCOT) achOf(this.state.party).mascotBroken = true;
    // the step counts of an earlier game (a load) would keep traps reloading for good
    this.trapFired.clear();
    await this.bindCrystals();
    await this.beginLoading();
    let map: InteriorMap;
    try {
      await this.ui.loading.step(0.02);
      map = generateInterior(this.world, poi, 0);
      await this.ui.loading.step(0.05);
      const content = buildMapContent(this.world, poi, map);
      if (import.meta.env.DEV && !map.showcase) {
        const issues = validateContent(map, content);
        if (issues.length) console.warn(`interior ${poi.id} has content issues`, issues);
      }
      await this.ui.loading.step(LOAD_DATA);
      await this.monsters.preload([
        ...content.actions.flatMap((a) => (typeof a.params.persona === "number" && (a.kind === "talent" || a.kind === "lore" || a.kind === "work" || a.kind === "king" || a.kind === "skullmiser" || a.kind === "quartermaster" || a.kind === "keeper") ? [personaModelId(a.params.persona)] : [])),
        ...(map.showcase ? [...map.showcase.monsters.map((m) => m.defId), ...map.showcase.personas.map((p) => personaModelId(p.persona))] : []),
      ]);
      await this.ui.loading.step(LOAD_MONSTERS);
      await this.props.ensure(this.staticInfo, [...INTERIOR_MODELS, ...CHEST_LID_MODELS, ...(map.showcase ? map.showcase.extras.map((e) => e.model) : []), ...caveModelKeys(map), ...castleGateModelKeys(map), ...roundModelKeys(map), ...pillarModelKeys(map), ...environmentModels(map, this.settings.environment), ...doorModelKeys(map, content), ...brokenWallModelKeys(map, content), ...trapModelKeys(content), ...themeModelKeys(content)], (share) => this.ui.loading.set(LOAD_MONSTERS + (LOAD_MODELS - LOAD_MONSTERS) * share));
      await this.ui.loading.step(LOAD_MODELS);
      // walls broken earlier are open
      for (const a of content.actions) if (a.kind === "breakable_wall" && this.state.broken.has(a.uid)) map.cells[a.y * map.width + a.x] = CELL.FLOOR;
      // the end room of a quest solved earlier is open
      const seal = map.dungeon?.endRoom?.seal;
      if (seal && this.state.opened.has(endFlag(map.key))) map.cells[seal.y * map.width + seal.x] = CELL.FLOOR;
      const blocked = new Set<number>();
      const actionAt = new Map<number, ActionInstance>();
      for (const a of content.actions) {
        actionAt.set(a.y * map.width + a.x, a);
        if (blocksCell(a) && !heapGone(a, this.state.opened)) blocked.add(a.y * map.width + a.x);
      }
      // the next steps (tearing down the old scene, building the walls) run without a pause: this is the last number the screen shows before them
      await this.ui.loading.step(0.52);
      this.chunks?.dispose();
      this.chunks = null;
      this.monsters.clear();
      this.sceneChanged();
      this.props.setInstances(this.lootOwner, []);
      this.mode = "interior";
      const beams = new Map<number, Facing>();
      for (const a of content.actions) if (a.kind === "decor" && Number(a.params.item) === SUPPORT_BEAM && (a.params.side === "E" || a.params.side === "S")) beams.set(a.y * map.width + a.x, a.params.side);
      this.interior = { poi, map, content, blocked, actionAt, beams };
      this.syncQuestBlocks();
      this.enc = this.freshEncounter();
      // the sliding doors of the spaceship are shut when the level is entered (a save may have been made with one open), the airlocks keep their state; they open and close as long as their sound plays
      if (map.spaceship) {
        const from = at ?? map.spawn;
        for (const a of content.actions) if (a.kind === "door" && a.params.airlock !== true && Math.max(Math.abs(a.x - from.x), Math.abs(a.y - from.y)) >= Game.DOOR_CLOSE_DISTANCE) this.state.opened.delete(a.uid);
        this.interiorView.slideSeconds = this.audio.durationOf(doorSound("slide"), 1.536);
      }
      this.interiorView.show(map, content, this.state.opened, this.state.broken, Object.keys(this.state.chestLeft));
      this.setLamps(crystalLamps(content, this.state.opened, ceilingHeightOf(map), (uid) => this.interiorView.ovenSpot(uid)), true);
      this.loadCrystals();
      this.syncShip(true);
      this.sky.setVisible(map.theme.open);
      this.spawnInteriorMonsters();
      this.spawnPersonas();
      this.spawnShowcase();
      const start = at ?? map.spawn;
      // back out on the tile in front of the place, looking away from it
      const front = this.world.frontOf(poi);
      const returnTo = ret ?? { x: front.x, y: front.y, facing: front.side as Facing };
      this.state.at = { mode: "interior", poiId: poi.id, x: start.x, y: start.y, facing: start.facing, ret: returnTo };
      const p = this.worldPos(start.x, start.y);
      this.player.place(start.x, start.y, start.facing, p.x, p.z);
      this.interiorView.focus(start.x, start.y);
      this.state.visited.add(poi.id);
      this.renderLoot();
      this.markExplored();
      this.updateAmbient();
      await this.endLoading();
    } catch (e) {
      this.abortLoading();
      throw e;
    }
    this.audio.playMusic(map.theme.music);
    this.audio.play(9012);
    this.ui.toast(this.placeTitle());
    this.busy = false;
    this.refresh();
    this.save("auto");
  }

  private async exitInterior(): Promise<void> {
    const at = this.state.at;
    if (at.mode !== "interior") return;
    this.busy = true;
    this.audio.play(9011);
    await this.enterOverworld(at.ret.x, at.ret.y, at.ret.facing);
    this.busy = false;
    this.save("auto");
  }

  // ---------------------------------------------------------------- monsters

  /** The old scene is gone: shots in the air vanish and effects that were still waiting for them are dropped. */
  private sceneChanged(): void {
    this.fxEpoch++;
    this.monsterFx.clear();
    this.fallen.clear();
    this.stormGroups.clear();
    this.viewed.clear();
    this.lootHeld.clear();
    this.volleyUntil = 0;
    this.projectiles.clear();
    this.sinkingStones.clear();
  }

  private monsterWorld(m: MonsterInstance): { x: number; y: number; z: number } {
    const def = monsterById(m.defId);
    const p = this.worldPos(m.x, m.y);
    if (this.mode === "overworld" && def.terrain === "water") p.y = -0.7;
    // on the 3D ground the plateau of the tile lies above the plane: a land monster stands on it, not in it (Wild Fungus sank while it bobbed)
    else if (this.mode === "overworld") p.y += groundPropLift();
    // (1.4.0, Fantastic Islands: on the 3D floor of a place the feet stand on the tiles and not in them)
    else if (this.mode === "interior" && !this.interior?.campaign && activePackId() === "fantastic") p.y += this.interiorView.standLift;
    return p;
  }

  /**
   * 58th playtest, point 1: a monster in the picture that the encounter does not know (a model that arrived after its monster had fallen, a view that outlived a load) stays for good, moves
   * about and, when the party walks into it, fills the screen with a giant body. Every second the views the game asked for are checked against the monsters of the encounter, and the strangers
   * go. What is kept: the monsters whose fall has not been shown yet (`fallen`); the persons and the showcase never were in `viewed`.
   */
  private pruneMonsterViews(): void {
    if (!this.state || this.mode === "title" || this.viewed.size === 0) return;
    const known = new Set(this.enc.monsters.map((m) => m.uid));
    for (const uid of [...this.viewed]) {
      if (known.has(uid) || this.fallen.has(uid)) continue;
      this.viewed.delete(uid);
      this.monsters.remove(uid);
    }
  }

  /** Is this tile the one the party stands on (or steps onto)? A monster is never placed there: the camera would be inside its body (58th playtest, point 1). */
  private onPartyTile(x: number, y: number): boolean {
    const wx = this.world.wrapX(x);
    const wy = this.world.wrapY(y);
    const p = this.player.entering;
    return (wx === this.world.wrapX(this.player.tx) && wy === this.world.wrapY(this.player.ty)) || (!!p && wx === this.world.wrapX(p.x) && wy === this.world.wrapY(p.y));
  }

  /** `fade` (seconds): the monster is not there when the scene is built but turns up (an ambush), so it fades in. */
  private addMonsterView(m: MonsterInstance, fade = 0): void {
    const p = this.monsterWorld(m);
    this.viewed.add(m.uid);
    void this.monsters.add(m.uid, m.defId, p.x, p.y, p.z, null, fade);
  }

  /** Places members of a group on free tiles around a centre. */
  private placeGroup(uidBase: string, ids: number[], cx: number, cy: number, free: (x: number, y: number) => boolean): MonsterInstance[] {
    const placed: MonsterInstance[] = [];
    const taken = new Set<string>();
    const queue: [number, number][] = [[cx, cy]];
    const seen = new Set<string>([`${cx},${cy}`]);
    for (let head = 0; head < queue.length && placed.length < ids.length; head++) {
      const [x, y] = queue[head]!;
      if (free(x, y) && !taken.has(`${x},${y}`) && !this.monsterAt(x, y)) {
        const i = placed.length;
        const uid = `${uidBase}#${i}`;
        taken.add(`${x},${y}`);
        if (!this.state.killed.has(uid)) placed.push(createMonster(uid, ids[i]!, x, y));
        else placed.push({ uid, defId: ids[i]!, x, y, hp: 0 });
      }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (Math.abs(nx - cx) > 3 || Math.abs(ny - cy) > 3 || seen.has(`${nx},${ny}`)) continue;
        seen.add(`${nx},${ny}`);
        queue.push([nx, ny]);
      }
    }
    return placed.filter((m) => m.hp > 0);
  }

  /** The persons of the old maps who sell talents stand on their cells (animated, they never move and never fight). */
  private spawnPersonas(): void {
    const rt = this.interior;
    if (!rt) return;
    for (const a of rt.content.actions) {
      const persona = a.kind === "talent" || a.kind === "lore" || a.kind === "work" || a.kind === "king" || a.kind === "skullmiser" || a.kind === "quartermaster" || a.kind === "keeper" ? a.params.persona : undefined;
      if (typeof persona !== "number" || !personaOf(persona) || !this.monsters.knows(personaModelId(persona))) continue;
      // they face the longest stretch of open ground next to them, the way a person in a street looks along it
      let bearing = 0;
      let longest = -1;
      let wallRun = 0;
      let wallBearing: number | null = null;
      for (const [facing, degrees] of [["N", 0], ["E", 90], ["S", 180], ["W", 270]] as const) {
        const [dx, dy] = FACING_VEC[facing];
        let run = 0;
        while (run < 8 && rt.map.cells[(a.y + dy * (run + 1)) * rt.map.width + (a.x + dx * (run + 1))] === CELL.FLOOR) run++;
        if (run > longest) {
          longest = run;
          bearing = degrees;
        }
        // Seth Squirm of the machine room stands with his back to the wall where he stands at one: of the directions with open floor in front and a wall behind him, the longer way wins
        if (persona === SETH && run > 0 && rt.map.cells[(a.y - dy) * rt.map.width + (a.x - dx)] !== CELL.FLOOR && run > wallRun) {
          wallRun = run;
          wallBearing = degrees;
        }
      }
      if (persona === SETH && wallBearing !== null) bearing = wallBearing;
      const p = this.worldPos(a.x, a.y);
      // (61st playtest, point 1: the floor of a town lies on its 3D plates, a hand over the flat quad; the person stands on them)
      void this.monsters.add(`npc:${a.uid}`, personaModelId(persona), p.x, p.y + this.interiorView.floorLift, p.z, { yaw: personaYaw(persona, bearing), idle: personaOf(persona)!.idle, face: activePackId() === "fantastic" });
    }
  }

  /**
   * The debug showcase: every monster and every person of the game stands on its cell, facing the party. They are views only, no monster of the encounter,
   * so none of them fights, blocks a cell or can be shot at (`interiors/showcase.ts`).
   */
  private spawnShowcase(): void {
    const showcase = this.interior?.map.showcase;
    if (!showcase) return;
    this.monsters.showcase = true;
    this.showcaseFronts.clear();
    for (const m of showcase.monsters) {
      if (!this.monsters.knows(m.defId)) continue;
      const p = this.worldPos(m.x, m.y);
      // (1.4.0: every monster stands once, in the Alert clip; it strikes as it does in the fight while the party stands on the cell south of it, `showcaseStrikes`. The floor of the showcase is the dungeon's
      // 3D floor; the water monsters stand as they do in the grip editor, `MonsterRenderer.showcase`)
      const uid = `showcase:m${m.defId}`;
      const lift = this.mode === "interior" && activePackId() === "fantastic" ? this.interiorView.standLift : 0;
      void this.monsters.add(uid, m.defId, p.x, p.y + lift, p.z);
      this.showcaseFronts.set(uid, { defId: m.defId, x: m.x, y: m.y + 1, wait: 0 });
    }
    for (const s of showcase.personas) {
      const model = personaModelId(s.persona);
      if (!personaOf(s.persona) || !this.monsters.knows(model)) continue;
      const p = this.worldPos(s.x, s.y);
      void this.monsters.add(`showcase:p${s.persona}`, model, p.x, p.y, p.z, { yaw: personaYaw(s.persona, 180), idle: personaOf(s.persona)!.idle, face: activePackId() === "fantastic" });
    }
  }

  /** In the showcase, a line with the kind, the number and the name of what stands on the cell (`showcaseLabelAt`); nothing anywhere else. */
  private sayShowcaseLabel(x: number, y: number): void {
    const showcase = this.interior?.map.showcase;
    const label = showcase ? showcaseLabelAt(showcase, x, y) : null;
    if (label) this.ui.log(label, "info");
  }

  private spawnInteriorMonsters(): void {
    const rt = this.interior!;
    const view = this.gridView();
    for (const s of rt.content.spawns) {
      for (const m of this.placeGroup(s.uid, s.monsterIds, s.x, s.y, (x, y) => view.walkable(x, y))) {
        this.enc.monsters.push(m);
        this.addMonsterView(m);
      }
    }
  }

  /** Keeps the wild monsters of the chunks around the party alive in the encounter. */
  private syncOverworldMonsters(): void {
    if (this.mode !== "overworld") return;
    const { tx, ty } = this.player;
    const px = Math.floor(tx / CHUNK_SIZE);
    const py = Math.floor(ty / CHUNK_SIZE);
    const view = this.gridView();
    // the world is a globe: a monster is kept at the copy of its place that is nearest to the party, so that it can be met across the seam
    for (const m of this.enc.monsters) {
      const nx = tx + wrapDelta(tx, m.x, this.world.width);
      const ny = ty + wrapDelta(ty, m.y, this.world.height);
      if (nx === m.x && ny === m.y) continue;
      m.x = nx;
      m.y = ny;
      const p = this.monsterWorld(m);
      this.monsters.place(m.uid, p.x, p.y, p.z);
    }
    const wanted = new Set<string>();
    this.refillHuts();
    this.placeHutMonsters(wanted, view);
    for (let cy = py - SPAWN_CHUNKS; cy <= py + SPAWN_CHUNKS; cy++) {
      for (let cx = px - SPAWN_CHUNKS; cx <= px + SPAWN_CHUNKS; cx++) {
        const key = `${cx},${cy}`;
        let spawns = this.overworldSpawns.get(key);
        if (!spawns) {
          spawns = chunkSpawns(this.world, cx, cy);
          this.overworldSpawns.set(key, spawns);
          for (const s of spawns) {
            // a world smaller than the view holds the same group in two chunks: the one that is there already stays
            if (this.enc.monsters.some((m) => m.uid.startsWith(`${s.uid}#`))) continue;
            const water = monsterById(s.monsterIds[0]!).terrain === "water";
            const free = water ? (tx: number, ty: number) => view.water(tx, ty) && this.world.tile(tx, ty).ground === GROUND.WATER && !this.onPartyTile(tx, ty) : (tx: number, ty: number) => view.walkable(tx, ty) && !this.onPartyTile(tx, ty);
            for (const m of this.placeGroup(s.uid, s.monsterIds, s.x, s.y, free)) {
              this.enc.monsters.push(m);
              this.addMonsterView(m);
            }
          }
        }
        for (const s of spawns) for (let i = 0; i < s.monsterIds.length; i++) wanted.add(`${s.uid}#${i}`);
      }
    }
    // forget monsters of chunks that are far away
    const before = this.enc.monsters.length;
    this.enc.monsters = this.enc.monsters.filter((m) => {
      const keep = wanted.has(m.uid) || Math.max(Math.abs(Math.floor(m.x / CHUNK_SIZE) - px), Math.abs(Math.floor(m.y / CHUNK_SIZE) - py)) <= SPAWN_CHUNKS + 1;
      if (!keep) this.monsters.remove(m.uid);
      return keep;
    });
    if (this.enc.monsters.length !== before) this.overworldSpawns = new Map([...this.overworldSpawns].filter(([k]) => {
      const [cx, cy] = k.split(",").map(Number) as [number, number];
      return Math.max(Math.abs(cx - px), Math.abs(cy - py)) <= SPAWN_CHUNKS + 1;
    }));
  }

  // ---------------------------------------------------------------- loot

  private mapKey(): string {
    return this.mode === "interior" && this.interior ? this.interior.map.key : "ow";
  }

  private lootHere(): LootPile[] {
    return (this.state.loot[this.mapKey()] ??= []);
  }

  /** Cells (`mapKey|x,y`) whose pile is not drawn yet because the monster that dropped it is still falling. */
  private readonly lootHeld = new Map<string, number>();

  private lootKey(x: number, y: number): string {
    return `${this.mapKey()}|${this.sameCell(x, y)}`;
  }

  /** The key of a cell: on the overworld, which is a globe, the same tile whichever copy of it the coordinates name. */
  private sameCell(x: number, y: number): string {
    return this.mode === "overworld" ? `${this.world.wrapX(x)},${this.world.wrapY(y)}` : `${x},${y}`;
  }

  /** Where a pile is drawn: on the overworld the copy of its tile that is nearest to the party. */
  private nearestTo(x: number, y: number): { x: number; y: number } {
    if (this.mode !== "overworld") return { x, y };
    return { x: this.player.tx + wrapDelta(this.player.tx, x, this.world.width), y: this.player.ty + wrapDelta(this.player.ty, y, this.world.height) };
  }

  private renderLoot(): void {
    const piles = this.lootHere().filter((p) => !this.lootHeld.has(this.lootKey(p.x, p.y)));
    const shown = piles.map((p) => {
      const at = this.nearestTo(p.x, p.y);
      const w = this.worldPos(at.x, at.y);
      // a pile lies on the 3D ground like any prop (`groundPropLift`), not in it
      return { key: this.lootKey(p.x, p.y), ...w, y: w.y + (this.mode === "overworld" ? groundPropLift() : 0) };
    });
    this.props.setInstances(
      this.lootOwner,
      shown.map((w) => ({ model: "obj_loot", x: w.x, y: w.y, z: w.z, rotY: 0, scale: 0.8 })),
    );
    // loot glows gold (32nd playtest, point 14); the lights of the pool come on with the first pile
    this.lootLamps = shown.map((w) => lampSource(LOOT_LAMP, w.x, w.z, `l:${w.key}`));
    this.enableLampLights();
    this.props.flush();
  }

  private collectLoot(x: number, y: number): void {
    const piles = this.lootHere();
    const here = this.sameCell(x, y);
    const i = piles.findIndex((p) => this.sameCell(p.x, p.y) === here);
    if (i < 0) return;
    const pile = piles[i]!;
    const party = this.state.party;
    if (pile.gold > 0) {
      gainGold(party, pile.gold);
      this.ui.log(`You collect ${thousands(pile.gold)} gold.`, "loot");
    }
    const left: typeof pile.items = [];
    for (const item of pile.items) {
      if (giveItem(party, item)) this.ui.log(`You take ${item.name.trim()}.`, "loot");
      else left.push(item);
    }
    pile.gold = 0;
    pile.items = left;
    if (left.length > 0) this.ui.log("Your backpacks are full. The rest stays on the ground.", "bad");
    else piles.splice(i, 1);
    this.audio.play(9020);
    this.renderLoot();
  }

  /** Puts loot on a cell. `hold`: the pile exists at once but is only drawn after `releaseLoot` (the monster that dropped it is still dying). */
  private dropLoot(x: number, y: number, gold: number, items: LootPile["items"], hold = false): void {
    if (gold <= 0 && items.length === 0) return;
    const piles = this.lootHere();
    const here = this.sameCell(x, y);
    let pile = piles.find((p) => this.sameCell(p.x, p.y) === here);
    if (!pile) piles.push((pile = { x, y, gold: 0, items: [] }));
    pile.gold += gold;
    pile.items.push(...items);
    if (hold) {
      const key = this.lootKey(x, y);
      this.lootHeld.set(key, (this.lootHeld.get(key) ?? 0) + 1);
    }
    this.renderLoot();
  }

  /** The monster is gone: its pile (if it left one) appears. */
  private releaseLoot(x: number, y: number, epoch: number): void {
    if (epoch !== this.fxEpoch) return; // the scene changed meanwhile and cleared the holds
    const key = this.lootKey(x, y);
    const left = (this.lootHeld.get(key) ?? 0) - 1;
    if (left > 0) this.lootHeld.set(key, left);
    else this.lootHeld.delete(key);
    this.renderLoot();
  }

  // ---------------------------------------------------------------- steps and triggers

  /** Set by an ambush for the rest of the current step. */
  private ambushGrace = false;

  /**
   * The old game fired a trap as soon as the party crossed the border of its cell, so the blade of a guillotine fell (and
   * the spears of a spring trap shot up) in front of the camera. Here the action runs on arrival, with the camera in the
   * plane of the thin blade or spear board, where it cannot be seen: so the animation starts as the step onto the cell
   * begins, and the trap has struck about when the party arrives.
   */
  private onStepStarted(x: number, y: number): void {
    // the party moves: a hero in the Dimensional Rift is back
    for (const i of cancelRifts(this.state.party)) this.ui.log(`${this.state.party.characters[i]!.name} steps back into the world.`, "info");
    const rt = this.interior;
    if (!rt) return;
    const a = rt.actionAt.get(this.cellIndex(x, y));
    if (!rt.campaign) {
      // a generated trap: the same reason, the same remedy; one that is spent (or the hovering party) does not fire
      if (a && trapKindOf(a) && !this.trapReloading(a.uid)) this.fireTrap(a);
      return;
    }
    const legacy = a?.legacy;
    if (legacy?.id !== 24 && legacy?.id !== 17) return;
    if (trapReloading(this.state.campaign!.progress, rt.campaign.slug, legacy.ex, legacy.ey, this.state.steps)) return;
    this.springTrap(legacy.id === 17 ? "spear" : "guillotine", x, y, trapRotation(legacy.ax));
  }

  /** A generated spear or guillotine trap goes off: the blade falls or the spears shoot up, and the spring sounds again as it starts back. */
  private fireTrap(a: ActionInstance): void {
    this.interiorView.playTrap(a.uid);
    this.later(0.3, () => this.audio.play(9037));
  }

  private springTrap(kind: TrapKind, x: number, y: number, rotation: number): void {
    this.campaignView.playTrap(kind, x, y, rotation);
    // the old game sounded the spring again when the moving part starts back
    this.later(0.3, () => this.audio.play(9037));
  }

  private async onArrived(x: number, y: number): Promise<void> {
    const s = this.state;
    // the cell was reached in this scene: an action on it may leave it (the exit of a town, a portal, a ladder), and `x, y` mean nothing in the next one
    const epoch = this.fxEpoch;
    s.steps++;
    cursorStepped();
    this.syncSurroundings();
    // a levitating party does not walk: the wind takes the place of the footsteps
    if (hasEffect(s.party, "levitate")) this.audio.levitateWind(0.6);
    else this.audio.play(this.mode === "overworld" ? stepSound(this.world.tile(x, y)) : 9010, 0.6);
    this.passTime(stepMinutes(this.outdoors(), s.party.talents));
    this.campaignView.focus(x, y);
    this.interiorView.focus(x, y);
    s.at = this.campaignLocation() ?? (this.mode === "interior" && s.at.mode === "interior" ? { ...s.at, x, y, facing: this.player.facing } : { mode: "overworld", x, y, facing: this.player.facing });
    this.markExplored();
    this.noteEndRoom(x, y);
    this.updateAmbient();
    this.collectLoot(x, y);

    if (this.mode === "overworld") {
      this.chunks?.update(x, y);
      this.syncOverworldMonsters();
      this.lavaStep(x, y);
      this.splashStep(x, y);
    } else if (this.interior) {
      const a = this.interior.actionAt.get(this.cellIndex(x, y));
      if (this.interior.campaign) {
        if (a?.legacy) await this.runCampaignAction(a);
      } else if (a && actionTrigger(a) === "enter") await this.useAction(a);
      // the empty perch (the Crow is with the party) can be walked over; it says whose it is
      else if (!this.interior.campaign) {
        const spot = this.mascotSpots().find((m) => m.x === x && m.y === y);
        if (spot && mascotSpotItem(spot.item, s.party.mascot) === BIRD_PERCH) this.ui.log(propLine(BIRD_PERCH), "info");
        // the monsters, people and models of the showcase have no action: their cell names them (an object's action says it itself, `useAction`)
        if (!a) this.sayShowcaseLabel(x, y);
      }
      this.closeSlidingDoors();
    }
    // Leaving the town on its exit cell asks first and the answer comes later: the overworld's monsters are there by then, and the town's coordinates (1, 6) put the party
    // next to a Kudo crab of the tile (2, 6) a whole world away, which hit it before anybody had moved (bug_fix_43, jade-wood-358). The new scene has its own turn.
    if (epoch !== this.fxEpoch) {
      this.ambushGrace = false;
      return;
    }
    // a rune or a teleporter may have set the party down elsewhere in the same place: what follows (the monsters' turn, what the party senses) is about where it stands now, not the cell
    // it came by (48th playtest, point x: a Perceptive party was asked about a brittle wall beside the cell of a staircase, on the floor it had just left)
    if (this.mode === "interior") {
      x = this.player.tx;
      y = this.player.ty;
    }

    if (this.ambushGrace) {
      // an ambush springs the monsters up in front of the party; the party gets the first move
      this.ambushGrace = false;
      updateBattleMode(this.enc, x, y, this.gridView());
    } else if (this.enc.monsters.length > 0 && !this.over) {
      // a monster that regenerates is whole again once the party is out of its action radius (it walked away, or a teleport or a jump put it elsewhere, `docs/REGELN_SPIEL.md`)
      restoreRegenerators(this.enc, x, y);
      updateBattleMode(this.enc, x, y, this.gridView());
      const events = monsterTurn(this.state.party, this.gridView(), this.enc, x, y, this.combatRng(), MONSTER_ACTION_RADIUS);
      this.handleEvents(events);
      updateBattleMode(this.enc, x, y, this.gridView());
    }
    this.minimapDirty = true;
    this.refresh();
    if (s.steps - this.lastAutosave >= 60) this.save("auto");

    // the pirate ship sails (when it is in sight) and, next to a party on the raft, takes it aboard
    if (this.mode === "overworld" && !this.over) await this.pirateTurn(x, y);

    // like the old outside map: the "enter" question comes on the tile in front of a place, the party never walks into it
    if (this.mode === "overworld" && !this.enc.battleMode && !this.over) {
      const place = this.world.poiAtEntrance(x, y);
      // 55th playtest, point 10: the question comes when the party steps up to the place; a step to another tile in front of the same place (a town has several) does not ask again.
      // The place is forgotten when the party has left its surroundings; bumping into it asks again, as before.
      if (this.askedPoi && !this.nextToPoi(x, y, this.askedPoi)) this.askedPoi = null;
      if (place && this.askedPoi !== place.id) {
        this.askedPoi = place.id;
        await this.promptEnterPoi(place.id);
      }
    }
    // (entering a place has changed the scene: the overworld's x, y are no cell of its map)
    if (epoch === this.fxEpoch && this.mode === "interior" && !this.enc.battleMode) {
      await this.senseBrittleWalls(x, y);
      await this.noticeBrittleWall(x, y);
    }
  }

  /**
   * The Cave Explorer talent (43rd playtest, follow-up): in a cave, a party that comes within three fields of a brittle wall stops, one of the heroes says that something
   * is hollow close by, and the player confirms. Once per wall (`senseFlag`); the hero and the words depend on the wall, so a save shows the same every time.
   */
  private async senseBrittleWalls(x: number, y: number): Promise<void> {
    const rt = this.interior;
    if (!rt || rt.campaign || rt.map.kind !== "cave" || this.over || this.busy || !this.state.party.talents.includes(CAVE_EXPLORER)) return;
    const near: ActionInstance[] = [];
    for (let dy = -SENSE_STEPS; dy <= SENSE_STEPS; dy++) {
      for (let dx = -SENSE_STEPS; dx <= SENSE_STEPS; dx++) {
        const cx = x + dx;
        const cy = y + dy;
        if (cx < 0 || cy < 0 || cx >= rt.map.width || cy >= rt.map.height) continue;
        const a = rt.actionAt.get(this.cellIndex(cx, cy));
        if (a?.kind === "breakable_wall" && !this.state.broken.has(a.uid) && !this.state.opened.has(senseFlag(a.uid))) near.push(a);
      }
    }
    const { map } = rt;
    const sensed = wallsSensed(x, y, near, (cx, cy) => cx >= 0 && cy >= 0 && cx < map.width && cy < map.height && map.cells[cy * map.width + cx] === CELL.FLOOR);
    const wall = near.find((a) => sensed.some((w) => w.x === a.x && w.y === a.y));
    if (!wall) return;
    this.state.opened.add(senseFlag(wall.uid));
    const heroes = activeCharacters(this.state.party).map((i) => this.state.party.characters[i]!);
    const hero = heroes[pickOf(`${wall.uid}:hero`) % Math.max(1, heroes.length)];
    if (!hero) return;
    this.player.locked = true;
    await this.ui.message(senseLine(hero.name, pickOf(wall.uid)), rt.poi.name);
    this.player.locked = false;
  }

  /** A step takes ten minutes in the open country (the overworld and the campaign's outside map), one in towns, castles, dungeons and caves. */
  private outdoors(): boolean {
    return this.mode === "overworld" || this.interior?.campaign?.slug === CAMPAIGN_OUTSIDE;
  }

  /** Lets game time pass and tells which spells and conditions ran out. */
  private passTime(minutes: number): void {
    this.syncSurroundings();
    const passed = advanceTime(this.state.party, minutes);
    // one line per turn of the week: ten days of work cross one or two of them, and a single summed line looked like a changing rate
    for (const pay of passed.interestPayments) if (pay > 0) this.ui.log(`The bank pays ${thousands(pay)} gold interest.`, "good");
    this.logEnded(passed.expired);
    this.logConditions(passed.conditions);
  }

  /** The overview of the title screen: every achievement with its picture (the lock while it has not dropped), name and description, and a bar for the four counters. */
  private async showAchievementOverview(): Promise<void> {
    const profile = this.achievements.profile;
    await this.ui.achievementOverview(
      percentDone(profile),
      ACHIEVEMENTS.map((a) => ({ id: a.id, name: a.name, description: a.description, unlocked: a.id in profile.unlocked, progress: progressOf(profile, a.id) }))
        // the achieved ones first, then the locked ones, each group A to Z
        .sort((a, b) => Number(b.unlocked) - Number(a.unlocked) || a.name.localeCompare(b.name, "en")),
    );
  }

  /** Drops an achievement; its dialog comes when nothing else is on the screen (`pumpAchievements`). */
  private award(id: string): void {
    if (this.achievements.award(id)) void this.pumpAchievements();
  }

  /** Marks the game as one that used a debug action: it earns no achievements and no counts any more. */
  private markCheated(): void {
    achOf(this.state.party).cheated = true;
  }

  /**
   * Shows the dialogs of the achievements that dropped, one after the other: the picture, "Congratulation, you have unlocked the "..." achievement!" (the name in quotation marks) and "Okay". It waits for a quiet moment
   * (no other window, no loading, the fight's animation over, the party free) and tries again a moment later; what the player has not confirmed stays in the profile for the next game.
   * `force` is for the end of the game, where the party is locked on purpose.
   */
  private async pumpAchievements(force = false): Promise<void> {
    if (this.achievementBusy || this.mode === "title" || !this.state) return;
    if (!this.achievements.nextUnseen()) return;
    const quiet = !this.ui.modalOpen && !this.ui.loading.active && (force || (!this.player.locked && performance.now() >= this.volleyUntil));
    if (!quiet) {
      this.achievementRetry ??= setTimeout(() => {
        this.achievementRetry = null;
        void this.pumpAchievements();
      }, 1500);
      return;
    }
    this.achievementBusy = true;
    try {
      for (let id = this.achievements.nextUnseen(); id; id = this.achievements.nextUnseen()) {
        const def = ACHIEVEMENT_BY_ID[id];
        if (def) {
          // the sound of a quest item found (`found_special_item`), as the user asked
          this.audio.play(9018);
          await this.ui.achievementScene(def.name, `Congratulation, you have unlocked the "${def.name}" achievement!`, id);
        }
        this.achievements.markSeen(id);
      }
    } finally {
      this.achievementBusy = false;
    }
  }

  /** What the game has earned since the last look goes to the profile (counters, heroes); called after every step and service action. */
  private syncAchievements(): void {
    this.achievements.sync(this.state.party);
    if (this.achievements.nextUnseen()) void this.pumpAchievements();
  }

  /**
   * The first time a hero is 80 or older, once per game: the player is told that from now on heroes can die of old age (for good) and grow weaker (13. 11. 2026).
   * Called wherever years can be added: the clock, a ghost's touch, a spell's price. The flag is in the party, so a save does not show it twice.
   */
  private checkOldAge(): void {
    const party = this.state?.party;
    if (!party || party.oldAgeShown || !anyoneOld(party)) return;
    party.oldAgeShown = true;
    void this.ui.message(
      `A hero has reached the age of ${OLD_AGE}. From now on, whenever a year passes (or magic adds years), heroes of ${OLD_AGE} and older can die of old age, and for good: no temple and no spell brings them back. The older they get, the weaker they grow: all base attributes and resistances shrink, and new points only count in part. Only a hero who was aged by magic can be saved: the temple of a tier 5 town takes the magical age off for 100'000 gold a year.`,
      "Old age",
    );
  }

  /** Poison killing, drink turning into weakness, sleep ending: what the clock did to the heroes. The last hero to fall ends the game. */
  private logConditions(events: ConditionEvent[]): void {
    const party = this.state.party;
    for (const e of events) {
      const name = e.name ?? party.characters[e.character]?.name;
      if (name) this.ui.log(conditionEventText(name, e), e.outcome === "died" ? "bad" : "info");
    }
    if (events.some((e) => e.outcome === "died") && !party.characters.some((c) => canAct(c)) && !this.over) void this.gameOver();
    // the clock, the camp and the fight all end here: this is where the first hero of 80 is noticed
    this.checkOldAge();
  }

  private logEnded(expired: TimedEffect[]): void {
    for (const e of expired) this.ui.log(e.kind === "light" ? "Your light fades." : e.kind === "protection" ? "Your protection wears off." : e.kind === "blessed" ? "The blessing fades." : `The ${e.kind.replace(/_/g, " ")} spell ends.`, "info");
  }

  private async onBlocked(x: number, y: number): Promise<void> {
    if (this.over || this.busy) return;
    // melee: a step to a free tile is refused, as are the spells that carry the party away (`spellRefusal`); a monster in the way is still fought
    if (this.enc.battleMode && this.canEnter(x, y)) {
      this.audio.play(9014, 0.5);
      this.ui.log(IN_MELEE_STEP, "bad");
      return;
    }
    // the party stands in a brittle wall's cell and bumps into its wall piece: the cell's own action asks about the wall (as the
    // old game did on entering), and a monster behind the wall piece is out of reach
    const rt = this.interior;
    if (this.mode === "interior" && rt?.slabs && rt.slabs.get(this.cellIndex(this.player.tx, this.player.ty)) === stepFacing(x - this.player.tx, y - this.player.ty)) {
      const own = rt.actionAt.get(this.cellIndex(this.player.tx, this.player.ty));
      if (own?.legacy) {
        this.passTime(ACTION_MINUTES);
        await this.runCampaignAction(own);
        return;
      }
      this.audio.play(9014, 0.35);
      return;
    }
    const m = this.monsterAt(x, y);
    if (m) {
      await this.attackMonster(m);
      return;
    }
    if (this.crystalAt(x, y)) {
      await this.takeCrystalBack(x, y);
      return;
    }
    // the pirate ship: on the raft the party is pulled aboard, anywhere else it is only a ship in the way
    if (this.pirateAt(x, y)) {
      if (this.onRaft()) await this.pirateMeeting();
      else this.audio.play(9014, 0.35);
      return;
    }
    const spot = this.mascotSpotAt(x, y);
    if (spot) {
      await this.meetMascot(spot);
      return;
    }
    const caravan = this.caravanAt(x, y);
    if (caravan) {
      await this.visitCaravan(caravan);
      return;
    }
    const hut = this.hutAt(x, y);
    if (hut) {
      await this.visitHut(hut);
      return;
    }
    if (this.mode === "overworld") {
      // a town, castle, dungeon entrance, cave or pyramid is an object on the map: walking into it asks to enter. A town has its streets open
      // on every side; the others have one opening, on the side the roads end at, and only the tiles in front of it (two for a place two
      // tiles wide) lead in (from there the party may also bump into the place to be asked again)
      const poiId = this.world.tile(x, y).poiId;
      const poi = poiId ? this.world.poiById(poiId) : null;
      if (poi) {
        if (poi.kind === "town" || poiEntrances(poi).some((e) => e.x === this.world.wrapX(this.player.tx) && e.y === this.world.wrapY(this.player.ty))) {
          await this.promptEnterPoi(poi.id);
          return;
        }
        this.ui.log(`There is no way in on this side of the ${poi.kind === "dungeon" && poi.size === 3 ? "pyramid" : poi.kind === "dungeon" && poi.size === 2 ? "tower" : poi.kind}. Its entrance is elsewhere.`, "info");
      } else if (this.world.tile(x, y).deco === DECO.LANDMARK) {
        // a well, a hut, a stone head: everything the party bumps into says what it is (trees and mountains are the exception); about a third of the wells, fountains and stone heads are magic
        const boon = landmarkBoon(this.world, x, y);
        if (boon) await this.useBoon(x, y, boon);
        else if (landmarkIsCottageAt(this.world.wrapX(x), this.world.wrapY(y))) this.ui.log(COTTAGE_LINES[0]!, "info");
        else this.ui.log(propLine(landmarkItemAt(this.world.wrapX(x), this.world.wrapY(y)), `${this.world.wrapX(x)},${this.world.wrapY(y)}`), "info");
      } else if (this.world.tile(x, y).ground === GROUND.SHALLOW) {
        this.ui.log("The water is too deep to wade through. Someone who can swim could cross it.", "info");
      } else if (this.world.tile(x, y).ground === GROUND.WATER) {
        this.ui.log("Open water. Only a seafarer, or a spell that lets you walk on water, gets across.", "info");
      }
    }
    if (this.mode === "interior" && this.interior) {
      // the stone of a wall that has just been opened is still going down: a bump against it, nothing to use
      if (this.stoneSinking(this.cellIndex(x, y))) {
        this.audio.play(9014, 0.35);
        return;
      }
      const a = this.interior.actionAt.get(this.cellIndex(x, y));
      if (this.interior.campaign) {
        if (a?.legacy) {
          this.passTime(ACTION_MINUTES);
          await this.runCampaignAction(a);
          return;
        }
        // an object without a story action of its own still answers when the party bumps into it
        const model = this.interior.campaign.model;
        const abs = model.toAbsolute(x, y);
        const item = model.get(abs.x, abs.y)?.i;
        if (item !== undefined && MAP_ITEMS[item]?.obstacle) {
          await this.examineItem(item, x, y);
          return;
        }
        this.audio.play(9014, 0.35);
        return;
      }
      // a staircase or a Fort door of a tower: the party does not walk into it, it climbs it
      if (a?.kind === "stairs") {
        await this.climbStairs(a);
        return;
      }
      // 58th playtest, point 7: the party answered "Stay" on the exit cell and pushes on towards the gate: the question comes up again (the exit cell is a gap in a wall, so
      // the step onwards is a bump, and no new step onto the cell is made)
      const onExit = this.interior.actionAt.get(this.cellIndex(this.player.tx, this.player.ty));
      if (onExit?.kind === "transfer" && onExit.params.mode === "poi_exit" && !this.interior.campaign) {
        const back = FACING_DELTA[this.interior.map.spawn.facing];
        if (x - this.player.tx === -back.dx && y - this.player.ty === -back.dy) {
          this.passTime(ACTION_MINUTES);
          await this.useAction(onExit);
          return;
        }
      }
      // bug_fix_55, point 5: the party stands on the cell of a shop it has just left and walks on into the door wall (it forgot something): the shop opens again.
      // Stepping onto the cell enters a shop, so the cell itself can only be entered again from the wall behind it.
      const here = this.interior.actionAt.get(this.cellIndex(this.player.tx, this.player.ty));
      if (here?.kind === "service") {
        const lot = this.interior.map.lots.find((l) => l.door.x === here.x && l.door.y === here.y);
        const back = lot ? FACING_DELTA[lot.door.facing] : null;
        if (back && x === here.x - back.dx && y === here.y - back.dy) {
          this.passTime(ACTION_MINUTES);
          await this.useAction(here);
          return;
        }
      }
      // a wall that can be broken is just a wall to a party that cannot tell
      // a door that is on its way open is neither a wall to bump against nor to be opened again: the party waits
      if (a?.kind === "door" && this.state.opened.has(a.uid)) return;
      const plainWall = a?.kind === "breakable_wall" && !this.state.party.talents.includes("talent_perceptive");
      if (a && !plainWall && actionTrigger(a) === "interact" && !(ACTION_DEFS[a.kind].persistence === "once" && this.state.opened.has(a.uid))) {
        this.passTime(ACTION_MINUTES);
        await this.useAction(a);
        return;
      }
      if (a && a.kind === "treasure") this.ui.log(emptyContainerLine(a.params.chest), "info");
    }
    this.audio.play(9014, 0.35);
  }


  /**
   * A magic well, fountain or stone head of the open land (`landmarkBoon`): once a day it raises one attribute or resistance of the whole party for twelve hours.
   * The day it was used is part of the key, like the fountains of the places (`useAction`), so the save needs nothing new.
   */
  private async useBoon(x: number, y: number, boon: LandmarkBoon): Promise<void> {
    const day = Math.floor(this.state.party.minutes / MINUTES_PER_DAY);
    const used = `boon:${this.world.wrapX(x)},${this.world.wrapY(y)}@${day}`;
    if (this.state.opened.has(used)) {
      this.audio.play(9014, 0.35);
      this.ui.log(BOON_SPENT[boon.source], "info");
      return;
    }
    this.passTime(ACTION_MINUTES);
    // the keys of the days before are of no use any more
    for (const k of [...this.state.opened]) if (k.startsWith("boon:") && !k.endsWith(`@${day}`)) this.state.opened.delete(k);
    this.state.opened.add(used);
    applyBoon(this.state.party, boon.stat, boon.amount);
    this.audio.play(9032);
    this.ui.log(boonText(boon.source, boon.pick, boon.stat, boon.amount, BOON_HOURS), "good");
    this.refresh();
  }

  /**
   * What happens when the party bumps into a map object that has no action of its own. Fountains work like the ones in
   * generated towns (the old fountains were decoration only); everything else says what it is.
   */
  private async examineItem(item: number, x: number, y: number): Promise<void> {
    if (item === 2) {
      this.passTime(ACTION_MINUTES);
      await this.useAction({ uid: `${this.interior!.map.key}#fountain:${x},${y}`, kind: "fountain", x, y, params: { heal: 10 } });
      return;
    }
    this.ui.log(propLine(item, `${this.interior!.map.key}:${x},${y}`), "info");
    this.audio.play(9014, 0.35);
  }

  // ---------------------------------------------------------------- campaign

  /** Cell grid, content and the sets the movement code needs, derived from the campaign model as it is now. */
  private campaignSnapshot(model: CampaignMapModel): Pick<InteriorRuntime, "map" | "content" | "blocked" | "actionAt" | "noMonster" | "slabs"> {
    const map = model.toInteriorMap();
    const content = model.toContent();
    const blocked = new Set<number>();
    const slabs = new Map<number, Facing>();
    const noMonster = new Set<number>();
    const actionAt = new Map<number, ActionInstance>();
    for (const a of content.actions) {
      const i = a.y * map.width + a.x;
      actionAt.set(i, a);
      if (a.legacy?.id === 26) noMonster.add(i);
    }
    for (const [x, y, c] of model.entries()) {
      // a closed door or a brittle wall is a floor cell for the renderer (it holds the door model) that nobody can enter
      const shut = c.b !== undefined && CAMPAIGN_BLOCKS[c.b]?.cls === "floor" && !model.isWalkable(x, y);
      if (!shut && (c.i === undefined || !model.hasObstacle(x, y))) continue;
      const l = model.toLocal(x, y);
      if (l.x >= 0 && l.y >= 0 && l.x < map.width && l.y < map.height) {
        blocked.add(l.y * map.width + l.x);
        // only the party may step into a brittle wall's cell, and only an empty one
        const side = model.slabAt(x, y);
        if (side && !model.hasObstacle(x, y)) slabs.set(l.y * map.width + l.x, side);
      }
    }
    return { map, content, blocked, actionAt, noMonster, slabs };
  }

  private campaignPoi(model: CampaignMapModel): Poi {
    const family = model.dominantFamily();
    const kind: PoiKind = family === "city" || family === "outside" ? "town" : family === "fortress" ? "castle" : family === "cave" ? "cave" : "dungeon";
    return { id: `campaign:${model.slug}`, kind, name: model.name, x: 0, y: 0, size: 1, side: "S", region: { rx: 0, ry: 0 }, anchor: false, tier: 1, biome: BIOME.MEADOW };
  }

  /** Keeps the cell changes of the current map in the save state. */
  private stashCampaign(): void {
    const camp = this.state.campaign;
    const rt = this.interior;
    if (camp && rt?.campaign) camp.maps[rt.campaign.slug] = rt.campaign.model.exportOverrides();
  }

  /** Where the party stands, in the editor's coordinates, for the save file. */
  private campaignLocation(): GameState["at"] | null {
    const rt = this.interior;
    if (!rt?.campaign) return null;
    const abs = rt.campaign.model.toAbsolute(this.player.tx, this.player.ty);
    return { mode: "interior", poiId: `campaign:${rt.campaign.slug}`, x: abs.x, y: abs.y, facing: this.player.facing, ret: { x: 0, y: 0, facing: "S" } };
  }

  /**
   * Loads and shows a campaign map. `at` is in the map's own (editor) coordinates and is repaired when it is not free
   * ground; without it the party appears where the old editor put the start.
   */
  private async openCampaignMap(slug: string, at?: { x: number; y: number; rotation: number }, stash = true): Promise<void> {
    const camp = this.state.campaign;
    if (!camp) return;
    await this.beginLoading();
    let model: CampaignMapModel;
    let music: number;
    try {
      const from = this.interior?.campaign?.slug ?? "";
      if (stash) this.stashCampaign();
      model = await loadCampaignMap(slug, camp.maps[slug] ?? {});
      await this.ui.loading.step(LOAD_DATA);
      await this.props.ensure(this.staticInfo, [...CampaignView.modelKeys(model), ...environmentModels(model.toInteriorMap(), this.settings.environment), "obj_loot"], (share) => this.ui.loading.set(LOAD_DATA + (LOAD_MODELS - LOAD_DATA) * share));
      await this.ui.loading.step(LOAD_MODELS);
      const start = model.safeStart();
      const arrive = at ? arrival(model, at.x, at.y, at.rotation, from) : { x: start.x, y: start.y, rotation: { N: 0, E: 90, S: 180, W: 270 }[start.facing] };
      await this.ui.loading.step(0.52);
      this.chunks?.dispose();
      this.chunks = null;
      this.monsters.clear();
      this.sceneChanged();
      this.props.setInstances(this.lootOwner, []);
      this.mode = "interior";
      this.enc = this.freshEncounter();
      const snap = this.campaignSnapshot(model);
      this.interior = { poi: this.campaignPoi(model), ...snap, campaign: { slug, model } };
      this.campaignView.mascot = this.state.party.mascot;
      this.campaignView.show(model, snap.map, snap.content);
      this.setLamps(this.collectLamps(model));
      this.sky.setVisible(snap.map.theme.open);
      this.spawnInteriorMonsters();
      const local = model.toLocal(arrive.x, arrive.y);
      const facing = facingOfRotation(arrive.rotation);
      const p = this.worldPos(local.x, local.y);
      this.player.place(local.x, local.y, facing, p.x, p.z);
      this.campaignView.focus(local.x, local.y);
      this.interiorView.focus(local.x, local.y);
      const place = this.campaignLocation();
      if (place) this.state.at = place;
      this.state.visited.add(`campaign:${slug}`);
      this.renderLoot();
      this.markExplored();
      this.updateAmbient();
      music = model.music || snap.map.theme.music;
      await this.endLoading();
    } catch (e) {
      this.abortLoading();
      throw e;
    }
    this.audio.playMusic(music);
    this.audio.play(9012);
    this.ui.toast(model.name);
    this.busy = false;
    this.refresh();
    this.save("auto");
  }

  /** Rebuilds what the party sees and walks on after an action changed the map. */
  private campaignChanged(): void {
    const rt = this.interior;
    if (!rt?.campaign) return;
    const snap = this.campaignSnapshot(rt.campaign.model);
    Object.assign(rt, snap);
    this.campaignView.mascot = this.state.party.mascot;
    this.campaignView.update(snap.map);
    this.campaignDirty = false;
    this.minimapDirty = true;
  }

  /** Talents and spells that let the party cross water. */
  private canCross(x: number, y: number): boolean {
    const rt = this.interior;
    if (!rt?.campaign) return false;
    const abs = rt.campaign.model.toAbsolute(x, y);
    const water = rt.campaign.model.blockDef(abs.x, abs.y)?.water;
    if (!water) return false;
    const party = this.state.party;
    return party.talents.includes(`talent_${water}`) || hasEffect(party, "walk_on_water");
  }

  private campaignHost(model: CampaignMapModel): CampaignHost {
    const ui = this.ui;
    const state = this.state;
    const cellOf = (x: number, y: number) => model.toLocal(x, y);
    return {
      party: state.party,
      progress: state.campaign!.progress,
      map: model,
      rng: new Rng(seedFromString(`${state.seed}:campaign:${state.steps}:${state.kills}:${state.party.minutes}:${state.party.gold}`)),
      ui: {
        message: (text) => ui.message(text),
        confirm: (text) => ui.confirm("", text, "Yes", "No"),
        pickCharacter: (question, includeIncapacitated = false) => pickHeroPortrait(ui, state.party, question, (c) => includeIncapacitated || canAct(c), true),
        askText: (question) => ui.prompt(question),
        pickPortal: (title, options) => ui.choose(title, "", options),
        sound: (id) => this.audio.play(id),
        log: (text, kind) => ui.log(text, kind),
      },
      port: {
        teleport: (x, y, rotation) => {
          const l = cellOf(x, y);
          const p = this.worldPos(l.x, l.y);
          this.player.place(l.x, l.y, facingOfRotation(rotation, this.player.facing), p.x, p.z);
          this.campaignView.focus(l.x, l.y);
          this.interiorView.focus(l.x, l.y);
          this.markExplored();
          this.updateAmbient();
          this.pendingArrival = { x: l.x, y: l.y };
        },
        transfer: async (slug, x, y, rot) => {
          this.pendingTravel = { slug, x, y, rot };
        },
        changed: () => {
          this.campaignDirty = true;
        },
        addMonster: (x, y, id) => {
          const l = cellOf(x, y);
          const m = createMonster(`c:${model.slug}:${x},${y}:m#0`, id, l.x, l.y);
          if (state.killed.has(m.uid)) return;
          this.enc.monsters.push(m);
          this.addMonsterView(m, APPEAR_SECONDS);
        },
        openService: (service, tier) => this.openCampaignService(service, tier),
        hurt: (i) => {
          ui.hitCard(i);
          ui.hurtFlash();
          this.audio.play(this.painSound(i), 0.8);
        },
        checkDefeat: () => {
          if (isDefeated(state.party) && !this.over) void this.gameOver();
        },
        gate: (item, x, y, rotation, direction) => {
          const l = cellOf(x, y);
          this.campaignView.playGate(item, l.x, l.y, rotation, direction);
        },
        trap: (kind, x, y, rotation) => {
          // stepping onto the cell has started the animation already
          const l = cellOf(x, y);
          if (!this.campaignView.trapJustSprung(l.x, l.y)) this.springTrap(kind, l.x, l.y, rotation);
        },
        steps: () => state.steps,
        refresh: () => this.refresh(),
      },
    };
  }

  private async openCampaignService(service: ServiceKind, tier: number): Promise<void> {
    const rt = this.interior;
    if (!rt?.campaign) return;
    const here = rt.campaign.model.toAbsolute(this.player.tx, this.player.ty);
    const poi: Poi = { ...rt.poi, id: `campaign:${rt.campaign.slug}:${here.x},${here.y}` };
    const progress = this.state.campaign!.progress;
    this.audio.playMusic(serviceMusic(service));
    this.audio.play(9001);
    this.setShopOpen(true);
    await openService(this.ui, service, {
      party: this.state.party,
      world: this.world,
      rootSeed: this.world.rootSeed,
      poi,
      tier,
      x: here.x,
      y: here.y,
      changed: () => this.refresh(),
      sound: (id) => this.audio.play(id),
      soldOut: this.state.opened,
      log: (t, k) => this.ui.log(t, k),
      passTime: (minutes) => this.passTime(minutes),
      rumour: () => {
        const rng = new Rng(seedFromString(`${this.state.seed}:rumour:${this.state.steps}:${this.state.party.minutes}`));
        const intro = TEXTS[308 + rng.int(10)]!;
        // one time in five the barkeep lets a password slip (the five riddles of this tavern's level)
        if (rng.int(5) === 0 && progress.passwords.length > 0) {
          const level = Math.max(1, Math.min(20, tier));
          const from = (level - 1) * 5;
          const pool = progress.passwords.slice(from, from + 5).concat(progress.passwords.slice(0, 5));
          const answer = RIDDLES_MASTER[pool[rng.int(pool.length)]!]?.answer ?? "";
          const text = [318, 320, 322][rng.int(3)]!;
          return `${intro}\n${TEXTS[text]}${answer}${TEXTS[text + 1]}`;
        }
        return `${intro}\n${RUMORS[rng.int(RUMORS.length)]}`;
      },
    });
    this.setShopOpen(false);
    this.audio.playMusic(rt.map.theme.music);
    this.save("auto");
  }

  /** Runs the action on a campaign cell, then whatever it queued (travel, arrival on a teleport target). */
  private async runCampaignAction(a: ActionInstance): Promise<void> {
    const rt = this.interior;
    if (!rt?.campaign || !a.legacy || this.busy) return;
    this.busy = true;
    this.player.locked = true;
    const model = rt.campaign.model;
    try {
      const engine = new LegacyEngine(this.campaignHost(model));
      await engine.activate(a.legacy.ex, a.legacy.ey);
      for (let guard = 0; guard < 5; guard++) {
        if (this.campaignDirty) this.campaignChanged();
        if (this.pendingTravel) {
          const t = this.pendingTravel;
          this.pendingTravel = null;
          this.busy = false;
          await this.openCampaignMap(t.slug, { x: t.x, y: t.y, rotation: t.rot });
          return;
        }
        const arrive = this.pendingArrival;
        if (!arrive) break;
        this.pendingArrival = null;
        const next = this.interior?.actionAt.get(this.cellIndex(arrive.x, arrive.y));
        if (next?.legacy) await engine.activate(next.legacy.ex, next.legacy.ey);
      }
      if (this.campaignDirty) this.campaignChanged();
    } finally {
      this.busy = false;
      this.player.locked = false;
    }
    this.refresh();
  }

  /** The quests as the log shows them: the campaign keeps its own list, the generated world's is read from its plan and the flags in the save (`game/questLog.ts`). */
  private questLogView(): QuestLogView {
    const progress = this.state.campaign?.progress;
    if (progress) return { open: Object.keys(progress.quests.active).map(tidy), done: Object.keys(progress.quests.completed).map(tidy) };
    const carried = carriedItems(this.state.party);
    return worldQuestLog({ world: this.world, opened: this.state.opened, visited: this.state.visited, carried: (type) => carried.filter((i) => i.type === type).length });
  }

  private async openQuestLog(): Promise<void> {
    if (this.ui.modalOpen) return;
    const view = this.questLogView();
    const campaign = !!this.state.campaign;
    await this.ui.panel((close, root) => {
      const list = (title: string, names: string[], empty: string): HTMLElement => {
        const box = document.createElement("div");
        box.append(Object.assign(document.createElement("h3"), { textContent: title }));
        if (names.length === 0) box.append(Object.assign(document.createElement("p"), { textContent: empty, className: "small" }));
        for (const n of names) {
          const p = Object.assign(document.createElement("p"), view.notes?.[n] ? { title: `Notes\n${view.notes[n]}`, className: "has-note" } : {});
          p.append(...placeSegments(n, view.places ?? []).map((s) => (s.bold ? Object.assign(document.createElement("strong"), { textContent: s.text }) : s.text)));
          box.append(p);
        }
        return box;
      };
      const button = Object.assign(document.createElement("button"), { className: "btn close", textContent: "Close (Esc)", onclick: close });
      root.append(
        button,
        Object.assign(document.createElement("h2"), { textContent: "Quests" }),
        list("Open", view.open, campaign ? "No open quests. Talk to the people of the maps." : "No open quests yet. Enter the caves and dungeons, talk to the people of the towns."),
        list("Completed", view.done, "Nothing completed yet."),
      );
    });
  }

  // ---------------------------------------------------------------- POIs

  // ---------------------------------------------------------------- mascots

  private mascotCache: { key: string; spots: MascotSpot[] } | null = null;
  /** What the mascot props show now: the scene and the party's mascot. */
  private mascotShown = "";

  /** The mascots' places of the scene the party is in: the four wild ones outside, the Crow's perch in the start town, none elsewhere. */
  private mascotSpots(): MascotSpot[] {
    if (!this.state) return [];
    const rt = this.interior;
    let key: string;
    let make: () => MascotSpot[];
    if (this.mode === "overworld") {
      key = `ow:${this.world.seedText}`;
      make = () => overworldMascotSpots(this.world);
    } else if (this.mode === "interior" && rt && !rt.campaign && rt.poi.id === START_TOWN_ID) {
      key = `in:${rt.map.key}`;
      // the Crow's perch and, behind a brittle wall, the Capybara's pocket
      make = () => [townMascotSpot(rt.map, rt.content), capybaraSpot(rt.map)].filter((s): s is MascotSpot => s !== null);
    } else {
      this.mascotCache = null;
      return [];
    }
    if (this.mascotCache?.key !== key) this.mascotCache = { key, spots: make() };
    return this.mascotCache.spots;
  }

  /** The mascot's place on this tile or cell, if something solid stands on it (the empty perch and empty places can be walked over). */
  private mascotSpotAt(x: number, y: number): MascotSpot | undefined {
    const spots = this.mascotSpots();
    if (spots.length === 0) return undefined;
    // the overworld is a globe: a place of the world is on every copy of it
    const here = this.mode === "overworld" ? { x: this.world.wrapX(x), y: this.world.wrapY(y) } : { x, y };
    return spots.find((s) => s.x === here.x && s.y === here.y && isSolidSpotItem(mascotSpotItem(s.item, this.state.party.mascot)));
  }

  /** Draws the mascots at their places, as the old game does: the one in the party is gone, the Crow leaves its perch and the Fairy its mushroom. */
  private syncMascots(): void {
    const spots = this.mascotSpots();
    const sig = `${this.mascotCache?.key ?? ""}|${this.state.party.mascot}|${this.mode === "interior" ? Math.round(this.interiorView.floorLift * 1000) : 0}`;
    if (sig === this.mascotShown) return;
    this.mascotShown = sig;
    const list: PropInstance[] = [];
    const glows: LampSource[] = [];
    for (const s of spots) {
      const shown = mascotSpotItem(s.item, this.state.party.mascot);
      if (!shown) continue;
      const w = this.worldPos(s.x, s.y);
      if (shown === 10) glows.push(lampSource(MASCOT_ORB_LAMP, w.x, w.z, `${MASCOT_ORB_KEY}${s.x},${s.y}`));
      // compass bearing towards the tile it faces (0 north), the same convention as the old map's item rotation
      const bearing = (Math.atan2(s.faceX - s.x, s.y - s.faceY) * 180) / Math.PI;
      // the Capybara is no item of the old game: the user's model on its pocket (the prop renderer rests its lowest point on the floor)
      const inst: PropInstance | null =
        shown === CAPYBARA_ITEM ? { model: CAPYBARA_MODEL, x: w.x, y: 0, z: w.z, rotY: (((bearing + CAPYBARA_YAW) % 360) * Math.PI) / 180, scale: CAPYBARA_SCALE } : itemProp(shown, (bearing + 360) % 360, w.x, w.z, this.staticInfo);
      if (!inst) continue;
      // (1.3.14: in a town the floor lies on its 3D plates, a hand over the flat quad, like the persons the mascots stand on them: the Capybara had sunk into the new floor)
      inst.y += w.y + (this.mode === "overworld" ? groundPropLift() : this.mode === "interior" ? this.interiorView.floorLift : 0);
      list.push(inst);
    }
    this.props.setInstances("mascots", list);
    this.props.flush();
    this.mascotLamps = glows;
    this.enableLampLights();
  }

  // ---------------------------------------------------------------- monster huts

  /** The huts by tile (canonical coordinates), for the many questions "is a hut here?" of the path finding. */
  private hutTiles: { world: World; byTile: Map<number, HutSpot> } | null = null;
  /** What the hut props show now: the party's chunk and which huts are burnt. */
  private hutShown = "";

  private hutTable(): Map<number, HutSpot> {
    if (this.hutTiles?.world !== this.world) this.hutTiles = { world: this.world, byTile: new Map(hutIndex(this.world).huts.map((h) => [h.y * this.world.width + h.x, h])) };
    return this.hutTiles.byTile;
  }

  private hutBurnt(hut: HutSpot): boolean {
    return this.state.opened.has(`hut:${hut.id}@burnt`);
  }

  /** The Monster Hut on this tile, if it still stands: a burnt-out hut is not in the way. */
  private hutAt(x: number, y: number): HutSpot | undefined {
    if (this.mode !== "overworld" || !this.state) return undefined;
    const hut = this.hutTable().get(this.world.wrapY(y) * this.world.width + this.world.wrapX(x));
    return hut && !this.hutBurnt(hut) ? hut : undefined;
  }

  /** Draws the huts near the party (a burnt one as its ruin) and takes them down inside a place. */
  private syncHuts(): void {
    if (!this.state) return;
    const near = this.mode === "overworld" ? hutIndex(this.world).huts.filter((h) => Math.abs(wrapDelta(this.player.tx, h.x, this.world.width)) <= HUT_REACH && Math.abs(wrapDelta(this.player.ty, h.y, this.world.height)) <= HUT_REACH) : [];
    const sig = near.map((h) => `${h.id}${this.hutBurnt(h) ? "b" : ""}@${Math.floor(this.player.tx / CHUNK_SIZE)},${Math.floor(this.player.ty / CHUNK_SIZE)}`).join("|");
    if (sig === this.hutShown) return;
    this.hutShown = sig;
    const list: PropInstance[] = [];
    for (const h of near) {
      // the globe: the copy of the hut that is nearest to the party
      const w = this.worldPos(this.player.tx + wrapDelta(this.player.tx, h.x, this.world.width), this.player.ty + wrapDelta(this.player.ty, h.y, this.world.height));
      // the door to the road, or to open ground (42nd playtest, point 9)
      const inst = itemProp(this.hutBurnt(h) ? BURNT_HUT_ITEM : HUT_ITEM, doorBearing((dx, dy) => this.world.tile(h.x + dx, h.y + dy), h.monster * 7), w.x, w.z, this.staticInfo);
      if (!inst) continue;
      inst.y += w.y + groundPropLift();
      list.push(inst);
    }
    this.props.setInstances("huts", list);
    this.props.flush();
  }

  /** The party bumps into a Monster Hut: the scene inside, and the question whether to burn it down. */
  private async visitHut(hut: HutSpot): Promise<void> {
    this.player.locked = true;
    const burn = await this.ui.confirm("Monster Hut", hutScene(hut.monster), "Burn it down", "Leave it");
    this.player.locked = false;
    if (!burn) return;
    this.burnHut(hut);
  }

  /**
   * The hut burns: it is replaced by its ruin, its monsters stay but no new ones come, and the party gets `HUT_XP_FACTOR` (10) times the monster's XP (`hut_xp`), 13 times
   * the gold of the monster rounded up to the next thousand and seven items of its treasure level (a pile on the ruin, which is walked over).
   */
  private burnHut(hut: HutSpot): void {
    const def = MONSTERS[hut.monster]!;
    const party = this.state.party;
    this.state.opened.add(`hut:${hut.id}@burnt`);
    this.award("eviction");
    const hutXp = scaledXp(def.hut_xp, this.state.scale);
    addXp(party, hutXp);
    const rng = rngFor(this.world.rootSeed, LAYER.LOOT, "hut", hut.id);
    const items = Array.from({ length: HUT_ITEMS }, () => generateItem(rng, def.treasure_level));
    this.dropLoot(hut.x, hut.y, scaledGold(hutGold(hut.monster), this.state.scale), items);
    this.audio.play(9001);
    this.ui.log(`The hut burns down. +${thousands(hutXp)} xp`, "good");
    this.announceLevelUps(party);
    this.hutShown = "";
    this.syncHuts();
    this.refresh();
    this.save("auto");
  }

  /** Remembers when a monster of a hut fell, for the refill of the next week. */
  private noteHutDeath(uid: string): void {
    const found = /^h:([^:]+):(\d+):(\d+)#0$/.exec(uid);
    if (!found) return;
    const key = slotKey(found[1]!, Number(found[2]));
    const slot = (this.state.hutSlots[key] ??= { gen: 0 });
    if (slot.gen === Number(found[3])) slot.died = this.state.party.minutes;
  }

  /**
   * A new week refills the huts: every slot whose monster fell in an earlier week gets a new one, but only while the party is out of sight of it
   * (farther than the view reaches), and never for a hut that is burnt. The monster itself appears when the slot comes near the party.
   */
  private refillHuts(): void {
    if (this.mode !== "overworld") return;
    const now = this.state.party.minutes;
    const week = Math.floor(now / HUT_WEEK);
    const hidden = (chunkRadius(this.viewDistance) + 1) * CHUNK_SIZE;
    const { byId } = hutIndex(this.world);
    for (const [key, slot] of Object.entries(this.state.hutSlots)) {
      if (slot.died === undefined || week <= Math.floor(slot.died / HUT_WEEK)) continue;
      const at = key.lastIndexOf(":");
      const hut = byId.get(key.slice(0, at));
      const place = hut?.slots[Number(key.slice(at + 1))];
      if (!hut || !place || this.hutBurnt(hut)) continue;
      if (slotDistance(this.world, this.player.tx, this.player.ty, place) <= hidden) continue;
      slot.gen++;
      delete slot.died;
    }
  }

  /** Puts the monsters of the huts near the party into the encounter, one for each slot that is not waiting for a refill. */
  private placeHutMonsters(wanted: Set<string>, view: GridView): void {
    const { tx, ty } = this.player;
    const W = this.world.width;
    const H = this.world.height;
    const reach = SPAWN_CHUNKS * CHUNK_SIZE + HUT_RADIUS;
    const xpPercent = hutXpPercent(this.world.size);
    for (const hut of hutIndex(this.world).huts) {
      if (Math.abs(wrapDelta(tx, hut.x, W)) > reach || Math.abs(wrapDelta(ty, hut.y, H)) > reach) continue;
      hut.slots.forEach((slot, i) => {
        const state = this.state.hutSlots[slotKey(hut.id, i)];
        if (state?.died !== undefined) return;
        const base = `h:${hut.id}:${i}:${state?.gen ?? 0}`;
        wanted.add(`${base}#0`);
        if (this.enc.monsters.some((m) => m.uid === `${base}#0`)) return;
        // the globe: at the copy of its place that is nearest to the party
        const sx = tx + wrapDelta(tx, slot.x, W);
        const sy = ty + wrapDelta(ty, slot.y, H);
        for (const m of this.placeGroup(base, [hut.monster], sx, sy, (x, y) => view.walkable(x, y) && !this.onPartyTile(x, y))) {
          m.xpPercent = xpPercent;
          this.enc.monsters.push(m);
          this.addMonsterView(m);
        }
      });
    }
  }

  // ---------------------------------------------------------------- the pirate ship (ue_quest_4, quest document 1.4)

  private pirateShip: PirateShip | null = null;
  /** The way the ship looks (radians, 0 is +z): the way it last sailed. */
  private pirateYaw = 0;
  private pirateInMeeting = false;

  /** The party stands on its raft: in deep water, where the pirates reach it. */
  private onRaft(): boolean {
    return this.mode === "overworld" && this.world.tile(this.player.tx, this.player.ty).ground === GROUND.WATER;
  }

  /**
   * The ship, if it is on the sea: before the party has come near it, it stands at its home (the middle of the largest ocean); a week after a meeting it is back there. Null while it is away
   * (and in a world without an ocean).
   */
  private pirateHere(): PirateState | null {
    const s = this.state;
    const home = pirateHome(this.world);
    if (!s || !home) return null;
    if (s.pirate?.away !== undefined) {
      if (s.party.minutes < s.pirate.away) return null;
      s.pirate = { x: home.x, y: home.y };
    }
    return (s.pirate ??= { x: home.x, y: home.y });
  }

  private pirateAt(x: number, y: number): boolean {
    if (this.mode !== "overworld" || !this.state) return false;
    const ship = this.pirateHere();
    return !!ship && ship.x === this.world.wrapX(x) && ship.y === this.world.wrapY(y);
  }

  /**
   * One step of the party and the ship's answer: out of sight (farther than the view distance) it goes back to its home, in sight it sails `PIRATE_SPEED` fields towards a party on the raft over deep and
   * shallow water (towards its home if the party is on land), and next to a party on the raft it takes the party aboard (`pirateMeeting`).
   */
  private async pirateTurn(tx: number, ty: number): Promise<void> {
    const ship = this.pirateHere();
    const home = pirateHome(this.world);
    if (!ship || !home || this.pirateInMeeting) return;
    const party = { x: this.world.wrapX(tx), y: this.world.wrapY(ty) };
    if (pirateDistance(this.world, ship, party) > VIEW_TILES[this.viewDistance]) {
      if (ship.x !== home.x || ship.y !== home.y) this.state.pirate = { x: home.x, y: home.y };
      return;
    }
    const taken = (x: number, y: number) => this.enc.monsters.some((m) => m.hp > 0 && this.world.wrapX(m.x) === x && this.world.wrapY(m.y) === y);
    if (!this.onRaft()) {
      // 51st playtest, point 15: a party that is on land (or in the shallows) is no prey: the ship sails back towards its home, `PIRATE_SPEED` fields a step
      if (ship.x === home.x && ship.y === home.y) return;
      let to = pirateSail(this.world, ship, home, taken);
      // (`pirateSail` stops next to its goal: the last field is the home itself)
      if (pirateDistance(this.world, to, home) <= 1) to = { x: home.x, y: home.y };
      if (to.x !== ship.x || to.y !== ship.y) {
        this.pirateYaw = Math.atan2(wrapDelta(ship.x, to.x, this.world.width), -wrapDelta(ship.y, to.y, this.world.height));
        this.state.pirate = { x: to.x, y: to.y };
      }
      return;
    }
    if (pirateDistance(this.world, ship, party) > 1) {
      const to = pirateSail(this.world, ship, party, taken);
      if (to.x !== ship.x || to.y !== ship.y) {
        const dx = wrapDelta(ship.x, to.x, this.world.width);
        const dy = wrapDelta(ship.y, to.y, this.world.height);
        // the world's z axis runs against the tiles' y axis
        this.pirateYaw = Math.atan2(dx, -dy);
        this.state.pirate = { x: to.x, y: to.y };
      }
    } else if (this.pirateYaw === 0) {
      this.pirateYaw = Math.atan2(wrapDelta(ship.x, party.x, this.world.width), -wrapDelta(ship.y, party.y, this.world.height));
    }
    const now = this.state.pirate!;
    if (pirateDistance(this.world, now, party) <= 1 && this.onRaft()) await this.pirateMeeting();
  }

  /**
   * The ship next to the party's raft: the pirate queen takes the party aboard (a dialogue with her portrait). A party without a Pearl of Youth and Beauty loses the gold it carries; with one it
   * gives all its pearls and gets 50,000 gold for the party and 100,000 experience for every hero for each. The ship fades out in half a second and comes back a week later.
   */
  private async pirateMeeting(): Promise<void> {
    if (this.pirateInMeeting || this.over) return;
    this.pirateInMeeting = true;
    const party = this.state.party;
    const opened = this.state.opened;
    this.player.locked = true;
    const pearls = carriedItems(party).filter((i) => i.type === PEARL).length;
    const aboard = "You are being pulled up onto the pirate ship, where the pirate queen already awaits you. 'What have we here? Some land rats on the sea? You know the drill, get their gold and throw them back!'";
    const title = "The Pirate Queen";
    if (pearls === 0) {
      const lost = party.gold;
      await this.ui.scene(title, `${aboard}\n\nAfter they have robbed you blank, you find yourself back on your float while the pirate ship disappears at the horizon.`, "pirate_queen");
      party.gold = 0;
      this.audio.play(9001);
      this.ui.log(lost > 0 ? `The pirates take all your gold: ${thousands(lost)}.` : "The pirates find nothing to take.", "bad");
    } else {
      const gold = pearls * PEARL_GOLD;
      const xp = pearls * PEARL_XP;
      await this.ui.scene(
        title,
        `${aboard} While the pirates rummage through your belongings, she suddenly tells them to stop. Her face lightens up and even seems to get friendly, when she spots the Pearl of Youth and Beauty. 'Well, maybe you are useful after all. Bring me more of the pearls and I will reward you. But do not dare to show up empty handed.' She orders her men to bring you your gold and they leave you behind on your float.\n\nThe party receives ${thousands(gold)} gold and ${thousands(xp)} experience.`,
        "pirate_queen",
      );
      takeItems(party, PEARL);
      gainGold(party, gold);
      this.award("pirate");
      addXp(party, xp);
      const handed = Number([...opened].find((k) => k.startsWith("pearls="))?.split("=")[1] ?? 0);
      for (const k of [...opened]) if (k.startsWith("pearls=")) opened.delete(k);
      opened.add(`pearls=${handed + pearls}`);
      this.audio.play(9001);
      this.ui.log(`You give the pirate queen ${pearls} Pearl${pearls === 1 ? "" : "s"} of Youth and Beauty: ${thousands(gold)} gold and ${thousands(xp)} experience for everyone.`, "loot");
      this.announceLevelUps(party);
    }
    opened.add("pirate:met");
    this.refresh();
    // the ship fades out in half a second and is away for a week
    await this.pirateShip?.fadeOut(0.5);
    const home = pirateHome(this.world);
    if (home) this.state.pirate = { x: home.x, y: home.y, away: party.minutes + PIRATE_RETURN_MINUTES };
    this.player.locked = false;
    this.pirateInMeeting = false;
    this.save("auto");
  }

  /** Draws the ship (the copy of it that is nearest to the party) and takes it down inside a place or while it is away. */
  private syncPirate(dt: number): void {
    const ship = this.mode === "overworld" && this.state ? this.pirateHere() : null;
    if (!ship) {
      this.pirateShip?.hide();
      return;
    }
    if (!this.pirateShip) {
      this.pirateShip = new PirateShip(this.props);
      void this.props.ensure(this.staticInfo, [PIRATE_SHIP_MODEL]);
    }
    const sx = this.player.tx + wrapDelta(this.player.tx, ship.x, this.world.width);
    const sy = this.player.ty + wrapDelta(this.player.ty, ship.y, this.world.height);
    this.pirateShip.place(tileCenterX(sx), tileCenterZ(sy), this.pirateYaw);
    this.pirateShip.update(dt);
  }

  // ---------------------------------------------------------------- caravans

  private caravanCache: { key: string; spots: CaravanSpot[] } | null = null;
  /** What the caravan props show now: the world and the area they were taken for. */
  private caravanShown = "";

  /** The rusty caravans near the party's towns in the open country (`world/caravans.ts`); none inside a place. */
  private caravanSpots(): CaravanSpot[] {
    if (!this.state || this.mode !== "overworld") return [];
    const cx = Math.floor(this.player.tx / CHUNK_SIZE);
    const cy = Math.floor(this.player.ty / CHUNK_SIZE);
    const key = `${this.world.seedText}:${cx},${cy}`;
    if (this.caravanCache?.key !== key) {
      const x = cx * CHUNK_SIZE;
      const y = cy * CHUNK_SIZE;
      this.caravanCache = { key, spots: caravansIn(this.world, x - CARAVAN_REACH, y - CARAVAN_REACH, x + CHUNK_SIZE + CARAVAN_REACH, y + CHUNK_SIZE + CARAVAN_REACH, true) };
    }
    return this.caravanCache.spots;
  }

  private caravanAt(x: number, y: number): CaravanSpot | undefined {
    return this.mode === "overworld" ? this.caravanSpots().find((c) => c.x === x && c.y === y) : undefined;
  }

  /** Draws the caravans, turned towards their town, and takes them down again inside a place. */
  private syncCaravans(): void {
    const spots = this.caravanSpots();
    const sig = spots.length === 0 ? "" : `${this.caravanCache?.key ?? ""}`;
    if (sig === this.caravanShown) return;
    this.caravanShown = sig;
    const list: PropInstance[] = [];
    for (const s of spots) {
      const w = this.worldPos(s.x, s.y);
      const bearing = (Math.atan2(s.faceX - s.x, s.y - s.faceY) * 180) / Math.PI;
      const inst = s.cottage ? cottageProp(cottageBearing(this.world, s), w.x, w.z) : itemProp(CARAVAN_ITEM, (bearing + 360) % 360, w.x, w.z, this.staticInfo);
      if (!inst) continue;
      inst.y += w.y + groundPropLift();
      list.push(inst);
    }
    this.props.setInstances("caravans", list);
    this.props.flush();
  }

  /** The party bumps into a caravan: the talent it sells, asked and paid like at the people of the towns (`talent` action). */
  private async visitCaravan(caravan: CaravanSpot): Promise<void> {
    this.passTime(ACTION_MINUTES);
    if (caravan.islandMap) {
      await this.visitMapCottage(caravan);
      return;
    }
    if (caravan.hint || caravan.talent === null) {
      await this.visitHintWagon(caravan);
      return;
    }
    await this.useAction({ uid: caravan.id, kind: "talent", x: caravan.x, y: caravan.y, params: { talent: caravan.talent, ...sellerParams(caravan.talent, caravan.cottage) } });
  }

  /**
   * The cottage of the cartographer of an island (58th playtest, point 8): the map of the island for 500 (small), 2 000 (medium) or 10 000 gold (large). Buying it marks the whole island
   * and two tiles of sea round it as explored on the maps (the big map itself still needs the Cartographer talent). The map is bought once (`islandMapFlag` in `state.opened`).
   */
  private async visitMapCottage(cottage: CaravanSpot): Promise<void> {
    const info = cottage.islandMap;
    const island = info ? this.world.islands[info.island] : undefined;
    if (!info || !island) return;
    const flag = islandMapFlag(info.island);
    if (this.state.opened.has(flag)) {
      this.ui.log('The cartographer nods at you from behind his charts: "You have my map of this island already. Mind the mountains."', "info");
      return;
    }
    this.player.locked = true;
    const yes = await this.ui.confirm(
      "Cartographer",
      `A cartographer lives in this cottage, between rolled charts and ink pots. "I have walked every beach of this ${info.size} island and drawn every coast, mountain, road and place on it. One map, ${thousands(info.price)} gold. Would you like it?"`,
      "Buy",
      "Leave",
    );
    this.player.locked = false;
    if (!yes) return;
    if (this.state.party.gold < info.price) {
      this.ui.log("You cannot afford that.", "bad");
      return;
    }
    this.state.party.gold -= info.price;
    this.state.opened.add(flag);
    for (const t of islandMapTiles(this.world, island)) this.state.explored.markOverworld(t.x, t.y);
    this.minimapDirty = true;
    this.audio.play(9000);
    this.audio.play(9024);
    this.ui.log("You buy the map of this island. Every coast, mountain, road and place of it is on your maps now.", "good");
    this.refresh();
    this.save("auto");
  }

  /**
   * The party walks into the wagon near a locked place (49th playtest, point 1): an old person asks it in and tells where the key or key card of the place lies, without naming the
   * thing itself. The tale is told again on every visit; the first one is remembered (`hintHeardFlag`), which opens the place's line in the quest log and greys the map's question mark.
   */
  private async visitHintWagon(wagon: CaravanSpot): Promise<void> {
    const hint = wagon.hint;
    if (!hint) return;
    const text = wagonTale(this.world, wagon);
    if (!text) return;
    this.state.opened.add(hintHeardFlag(hint.place));
    this.audio.play(9001);
    this.player.locked = true;
    await this.ui.message(text, wagon.cottage ? "Cottage" : "Caravan");
    this.player.locked = false;
    this.refresh();
    this.save("auto");
  }

  /** The party walks up to a mascot's place: the old question, and on yes the mascot joins (and the previous one goes back to its place). */
  private async meetMascot(spot: MascotSpot): Promise<void> {
    const party = this.state.party;
    if (party.mascot === spot.mascot) {
      // the mascot is with the party: what is left of its place (the blue mushroom) still says what it is
      this.ui.log(propLine(mascotSpotItem(spot.item, party.mascot), spot.mascot), "info");
      return;
    }
    // action 13 of the old game: with `new_mascot` set (every wild mascot here) the meeting alone adds it to the mascots found,
    // the question comes after that, so a "No" keeps the find
    if (!party.mascots.includes(spot.mascot)) party.mascots.push(spot.mascot);
    this.player.locked = true;
    const yes = await this.ui.confirm(spot.mascot, MASCOT_ASK[spot.mascot] ?? "Choose this mascot?", "Yes", "No");
    this.player.locked = false;
    if (!yes) return;
    this.audio.play(9001);
    setMascot(party, spot.mascot);
    this.ui.log(`The ${spot.mascot.toLowerCase()} joins the party.`, "good");
    this.refresh();
    this.save("auto");
  }

  /** The question "Enter the town of …?" is on the screen (or being prepared): a second one never opens over it. */
  private enterPromptOpen = false;
  /** The place the party was last asked about on arriving beside it, until it has moved away from it (`onArrived`). */
  private askedPoi: string | null = null;

  /** Whether the tile (x, y) touches a tile of the place `poiId`, diagonals included. */
  private nextToPoi(x: number, y: number, poiId: string): boolean {
    const cx = this.world.wrapX(x);
    const cy = this.world.wrapY(y);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (this.world.tile(cx + dx, cy + dy).poiId === poiId) return true;
    return false;
  }

  /**
   * Asks whether the party enters a place. 53rd playtest, point 23: a step onto the tile in front of a place that was already queued (a held key) bumped into the place
   * (`onBlocked`) while `onArrived` was still waiting for the pirate ship, so the question came up twice; the second one, answered after the party was inside, loaded the place again.
   * One question at a time, and an answer that comes after the scene changed does nothing.
   */
  private async promptEnterPoi(poiId: string): Promise<void> {
    if (this.enterPromptOpen) return;
    this.enterPromptOpen = true;
    try {
      await this.askToEnter(poiId);
    } finally {
      this.enterPromptOpen = false;
    }
  }

  private async askToEnter(poiId: string): Promise<void> {
    const poi = this.world.poiById(poiId);
    if (!poi) return;
    const epoch = this.fxEpoch;
    if (this.enc.battleMode) {
      this.audio.play(9014, 0.5);
      this.ui.log(IN_MELEE_STEP, "bad");
      return;
    }
    this.player.locked = true;
    const kind = poi.kind === "town" ? "town" : poi.kind === "castle" ? "castle" : poi.kind === "cave" ? "cave" : "dungeon";
    // when one king holds the eleventh orb, the other two castles are rubble
    if (poi.kind === "castle") {
      const winner = [...this.state.opened].find((k) => k.startsWith("king:winner="))?.split("=")[1];
      if (winner && this.world.castleAlignment(poi.id) !== winner) {
        this.audio.play(9014, 0.5);
        await this.ui.message("Of this castle only a heap of rubble is left. Its walls were crushed when the king of another realm took the power of the orbs.", poi.name);
        this.player.locked = false;
        return;
      }
    }
    // a key dungeon asks for its key, a pyramid for its key card (each opens exactly one place, `checkKeyChain`). 51st playtest, point 10: using it takes it out of the inventory,
    // and the place stays open for good (`unlocked:<place>`)
    const plan = planDungeon(this.world, poi);
    const need = plan?.requires ?? null;
    // (a place the party has been in before the flag existed counts as opened as well)
    const unlocked = this.state.opened.has(unlockedFlag(poi.id)) || this.state.visited.has(poi.id);
    if (need && !unlocked && hasItem(this.state.party, need)) {
      const name = QUEST_ITEMS.find((q) => q.type === need)?.name ?? need;
      const card = need.endsWith("_keycard");
      const use = await this.ui.confirm(poi.name, card ? `Put the ${name} into the slot in the wall of the pyramid? The card stays in the slot, and the way in is open for good.` : `Unlock the heavy lock with the ${name}? The key is used up, and the way in is open for good.`, card ? "Use the card" : "Use the key", "Not now");
      if (!use) {
        this.player.locked = false;
        return;
      }
      removeItems(this.state.party, need, 1);
      this.state.opened.add(unlockedFlag(poi.id));
      // a key opens the lock with the sound of a chest (open_chest, 9008), the card in the pyramid's slot has its own (pyramid_unlock, 9064)
      this.audio.play(card ? 9064 : 9008);
      this.ui.log(card ? `The ${name} disappears into the wall: the pyramid opens.` : `The ${name} turns in the lock and crumbles: the way is open.`, "good");
      this.refresh();
    } else if (need && !unlocked) {
      const name = QUEST_ITEMS.find((q) => q.type === need)?.name ?? need;
      const text = need.endsWith("_keycard") ? `A slot in the wall of the pyramid waits for a ${name}.` : `The way in is barred by a heavy lock. It needs the ${name}.`;
      this.audio.play(9014, 0.5);
      // the quest log lists the key to find from now on
      this.state.opened.add(lockSeenFlag(poi.id));
      await this.ui.message(text, poi.name);
      this.player.locked = false;
      this.refresh();
      return;
    }
    // (the quest and layout of the place are no longer written here: "Riddle (dungeon_3)" gave the quest away; Debug > Identify names them)
    const first = this.state.visited.has(poi.id) ? "" : `\nLevel ${poi.tier} ${kind === "town" ? "settlement" : "danger"}.`;
    const yes = await this.ui.confirm(poi.name, `Enter the ${kind} of ${poi.name}?${first}`, "Enter", "Stay outside");
    this.player.locked = false;
    if (yes && epoch === this.fxEpoch && this.mode === "overworld" && !this.over && !this.busy) await this.openInterior(poi);
  }

  // ---------------------------------------------------------------- actions

  /** A new encounter for a new scene, with the experience factor of the world (bug_fix_59: `GameState.scale`). */
  private freshEncounter(): Encounter {
    const enc = createEncounter();
    enc.xpScale = this.state?.scale.xp ?? 1;
    return enc;
  }

  private actionContext(): ActionContext {
    const rt = this.interior;
    return {
      party: this.state.party,
      rootSeed: this.world.rootSeed,
      attempt: this.state.steps,
      scale: this.state.scale,
      monsterThemes: rt?.map.theme.monsterThemes ?? { beast: 1 },
      tier: rt?.content.tier ?? 1,
    };
  }

  /** How often each lock (door, chest) has been tried since the game started: the roll of the next try differs (`lockRng`). Not saved: a loaded game rolls from the start. */
  private readonly lockTries = new Map<string, number>();

  /** Step number at which a generated spear or guillotine trap went off last, by action uid (the campaign keeps its own in its progress). */
  private readonly trapFired = new Map<string, number>();

  /** Is this trap still reloading? Asking changes nothing. */
  private trapReloading(uid: string): boolean {
    const last = this.trapFired.get(uid);
    return last !== undefined && this.state.steps - last < TRAP_RELOAD_STEPS;
  }

  /** Is the wall cell before, beside or behind the party? */
  private wallSide(x: number, y: number): WallSide {
    const ahead = FACING_DELTA[this.player.facing];
    const dx = x - this.player.tx;
    const dy = y - this.player.ty;
    if (dx === ahead.dx && dy === ahead.dy) return "front";
    return dx === -ahead.dx && dy === -ahead.dy ? "behind" : "side";
  }

  /**
   * The party walks into a staircase or a Fort door of a tower (48th playtest, point y): it is not drawn into the cell (it stood inside the staircase's model). Movement is held, four
   * footsteps sound, and the party is set down at the other end, where it is free again. In a fight nothing is climbed.
   */
  private async climbStairs(a: ActionInstance): Promise<void> {
    if (this.busy || this.over || this.player.locked) return;
    if (this.enc.battleMode) {
      this.audio.play(9014, 0.5);
      this.ui.log(IN_MELEE_STEP, "bad");
      return;
    }
    const epoch = this.fxEpoch;
    this.player.locked = true;
    try {
      for (let i = 0; i < STAIR_STEPS; i++) {
        this.audio.play(9010, 0.6);
        this.state.steps++;
        this.passTime(stepMinutes(this.outdoors(), this.state.party.talents));
        await new Promise<void>((resolve) => setTimeout(resolve, STAIR_STEP_SECONDS * 1000));
        if (epoch !== this.fxEpoch) return;
      }
      await this.useAction(a);
    } finally {
      this.player.locked = false;
    }
    if (epoch !== this.fxEpoch || this.over) return;
    // set down at the other end: what the party sees and what the monsters do is about where it stands now
    const { tx, ty } = this.player;
    this.syncSurroundings();
    this.minimapDirty = true;
    updateBattleMode(this.enc, tx, ty, this.gridView());
    this.refresh();
    if (!this.enc.battleMode) await this.noticeBrittleWall(tx, ty);
  }

  /**
   * A party with the Perceptive talent that comes to stand beside a brittle wall (a step, a jump, a teleport) notices it and is asked whether to break it, as the old
   * game asked when its cell was entered (38th playtest, point 8). Bumping into the wall asks as well (`onBlocked`).
   */
  private async noticeBrittleWall(x: number, y: number): Promise<void> {
    const rt = this.interior;
    if (!rt || rt.campaign || this.over || this.busy || !this.state.party.talents.includes("talent_perceptive")) return;
    for (const d of Object.values(FACING_DELTA)) {
      const a = rt.actionAt.get(this.cellIndex(x + d.dx, y + d.dy));
      if (a?.kind !== "breakable_wall" || this.state.broken.has(a.uid)) continue;
      await this.useAction(a);
      return;
    }
  }

  private async useAction(a: ActionInstance): Promise<void> {
    if (isSpent(a, this.state.opened)) return;
    this.sayShowcaseLabel(a.x, a.y);
    // an object the party can walk over says what it is the first time only (every step over a bone pile would be a line in the log)
    if (a.kind === "decor" && actionTrigger(a) === "enter") {
      const seen = `${a.uid}@seen`;
      if (this.state.opened.has(seen)) return;
      this.state.opened.add(seen);
    }
    // an object whose use is not written on it shows on the map once the party has been to it, whether or not anything came of it (a fountain
    // at full health heals nobody): `knownContent` reads the part of the key before the `@`
    if (hasHiddenUse(a)) this.state.opened.add(`${a.uid}@visited`);
    // spears and the blade have to reload first; stepping onto the cell meanwhile does nothing (the old game: 8 seconds)
    if (isReloadingTrap(a)) {
      if (this.trapReloading(a.uid)) return;
      this.trapFired.set(a.uid, this.state.steps);
    }
    // a trap that has gone off stays on the map and the minimap (without the Crow too); a pit that a levitating party hovers over has not gone off (bug_fix_83), it stays hidden
    if (isTrapAction(a) && !(isLastingTrap(a) && hasEffect(this.state.party, "levitate"))) this.state.opened.add(`${a.uid}@fired`);
    this.busy = true;
    // a fountain works once a day: the day it was used is part of the key, so nothing else has to be saved or reset
    const usedKey = `${a.uid}@${Math.floor(this.state.party.minutes / MINUTES_PER_DAY)}`;
    // a lock that held is tried again by pushing on, without a step back first (58th playtest, point 3): every try at the same lock rolls on its own stream
    const lockable = a.kind === "door" || a.kind === "treasure";
    const retries = lockable ? this.lockTries.get(a.uid) ?? 0 : 0;
    if (lockable) this.lockTries.set(a.uid, retries + 1);
    const ctx = { ...this.actionContext(), content: this.interior?.content, opened: this.state.opened, attempt: this.state.steps * 7 + this.state.opened.size, retries, usedToday: this.state.opened.has(usedKey), ...(a.kind === "breakable_wall" ? { wallSide: this.wallSide(a.x, a.y) } : {}) };
    // a chest that kept what did not fit is open already: it hands out what is left (bug_fix_83)
    let outcome = a.kind === "treasure" && this.state.chestLeft[a.uid] ? this.resumeChest(a) : resolveAction(a, ctx);
    // a statue asks its question; the answer is the player's, and the statue decides on it
    const ask = outcome.effects.find((e) => e.type === "ask");
    if (ask?.type === "ask") {
      this.player.locked = true;
      const answer = await this.ui.prompt(ask.question, "The statue asks");
      this.player.locked = false;
      outcome = resolveAction(a, { ...ctx, answer });
    }
    // a chalice asks who is to drink from it
    const pick = outcome.effects.find((e) => e.type === "pick");
    if (pick?.type === "pick") {
      this.player.locked = true;
      // what the object says before it asks (the colour of the liquid, the plaque of a machine)
      for (const e of outcome.effects) if (e.type === "text") this.ui.log(e.text, "info");
      const hero = await pickHeroPortrait(this.ui, this.state.party, pick.question, canAct);
      this.player.locked = false;
      outcome = resolveAction(a, { ...ctx, hero });
    }
    // a brittle wall (only a party with the Perceptive talent gets this far) asks whether to break it
    const confirm = outcome.effects.find((e) => e.type === "confirm");
    if (confirm?.type === "confirm") {
      this.player.locked = true;
      const yes = await this.ui.confirm(confirm.title, confirm.question, confirm.yes, confirm.no, a.params.terminal === "status" || a.params.terminal === "console" ? "computer" : "");
      this.player.locked = false;
      outcome = resolveAction(a, { ...ctx, answer: yes ? "yes" : null });
    }
    if (a.kind === "treasure" && typeof a.params.quest !== "string") outcome = this.keepInChest(a, outcome);
    // a pit that goes off for the first time opens (its uid in `opened` means "open"); it hurts again every time after that
    const opening = isLastingTrap(a) && outcome.consumed && !this.state.opened.has(a.uid);
    if (opening || (outcome.consumed && ACTION_DEFS[a.kind].persistence === "once")) this.state.opened.add(a.uid);
    if (outcome.usedToday) this.state.opened.add(usedKey);
    // "Riddle me this!": a mini quest's statue answered right (the statues that open the end room or a castle's chests are quests of their own, not riddles of the miniquests)
    if (a.kind === "riddle" && outcome.consumed && a.params.opens === undefined && !this.interior?.campaign) countFor(this.state.party, "riddles");
    // levers and heads keep their position in the same set: a head of the ring that comes or goes opens or shuts its cell
    if (outcome.state) {
      for (const k of outcome.state.remove) this.state.opened.delete(k);
      for (const k of outcome.state.add) this.state.opened.add(k);
      this.syncQuestBlocks();
      // a head of quest 2 turns as long as the grinding of the stone lasts (42nd playtest, point 5)
      if (a.kind === "head" && a.params.mode === "rotate") this.interiorView.startHeadTurn(a.uid, this.audio.durationOf(9050, 1.6));
      this.interiorView.refreshObjects();
      // (a gong rings with its own sound: the `sound` effect)
      // (a lever that turns a stone head, and the head that is turned by hand, grind like stone, 36th playtest, points 12 and 22)
      // (every lever of quest 1 grinds, also the four that move no statue: their target is empty, 38th playtest, point 3)
      const turnsStone = a.kind === "head" || (a.kind === "lever" && !!this.interior?.content.actions.some((h) => h.kind === "head"));
      // (an airlock's lever hisses like the sliding doors of the spaceship, 9056, 6. 11. 2026; the second lever opens the lock, whose own effect plays that sound, so it is not played twice)
      const airlockLever = a.kind === "lever" && typeof a.params.airlock === "string";
      const lockOpens = outcome.effects.some((e) => e.type === "door" && e.state === "opened");
      if (a.kind !== "gong" && a.params.terminal === undefined && !(airlockLever && lockOpens)) this.audio.play(turnsStone ? 9050 : airlockLever ? 9056 : a.kind === "lever" ? 9034 : 9014, turnsStone ? 0.9 : 0.6);
      // what was done in the spaceship: its light, its glow and its hum follow
      if (a.params.terminal !== undefined) {
        this.syncShip();
        // the sound goes with the light that comes on now, not after the message has been closed (6. 11. 2026: the light came first and the sound after it)
        for (const e of outcome.effects) if (e.type === "sound") this.audio.play(e.id);
        outcome = { ...outcome, effects: outcome.effects.filter((e) => e.type !== "sound") };
      }
    }
    if (opening) {
      this.audio.play(9007);
      this.interiorView.openPit(a.uid);
    }
    // a chest that gave its contents (or kept some, that did not fit) swings its lid open (1.3.15, Fantastic Islands' chests); a lock that held or a chest the party left alone does not
    if (a.kind === "treasure" && (outcome.consumed || this.state.chestLeft[a.uid] !== undefined)) this.interiorView.openChest(a.uid);
    // the key or key card in its chest is gone from the map once it is taken; the runes of the gongs appear with the last gong
    if ((a.kind === "treasure" && outcome.consumed && typeof a.params.quest === "string") || (a.kind === "gong" && outcome.state)) this.interiorView.refreshObjects();
    // (and the glow of the key or the heap goes out with it; the runes light up with the last gong)
    if (this.interior && !this.interior.campaign && (objectTaken(a, this.state.opened) || a.kind === "gong" || a.kind === "head")) this.lamps = crystalLamps(this.interior.content, this.state.opened, ceilingHeightOf(this.interior.map));
    // an emptied heap of treasure leaves its cell, which the party may then walk over
    if (this.interior && !this.interior.campaign && heapGone(a, this.state.opened)) {
      this.interior.blocked.delete(a.y * this.interior.map.width + a.x);
      this.interiorView.refreshObjects();
    }
    await this.applyEffects(a, outcome.effects);
    this.busy = false;
    this.countShipSections();
    this.refresh();
  }

  /**
   * "Perfect adventurers" counts a section of the spaceship as a completed dungeon (`shipSectionDone`, the same test the map ticks the pyramids off with). The five sections share one map, so
   * they are looked at after every action in the ship (not per step); `Ach.sections` keeps the ones that were counted, so each counts once.
   */
  private countShipSections(): void {
    const rt = this.interior;
    if (!rt || rt.campaign || rt.map.dungeon?.quest !== "spaceship") return;
    const crates = rt.content.actions.filter((x) => x.kind === "treasure" && x.params.quest === POWER_CRYSTAL).map((x) => x.uid);
    const ach = achOf(this.state.party);
    for (let section = 0; section < SECTION_NAMES.length; section++) {
      const key = String(section);
      if (!ach.sections.includes(key) && shipSectionDone(section, this.state.opened, crates)) {
        ach.sections.push(key);
        countFor(this.state.party, "dungeons");
      }
    }
  }

  /**
   * bug_fix_83: what a chest holds and the backpacks have no room for stays in the chest. It is open and unlocked then (its trap has gone off, its alarm rung, its gold paid), so the leftovers
   * are saved in `state.chestLeft` and the chest does not count as used up: the next use hands them out, until nothing is left.
   */
  private keepInChest(a: ActionInstance, outcome: ActionOutcome): ActionOutcome {
    const left = outcome.effects.flatMap((e) => (e.type === "item" && !e.stored ? [e.item] : []));
    if (left.length === 0) return outcome;
    this.state.chestLeft[a.uid] = left;
    return { ...outcome, consumed: false, effects: outcome.effects.map((e) => (e.type === "item" && !e.stored ? { ...e, kept: true } : e)) };
  }

  /** The next use of a chest that kept something: whatever fits into a backpack now is taken (as the outcome of an action), the rest stays. */
  private resumeChest(a: ActionInstance): ActionOutcome {
    const items = this.state.chestLeft[a.uid] ?? [];
    const effects: Effect[] = items.map((item) => ({ type: "item", item, stored: giveItem(this.state.party, item) }));
    const rest = items.filter((_, i) => !(effects[i] as { stored: boolean }).stored);
    if (rest.length === 0) delete this.state.chestLeft[a.uid];
    else this.state.chestLeft[a.uid] = rest;
    return { effects: effects.map((e) => (e.type === "item" && !e.stored ? { ...e, kept: true } : e)), consumed: rest.length === 0 };
  }

  private async applyEffects(a: ActionInstance, effects: Effect[]): Promise<void> {
    const ui = this.ui;
    const rt = this.interior;
    this.playLootSounds(a, effects);
    this.noteClue(a, effects);
    for (const e of effects) {
      switch (e.type) {
        case "text":
          // a computer of the spaceship (item 68) shows its text on the ComputerScreen, everything else on the scroll
          if (a.kind === "lore") await (Number(a.params.item) === COMPUTER_ITEM || Number(a.params.item) === CONSOLE_ITEM || Number(a.params.item) === TEMPORAL_ITEM ? ui.computerMessage(e.text, this.placeTitle()) : ui.message(e.text, this.placeTitle()));
          else ui.log(e.text, e.tone ?? (a.kind === "trap" ? "bad" : "info"));
          break;
        case "gold":
          if (e.amount > 0) ui.log(`You find ${thousands(e.amount)} gold.`, "loot");
          break;
        case "item":
          ui.log(e.stored ? `You find ${e.item.type === "spell" ? "the spell scroll " : ""}${e.item.name.trim()}.` : `You find ${e.item.name.trim()}, but every backpack is full. It stays ${e.kept ? "in the chest" : "behind"}.`, e.stored ? "loot" : "bad");
          if (!e.stored && !e.kept) {
            this.audio.play(9005);
            this.dropLoot(this.player.tx, this.player.ty, 0, [e.item]);
          }
          break;
        case "damage":
          // a trap of the elements shows that element's picture over the portrait, like a monster's spell
          ui.hitCard(e.character, e.damageType);
          ui.hurtFlash();
          // stepping onto the cell has started the blade or the spears already (`onStepStarted`); the pit made its noise when it opened
          if (trapKindOf(a) && !this.interiorView.trapJustSprung(a.uid)) this.fireTrap(a);
          // (the trap of a chest that was not locked throws its element, like the generic trap)
          if (!isLastingTrap(a)) this.audio.play(a.params.trap === "generic" || a.kind === "treasure" ? (ATTACK_SOUND[e.damageType] ?? 9029) : (TRAP_SOUND[String(a.params.trap)] ?? 9016));
          this.audio.play(this.painSound(e.character), 0.8);
          if (e.conditions.length) ui.log(`${this.state.party.characters[e.character]!.name} is ${e.conditions.join(" and ").toLowerCase()}!`, "bad");
          break;
        case "attribute":
        case "resistance":
        case "heal":
          this.audio.play(9032);
          break;
        case "transfer":
          if (e.mode === "poi_exit") {
            this.player.locked = true;
            // (51st playtest, point 9: in the spaceship the question names the section, "Leave Bridge sector?", not the pyramid)
            const leaving = rt?.map.spaceship ? `${this.placeTitle()} sector` : rt?.poi.name ?? "this place";
            const leave = await ui.confirm("Leave", `Leave ${leaving}?`, "Leave", "Stay");
            this.player.locked = false;
            if (leave) await this.exitInterior();
          }
          break;
        case "service":
          await this.openServiceScreen(e.service, e.tier);
          break;
        case "door":
          if (e.state === "opened" || e.state === "unlocked") {
            // an airlock is opened by its second lever: the door that opens is not the object that was used
            const doorUid = e.uid ?? a.uid;
            if (e.uid) this.state.opened.add(e.uid);
            // the sound follows what is drawn: a wooden door that was picked open must not clank like a gate
            const look = rt ? doorLook(rt.map, a.x, a.y) : "door";
            // a wooden door swings as long as its squeak can be heard (the file runs on in silence)
            if (look === "door") this.interiorView.swingSeconds = this.audio.audibleDurationOf(doorSound("door"), 1.571);
            this.interiorView.setDoor(doorUid, true);
            this.audio.play(doorSound(look));
            if (e.state === "unlocked") ui.log("The lock clicks open.", "good");
            // the monsters behind a sliding door of the spaceship are awake as soon as it is open
            this.state.opened.add(doorUid);
            this.wakeMonstersBehindDoor();
          } else this.audio.play(9014);
          break;
        case "wall":
          if (rt) {
            rt.map.cells[a.y * rt.map.width + a.x] = CELL.FLOOR;
            this.state.broken.add(a.uid);
            // the broken slab stands on the side the party broke the wall from (1.3.4): kept as a marker `<uid>@<x>,<y>` next to the uid, so a saved game draws it there too
            const from = Math.abs(this.player.tx - a.x) + Math.abs(this.player.ty - a.y) === 1 ? { x: this.player.tx, y: this.player.ty } : undefined;
            if (from) this.state.broken.add(`${a.uid}@${from.x},${from.y}`);
            this.interiorView.wallBroken(a.uid, from);
            // a cave's rock has no broken model: the stone goes down into the floor as long as the sound lasts, like the seal of an end room
            // (a broken wall falls apart with the noise of the pit's stones, 9007, 6. 11. 2026; the end room's seal keeps the grinding of 9050)
            if (rt.map.kind === "cave") {
              const seconds = this.audio.durationOf(9007, 1.6);
              this.interiorView.sinkWall(a.x, a.y, seconds);
              this.holdStone(a.y * rt.map.width + a.x, seconds);
            }
            this.audio.play(9007);
          }
          break;
        case "confirm":
          break;
        case "talent":
          this.audio.play(9000);
          this.audio.play(9024);
          break;
        case "work":
          this.audio.play(9000);
          ui.log(`You work for ${e.days} days and earn ${thousands(e.gold)} gold.`, "loot");
          this.passTime(e.days * MINUTES_PER_DAY);
          break;
        case "portal":
          await this.usePortal();
          break;
        case "ambush":
          this.spawnAmbush(e.monsterIds);
          break;
        case "ask":
          break;
        case "jump":
          this.jumpTo(e.x, e.y, e.silent, e.facing);
          break;
        case "endroom":
          this.openEndRoom(e.jump === true);
          break;
        case "guards":
          this.spawnGuards(e.kind);
          break;
        case "king":
          await this.meetKing(e.alignment);
          break;
        case "skulls":
          await this.meetSkullMiser();
          break;
        case "quartermaster":
          await this.meetQuartermaster();
          break;
        case "keeper":
          await this.meetKeeper(e.alignment);
          break;
        case "terminal": {
          // the console of the bridge writes its question; a no leaves the party free to walk away, a yes starts the ending
          this.player.locked = true;
          const start = await ui.terminal(TERMINAL_TITLE, TERMINAL_TEXT, TERMINAL_CURSOR, e.animate);
          this.player.locked = false;
          if (start) await this.playEnding();
          break;
        }
        case "condition":
          ui.log(`${this.state.party.characters[e.character]!.name} is ${e.condition.toLowerCase()}!`, "bad");
          break;
        case "pick":
          break;
        case "sound":
          this.audio.play(e.id);
          break;
        case "defeat":
          await this.gameOver();
          break;
      }
    }
    this.minimapDirty = true;
  }

  /**
   * The alarm of a castle: the guards of its kind come. Light guards fill the corridors of the keep, heavy ones stand on the way from the king to the gate of the keep.
   * There is one kind of each in a castle (`guardsOf`), their number follows the size of the world and their experience the other way round.
   */
  private spawnGuards(kind: "light" | "heavy"): void {
    const rt = this.interior;
    const castle = rt?.map.castle;
    if (!rt || !castle) return;
    const rng = rngFor(this.world.rootSeed, LAYER.SPAWN, rt.map.key, "guards", kind, this.state.steps);
    const id = guardsOf(castle.alignment, rt.map.tier, rngFor(this.world.rootSeed, LAYER.SPAWN, rt.map.key, "guards"), this.world.ruleset)[kind];
    const count = Math.max(2, Math.round((kind === "light" ? rng.range(10, 20) : rng.range(6, 10)) * castle.scale));
    const w = rt.map.width;
    // the cells they come to: the keep, or the way from the king to the cell inside its gate
    let cells: number[];
    if (kind === "light") cells = castle.keep;
    else {
      const prev = new Map<number, number>([[castle.king.y * w + castle.king.x, -1]]);
      const queue = [castle.king.y * w + castle.king.x];
      const goal = castle.door.y * w + castle.door.x;
      for (let head = 0; head < queue.length && !prev.has(goal); head++) {
        const i = queue[head]!;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const n = (Math.floor(i / w) + dy) * w + (i % w) + dx;
          if (rt.map.cells[n] !== CELL.FLOOR || prev.has(n)) continue;
          prev.set(n, i);
          queue.push(n);
        }
      }
      cells = [];
      for (let at = goal; at >= 0 && prev.has(at); at = prev.get(at)!) cells.push(at);
    }
    const view = this.gridView();
    const free = rng.shuffle(cells.filter((i) => view.walkable(i % w, Math.floor(i / w)) && Math.abs((i % w) - this.player.tx) + Math.abs(Math.floor(i / w) - this.player.ty) > 2 && !this.monsterAt(i % w, Math.floor(i / w))));
    const xpPercent = Math.round(100 / castle.scale);
    let n = 0;
    for (const i of free) {
      if (n >= count) break;
      const x = i % w;
      const y = Math.floor(i / w);
      const uid = `guard:${rt.map.key}:${kind}:${this.state.steps}:${n}`;
      if (this.state.killed.has(uid)) continue;
      const m: MonsterInstance = { ...createMonster(uid, id, x, y), xpPercent };
      this.enc.monsters.push(m);
      this.addMonsterView(m, APPEAR_SECONDS);
      n++;
    }
    this.audio.play(9044);
    updateBattleMode(this.enc, this.player.tx, this.player.ty, view);
  }

  /**
   * The party before a king (quest document 1.2, ue_quest_3): all the orbs of ultimate power in the backpacks go to him, for each one the party gets a
   * million gold and every hero a million experience. The first king to hold eleven wins: the other two castles are destroyed and the king gives the black
   * key card. Further orbs can still be brought to the winner. What each king holds is `king:<kind>=<n>` in the saved set, the winner `king:winner=<kind>`.
   */
  private async meetKing(alignment: Alignment): Promise<void> {
    const party = this.state.party;
    const opened = this.state.opened;
    const held = Number([...opened].find((k) => k.startsWith(`king:${alignment}=`))?.split("=")[1] ?? 0);
    const orbs = carriedItems(party).filter((i) => i.type === ORB).length;
    if (orbs === 0) {
      this.player.locked = true;
      await this.ui.message(`${KING_GREETING[alignment]}${held > 0 ? ` He holds ${held} of the ${ORBS_FOR_KING} orbs he wants.` : ""}`, this.interior?.poi.name ?? "");
      this.player.locked = false;
      return;
    }
    this.player.locked = true;
    const yes = await this.ui.confirm("The king", `Give all ${orbs} Orb${orbs === 1 ? "" : "s"} of ultimate power to the king? The party gets ${thousands(orbs * 1_000_000)} gold and every hero ${thousands(orbs * 1_000_000)} experience. All the orbs you carry go to this king.`, "Give them", "Keep them");
    this.player.locked = false;
    if (!yes) return;
    takeItems(party, ORB);
    gainGold(party, orbs * 1_000_000);
    addXp(party, orbs * 1_000_000);
    const total = held + orbs;
    for (const k of [...opened]) if (k.startsWith(`king:${alignment}=`)) opened.delete(k);
    opened.add(`king:${alignment}=${total}`);
    this.audio.play(9000);
    this.ui.log(`You give the king ${orbs} Orb${orbs === 1 ? "" : "s"} of ultimate power: ${thousands(orbs * 1_000_000)} gold and ${thousands(orbs * 1_000_000)} experience for everyone.`, "loot");
    const winner = [...opened].find((k) => k.startsWith("king:winner="));
    if (!winner && total >= ORBS_FOR_KING) {
      opened.add(`king:winner=${alignment}`);
      const card = questItem(BLACK_CARD);
      if (card && !giveItem(party, card) && this.interior) {
        this.audio.play(9005);
        this.dropLoot(this.player.tx, this.player.ty, 0, [card]);
      }
      this.player.locked = true;
      await this.ui.message(`The king holds ${total} orbs. Power surges through his hall, and far away the walls of the other two castles crumble to dust. He hands you the black key card: "Take it. The console on the bridge of the mothership obeys no other."`, this.interior?.poi.name ?? "");
      this.player.locked = false;
    } else if (!winner) {
      this.ui.log(`The king holds ${total} of the ${ORBS_FOR_KING} orbs he wants.`, "info");
    }
    this.minimapDirty = true;
  }

  /**
   * What the end of a game drops: "Up, up and away", and the two that ask for a whole game. "For the king!": no king's chest (`<map>#kingchest:<n>` in the saved set once it is open) was robbed; read from
   * the save itself, so a reload cannot undo it. "Cuteness over Function": no cave or dungeon of level 3 and more was entered without the Capybara, which is with the party now.
   */
  private awardEnding(): void {
    const party = this.state.party;
    this.award("finish");
    if (![...this.state.opened].some((k) => k.includes("#kingchest:"))) this.award("king");
    if (!achOf(party).mascotBroken && party.mascot === CUTE_MASCOT) this.award("capybara");
  }

  /**
   * The end of the game: the party uses the console of the bridge with life support and the engines running and the black key card. The outro of the old game plays (`public/assets/ui/outro.mp4`,
   * the old 88 MB movie re-encoded to 13 MB with x264 crf 25, PSNR 44.8 dB; committed, a missing file only skips it), then a last message.
   */
  private async playEnding(): Promise<void> {
    this.player.locked = true;
    this.state.opened.add("game:won");
    this.awardEnding();
    // the movie has its own sound: the music and the hum of the engines stop when it starts (6. 11. 2026)
    this.audio.stopMusic();
    this.audio.setAmbient(new Map());
    // no mouse pointer during the movie and the closing words (45th playtest, point 2); it returns with the OK button (`endingScroll`)
    document.documentElement.classList.add("ending-on");
    await new Promise<void>((resolve) => {
      const video = document.createElement("video");
      video.src = assetPath("ui/outro.mp4");
      video.autoplay = true;
      video.controls = false;
      video.style.cssText = "position:fixed;inset:0;width:100%;height:100%;background:#000;z-index:9999;object-fit:contain;cursor:pointer";
      const done = (): void => {
        video.remove();
        resolve();
      };
      video.onended = done;
      video.onerror = done;
      video.onclick = done;
      document.body.appendChild(video);
      void video.play().catch(done);
    });
    await this.endingScroll();
    document.documentElement.classList.remove("ending-on");
    // the dialogs of what the ending dropped come before the title screen takes the scene away
    await this.pumpAchievements(true);
    // the game is won: back to the title screen (the saved game stays as it is, with the flag `game:won`)
    this.player.locked = false;
    this.save("auto");
    void this.start(this.state.seed);
  }

  /**
   * After the movie: a black screen and the closing words rise from the bottom like credits (6. 11. 2026). They stop when the text stands exactly in the middle of the
   * screen, and an OK button appears below it (45th playtest, point 3). A click, Enter, Space or Escape during the rise jumps straight to that state; the pointer is hidden
   * until the button is there.
   */
  private endingScroll(): Promise<void> {
    return new Promise<void>((resolve) => {
      const screen = document.createElement("div");
      screen.style.cssText = "position:fixed;inset:0;background:#000;z-index:9999;overflow:hidden";
      const text = document.createElement("div");
      text.style.cssText =
        "position:absolute;left:50%;top:0;width:min(44em,86vw);text-align:center;white-space:pre-line;color:#e9dfc0;font-family:var(--font-head);font-size:clamp(20px,2.6vw,34px);line-height:1.8;letter-spacing:0.02em";
      text.textContent = ENDING_TEXT;
      screen.appendChild(text);
      document.body.appendChild(screen);
      const from = window.innerHeight;
      // the middle of the text on the middle of the screen (a text taller than the screen keeps a margin at the top)
      const middle = Math.max(16, (window.innerHeight - text.offsetHeight) / 2);
      // (about 60 pixels a second: the three sentences take as long to rise as they need to be read)
      const run = text.animate([{ transform: `translate(-50%, ${from}px)` }, { transform: `translate(-50%, ${middle}px)` }], { duration: (Math.max(0, from - middle) / 60) * 1000, easing: "linear", fill: "forwards" });
      const button = document.createElement("button");
      button.className = "btn primary";
      button.textContent = "OK";
      button.style.cssText = `position:absolute;left:50%;top:${middle + text.offsetHeight + 28}px;transform:translateX(-50%);min-width:120px;font-size:20px`;
      button.hidden = true;
      screen.appendChild(button);
      const done = (): void => {
        window.removeEventListener("keydown", onKey, true);
        run.cancel();
        screen.remove();
        resolve();
      };
      const arrived = (): void => {
        document.documentElement.classList.remove("ending-on");
        button.hidden = false;
        button.focus();
        button.onclick = done;
      };
      const onKey = (e: KeyboardEvent): void => {
        if (e.key !== "Enter" && e.key !== " " && e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        if (button.hidden) run.finish();
        else done();
      };
      window.addEventListener("keydown", onKey, true);
      screen.onclick = () => {
        if (button.hidden) run.finish();
      };
      void run.finished.then(arrived, () => undefined);
    });
  }

  /**
   * The Skull Miser of the start town (quest document 1.2, ue_quest_2): he pays 1000 gold for the party and 1000 experience for every hero for each silver
   * skull, all that the party carries at once. The quest is done when the fifth skull is handed in (a random ring of level 2 as a bonus, once); more skulls
   * are still paid for. What was handed in is `skulls=<n>` in the saved set.
   */
  private async meetSkullMiser(): Promise<void> {
    const party = this.state.party;
    const opened = this.state.opened;
    const handed = Number([...opened].find((k) => k.startsWith("skulls="))?.split("=")[1] ?? 0);
    const skulls = carriedItems(party).filter((i) => i.type === SKULL).length;
    // the quest log lists the Skull Miser from now on
    opened.add(SKULL_MISER_MET);
    this.player.locked = true;
    if (skulls === 0) {
      await this.ui.message(handed >= SKULLS_FOR_RING ? `The ${personaName(82)} rubs his hands. \"More silver skulls? Bring them, bring them. I pay well, though I have no more rings to give.\"` : `The ${personaName(82)} rubs his hands. \"Silver skulls! I buy silver skulls, a thousand gold and a thousand experience for each. Bring me ${SKULLS_FOR_RING} of them and there is a ring in it for you.\"${handed > 0 ? ` You have brought ${handed} so far.` : ""}`, this.interior?.poi.name ?? "");
      this.player.locked = false;
      return;
    }
    const yes = await this.ui.confirm(`The ${personaName(82)}`, `Sell ${skulls} silver skull${skulls === 1 ? "" : "s"}? The party gets ${thousands(skulls * 1000)} gold and every hero ${thousands(skulls * 1000)} experience.`, "Sell", "Keep");
    this.player.locked = false;
    if (!yes) return;
    takeItems(party, SKULL);
    gainGold(party, skulls * 1000);
    addXp(party, skulls * 1000);
    const total = handed + skulls;
    for (const k of [...opened]) if (k.startsWith("skulls=")) opened.delete(k);
    opened.add(`skulls=${total}`);
    this.audio.play(9000);
    this.ui.log(`You sell ${skulls} silver skull${skulls === 1 ? "" : "s"}: ${thousands(skulls * 1000)} gold and ${thousands(skulls * 1000)} experience for everyone.`, "loot");
    if (handed < SKULLS_FOR_RING && total >= SKULLS_FOR_RING && !opened.has("skulls:ring")) {
      opened.add("skulls:ring");
      const ring = generateRing(rngFor(this.world.rootSeed, LAYER.LOOT, "skull-ring"), 2);
      if (!giveItem(party, ring)) {
        this.audio.play(9005);
        this.dropLoot(this.player.tx, this.player.ty, 0, [ring]);
      }
      this.player.locked = true;
      await this.ui.message(`"The fifth skull! My collection is complete. Here, a ring for your trouble: ${ring.name.trim()}."`, this.interior?.poi.name ?? "");
      this.player.locked = false;
    }
    this.minimapDirty = true;
  }

  /**
   * The quartermaster of the town of level 3 (55th playtest, point 14): the party leaves things with him (a thousand gold a piece) and takes them back for nothing.
   * The window lists the backpacks and the store; what lies there is in `Party.storage`.
   */
  private async meetQuartermaster(): Promise<void> {
    this.player.locked = true;
    this.audio.play(9006);
    await openQuartermaster(this.ui, {
      party: this.state.party,
      place: this.interior?.poi.name ?? "",
      changed: () => this.refresh(),
      log: (text, kind) => this.ui.log(text, kind),
      sound: (id) => this.audio.play(id),
    });
    this.player.locked = false;
  }

  /**
   * The king's henchman of a castle (55th playtest, point 12): the party hands over the artifacts of the castle's kind it carries and gets `ARTIFACT_XP` experience for each, as often
   * as it finds one. `artifacts:<kind>=<n>` in the saved set counts what was handed in (for the quest log), `keeper:<kind>` that the party has met him.
   */
  private async meetKeeper(alignment: Alignment): Promise<void> {
    const party = this.state.party;
    const opened = this.state.opened;
    const words = KEEPERS[alignment];
    const type = ARTIFACT_TYPE[alignment];
    const prefix = `artifacts:${alignment}=`;
    const handed = Number([...opened].find((k) => k.startsWith(prefix))?.slice(prefix.length) ?? 0);
    const carried = carriedItems(party).filter((i) => i.type === type).length;
    opened.add(`keeper:${alignment}`);
    const title = `${words.name}, the king's henchman`;
    this.player.locked = true;
    if (carried === 0) {
      await this.ui.message(handed > 0 ? words.waiting : words.intro, title);
      this.player.locked = false;
      return;
    }
    const xp = carried * ARTIFACT_XP;
    const yes = await this.ui.confirm(title, `Hand over ${carried} ${alignment} artifact${carried === 1 ? "" : "s"}? Every hero gets ${thousands(xp)} experience.`, "Hand over", "Keep");
    this.player.locked = false;
    if (!yes) return;
    takeItems(party, type);
    countFor(party, "artifacts", carried);
    addXp(party, xp);
    for (const k of [...opened]) if (k.startsWith(prefix)) opened.delete(k);
    opened.add(`${prefix}${handed + carried}`);
    this.audio.play(9000);
    this.ui.log(`You hand over ${carried} ${alignment} artifact${carried === 1 ? "" : "s"} to ${words.name}: ${thousands(xp)} experience for everyone.`, "loot");
    this.announceLevelUps(party);
    this.player.locked = true;
    await this.ui.message(words.thanks, title);
    this.player.locked = false;
    this.minimapDirty = true;
    this.refresh();
  }

  /** The cells the maps mark with a question mark and "Crystal": the crystals that stand in this place and the ones that lie on its floor (bug_fix_88). */
  private crystalMarks(): Map<string, string> {
    if (this.mode !== "interior" || !this.interior || this.interior.campaign) return new Map();
    return crystalMarks(this.crystalSet, this.lootHere(), CRYSTAL_HOLDER);
  }

  /** The place has the crystal paths of quest_8 (quest document 1.10). */
  private inCrystalPlace(): boolean {
    return this.mode === "interior" && this.interior?.map.dungeon?.quest === "quest_8";
  }

  /** The party has come into a place: its wall crystals and the crystals set down in it earlier (they keep their cells and block them). */
  private loadCrystals(): void {
    const rt = this.interior;
    this.crystalWalls = [];
    this.crystalSet = [];
    this.crystalSignature = "";
    this.crystalSceneKey = "";
    this.crystalLampList = [];
    if (!rt || rt.map.dungeon?.quest !== "quest_8") return;
    this.crystalWalls = wallNodesOf(rt.content.actions);
    this.crystalSet = crystalsIn(this.state.opened, rt.map.key);
    for (const c of this.crystalSet) rt.blocked.add(c.y * rt.map.width + c.x);
    // (drawn once the loading screen is gone: the first `refresh` after it works the light out; a copy of a model made while the place loads was never drawn)
  }

  private crystalAt(x: number, y: number): PlacedCrystal | undefined {
    return this.crystalSet.find((c) => c.x === x && c.y === y);
  }

  /**
   * Works the light of the place out again (whenever the party, a monster, a door or a crystal has changed something that matters) and shows it: the colours of the crystals, the lines
   * between them and the lamps. A path that is cut loses all the light behind it, since it is all worked out from the sources on. When every target has its colour, the end room opens.
   */
  private syncCrystals(force = false): void {
    const rt = this.interior;
    if (!rt || this.mode !== "interior" || this.crystalWalls.length === 0) return;
    const monsters = this.enc.monsters.filter((m) => m.hp > 0).map((m) => `${m.x},${m.y}`).join(";");
    const signature = `${this.player.tx},${this.player.ty}|${monsters}|${this.crystalSet.map((c) => `${c.x},${c.y}#${c.seq}`).join(";")}|${this.state.opened.size}`;
    if (!force && signature === this.crystalSignature) return;
    this.crystalSignature = signature;
    const map = rt.map;
    // what stops the light: walls, objects, shut doors, monsters, the party and the mascot on its perch
    const stops = (x: number, y: number): boolean => {
      if (x < 0 || y < 0 || x >= map.width || y >= map.height) return true;
      const i = y * map.width + x;
      return map.cells[i] !== CELL.FLOOR || rt.blocked.has(i) || this.isClosedDoor(x, y, true) || !!this.monsterAt(x, y) || (this.player.tx === x && this.player.ty === y) || !!this.mascotSpotAt(x, y);
    };
    const result = simulateCrystals(this.crystalWalls, this.crystalSet, stops);
    // (only a change of what is drawn redraws it: the party's every step works the light out again, but the picture is mostly the same)
    const scene = sceneOf(this.crystalWalls, this.crystalSet, result);
    const sceneKey = JSON.stringify(scene);
    const changed = sceneKey !== this.crystalSceneKey;
    this.crystalSceneKey = sceneKey;
    if (changed) this.interiorView.setCrystals(scene);
    // a source shines strongly in its colour, a target that has its colour like it, one that waits only a little; a crystal that carries light a little as well
    const rgb = (mask: number): [number, number, number] => {
      const hex = colorHex(mask);
      return [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255];
    };
    const lamps: LampSource[] = [];
    // the light of the crystals is seen from far away and carries the colour of its line to the walls and the floor around it (the pool has two lights, so the lamps stand along the lines: the party's
    // nearest two light their surroundings, 16. 11. 2026); a target that waits has only a faint light
    const shine = (kind: LampKind, x: number, z: number, key: string): LampSource => ({ ...lampSource(kind, x, z, key), reach: CRYSTAL_LAMP_REACH });
    if (changed) for (const n of this.crystalWalls) {
      const got = n.role === "source" || result.targets.get(n.uid) === n.color;
      lamps.push(shine({ ...(got ? CRYSTAL_PATH_LIT : CRYSTAL_PATH_WAITING), y: CRYSTAL_MID, color: rgb(n.color) }, cellCenterX(n.x), cellCenterZ(n.y), `q8:${n.uid}:${got ? 1 : 0}`));
    }
    if (changed) for (const [cell, mask] of result.crystals) {
      if (mask === 0) continue;
      const [x, y] = cell.split(",").map(Number) as [number, number];
      lamps.push(shine({ ...CRYSTAL_PATH_LIT, y: CRYSTAL_MID, color: rgb(mask) }, cellCenterX(x), cellCenterZ(y), `q8:c:${cell}:${mask}`));
    }
    if (changed) for (const l of result.links) {
      // one lamp in the middle of every second cell of the line, but not on the cells of its ends (their crystals shine there)
      const cells = cellsOfLine([l.from, l.to]);
      for (let k = 1; k < cells.length - 1; k += LINE_LAMP_EVERY) {
        const c = cells[k]!;
        lamps.push(shine({ ...CRYSTAL_PATH_LINE, y: CRYSTAL_MID, color: rgb(l.color) }, cellCenterX(c.x), cellCenterZ(c.y), `q8:l:${c.x},${c.y}:${l.color}`));
      }
    }
    if (changed) {
      this.crystalLampList = lamps;
      this.enableLampLights();
    }
    if (result.solved && !this.state.opened.has(endFlag(map.key))) {
      // a place whose end room lies far from a target has runes next to it (`crystalPaths`): they light up and take the party there, the room itself stays shut until they do
      const runes = rt.content.actions.filter((a) => a.kind === "rune" && a.params.need === "crystals");
      const flag = runes.length > 0 ? String(runes[0]!.params.flag) : null;
      if (flag !== null) {
        if (!this.state.opened.has(flag)) {
          this.state.opened.add(flag);
          this.audio.play(9018);
          this.ui.log("Every crystal that waited has its light. Far away something answers: magic runes light up on the floor next to the crystal.", "good");
          this.lamps = crystalLamps(rt.content, this.state.opened, ceilingHeightOf(map));
          this.interiorView.refreshObjects();
        }
      } else {
        this.audio.play(9018);
        this.ui.log("Every crystal that waited has its light. Something in the walls answers.", "good");
        this.openEndRoom();
      }
    }
  }

  /** Sets the crystal in its holder down on the cell in front of the party (quest document 1.10): true when it stands there now. */
  private placeCrystal(): boolean {
    const rt = this.interior;
    if (!this.inCrystalPlace() || !rt) {
      this.audio.play(9014, 0.5);
      this.ui.log("The crystal is bound to the place it was found in. There is nothing here for it to shine at.", "bad");
      return false;
    }
    const { tx, ty, facing } = this.player;
    const d = FACING_DELTA[facing];
    const x = tx + d.dx;
    const y = ty + d.dy;
    const i = y * rt.map.width + x;
    const inside = x >= 0 && y >= 0 && x < rt.map.width && y < rt.map.height;
    if (!inside || rt.map.cells[i] !== CELL.FLOOR || rt.blocked.has(i) || rt.actionAt.has(i) || this.monsterAt(x, y) || this.mascotSpotAt(x, y) || this.isClosedDoor(x, y, true)) {
      this.audio.play(9014, 0.5);
      this.ui.log("There is no room for the crystal in front of you.", "bad");
      return false;
    }
    const seq = nextCrystalSeq(this.state.opened);
    this.state.opened.add(crystalFlag(rt.map.key, x, y, seq));
    this.crystalSet.push({ x, y, seq });
    rt.blocked.add(i);
    // the sound of something that is put in its place (the user's put_item)
    this.audio.play(9004);
    this.ui.log("You set the crystal down.", "info");
    this.syncCrystals(true);
    return true;
  }

  /** The party bumped into a crystal it set down: it may take it back (if a backpack has room). */
  private async takeCrystalBack(x: number, y: number): Promise<void> {
    const rt = this.interior;
    const c = this.crystalAt(x, y);
    if (!rt || !c) return;
    if (!(await this.ui.confirm("Crystal", "Take the crystal back?", "Take it", "Leave it"))) return;
    const item = questItem(CRYSTAL_HOLDER);
    if (!item || !giveItem(this.state.party, item)) {
      this.ui.log("Your backpacks are full.", "bad");
      return;
    }
    this.state.opened.delete(crystalFlag(rt.map.key, c.x, c.y, c.seq));
    this.crystalSet = this.crystalSet.filter((o) => o !== c);
    rt.blocked.delete(y * rt.map.width + x);
    this.audio.play(9013);
    this.ui.log(`You take ${item.name.trim()}.`, "loot");
    this.syncCrystals(true);
    this.refresh();
  }

  /**
   * The crystals cannot leave the place they were found in (quest document 1.10): whoever goes, by the exit, a portal or a spell, is told so, and every crystal in the backpacks is
   * left on the floor where the party stood. The ones that were set down stay where they are.
   */
  private async bindCrystals(): Promise<void> {
    if (!this.inCrystalPlace()) return;
    const party = this.state.party;
    const left: LootPile["items"] = [];
    const bags = [...party.characters.map((c) => c.inventory), party.mascotBag];
    for (const bag of bags) {
      for (const slot of Object.keys(bag)) {
        const item = bag[slot];
        if (item && item.type === CRYSTAL_HOLDER) {
          left.push(item);
          bag[slot] = null;
        }
      }
    }
    if (left.length === 0) return;
    await this.ui.message("The crystals are bound to this place by a strange magic. As you leave, they slip from your hands and stay behind.", "Crystals");
    this.audio.play(9005);
    this.dropLoot(this.player.tx, this.player.ty, 0, left);
    this.refresh();
  }

  /**
   * The quest of the place is done: its end room opens. A sealed one loses the wall cell in front of it, one in a pocket of the rock (quest 1 and 3
   * and any place without room for a sealed one) takes the party in by teleport. The flag stays in the save, so the room is open when the party
   * comes back.
   */
  private openEndRoom(jump = false): void {
    const rt = this.interior;
    const end = rt?.map.dungeon?.endRoom;
    if (!rt || !end) return;
    // (a rune is stepped on again and again: only the first opening is the quest being solved)
    const first = !this.state.opened.has(endFlag(rt.map.key));
    this.state.opened.add(endFlag(rt.map.key));
    if (first && !rt.campaign) {
      const quest = QUEST_ACHIEVEMENT[rt.map.dungeon?.quest ?? ""];
      if (quest) this.award(quest);
      if (rt.map.dungeon?.layout === "dungeon_3" && rt.poi.tier === 5) this.award("maze");
    }
    if (end.seal && rt.map.cells[end.seal.y * rt.map.width + end.seal.x] !== CELL.FLOOR) {
      rt.map.cells[end.seal.y * rt.map.width + end.seal.x] = CELL.FLOOR;
      this.interiorView.refresh(rt.map);
      // the wall goes down into the floor as long as the sound of the stone lasts (it used to stand until the next step)
      const sinkSeconds = this.audio.durationOf(9050, 1.6);
      this.interiorView.sinkWall(end.seal.x, end.seal.y, sinkSeconds);
      this.holdStone(end.seal.y * rt.map.width + end.seal.x, sinkSeconds);
      this.audio.play(9050);
      // 53rd playtest, point 24: the quest is solved, which sounds like the one that is reached in the end room (`noteEndRoom`); a little after the stone starts, so that both are heard
      this.later(0.3, () => this.audio.play(9018));
      this.ui.log("A wall slides aside with a grinding of stone.", "good");
    }
    if (end.isolated) {
      this.ui.log("The floor falls away, and a strange light takes you.", "good");
      this.jumpTo(end.cx, end.cy);
    } else if (jump) {
      // the runes of the crystal paths: the sealed room lies far from the target, so they take the party to it (59th playtest, point 1)
      this.ui.log("The runes lift you off the floor and carry you through the rock.", "good");
      this.jumpTo(end.cx, end.cy);
    }
  }

  /**
   * The portal of a town (the old Portal, action 28): touching it registers the town, and the party may then go to any other town whose portal it has
   * touched. The portals the party knows are `portal@<town id>` in `state.opened`, which is saved with the game.
   */
  private async usePortal(): Promise<void> {
    const rt = this.interior;
    if (!rt) return;
    if (this.enc.battleMode) {
      this.audio.play(9014, 0.5);
      this.ui.log(IN_MELEE_STEP, "bad");
      return;
    }
    const here = PORTAL_KEY + rt.poi.id;
    this.state.opened.add(here);
    const options = this.portalOptions(here);
    this.audio.play(9041, 0.5);
    if (options.length === 0) {
      this.ui.log(`The portal of ${rt.poi.name} flickers and remembers you. It knows no other town yet: touch the portals of other towns first.`, "info");
      return;
    }
    await this.portalTravel(options);
  }

  /** What the heroes find out in a place is kept for the quest log's mouse-over (36th playtest, point 18): the words of a statue, what a hero heard after the chalice. */
  private noteClue(a: ActionInstance, effects: Effect[]): void {
    const rt = this.interior;
    if (!rt || rt.campaign || this.state.campaign) return;
    let clue: string | null = null;
    if (a.kind === "lore" && typeof a.params.text === "string" && typeof a.params.item === "number") clue = a.params.text;
    else if (a.kind === "chalice" && a.params.number !== undefined) {
      const drunk = effects.find((e): e is Extract<Effect, { type: "condition" }> => e.type === "condition");
      const hero = drunk ? this.state.party.characters[drunk.character] : undefined;
      if (drunk && hero) {
        const female = CONSTANTS.CHARACTER_FEMALE.includes(hero.avatar);
        clue = `${hero.name} heard ${String(a.params.number)}-${String(a.params.dir)} in ${female ? "her" : "his"} mind, before ${female ? "she" : "he"} was ${drunk.condition.toLowerCase()}.`;
      }
    }
    if (clue) this.state.opened.add(clueFlag(rt.poi.id, clue));
  }

  /**
   * A chest that gives something opens with its own noise, then the coins and items follow: the pile of loot for gold and ordinary
   * items, the fanfare for a quest item (a key, a key card). One of each, however much the chest held.
   */
  private playLootSounds(a: ActionInstance, effects: Effect[]): void {
    const gold = effects.some((e) => e.type === "gold" && e.amount > 0);
    const items = effects.flatMap((e) => (e.type === "item" ? [e.item] : []));
    const plain = gold || items.some((i) => !i.quest);
    const special = items.some((i) => i.quest);
    if (!plain && !special) return;
    // a heap of treasure is no chest (36th playtest): the coins alone clink; a key or key card on its own has no lid to open, only the fanfare
    const heap = a.kind === "treasure" && Number(a.params.chest) === TREASURE_HEAP;
    const opens = a.kind === "treasure" && !heap && plain;
    if (opens) this.audio.play(9008);
    let at = opens ? CHEST_SOUND_GAP : 0;
    const play = (id: number): void => {
      if (at > 0) this.later(at, () => this.audio.play(id));
      else this.audio.play(id);
      at += CHEST_SOUND_GAP;
    };
    if (plain) play(heap ? 9000 : 9020);
    if (special) play(9018);
  }

  /** The cry of a hurt hero: the women of the old portraits (`CHARACTER_FEMALE`) have their own. */
  private painSound(character: number): number {
    const avatar = this.state.party.characters[character]?.avatar ?? "";
    return CONSTANTS.CHARACTER_FEMALE.includes(avatar) ? 9021 : 9022;
  }

  /** Wading into water throws up a splash in front of the party (the picture of the water burst, bug_fix_68): only the step from dry ground into it, not every step in it. */
  private splashStep(x: number, y: number): void {
    const ground = this.world.tile(x, y).ground;
    const wet = ground === GROUND.WATER || ground === GROUND.SHALLOW;
    const was = this.wasWet;
    this.wasWet = wet;
    if (!wet || was || hasEffect(this.state.party, "levitate")) return;
    const c = this.r.camera;
    this.effects.impact("water", { x: c.position.x + Math.sin(c.rotation.y) * 2, y: 0.7, z: c.position.z + Math.cos(c.rotation.y) * 2 }, 2.6);
  }

  /** A step on lava burns every hero (`walkOnLava`); a hovering party and a party in a place are not touched. */
  private lavaStep(x: number, y: number): void {
    if (this.over || this.world.tile(x, y).ground !== GROUND.LAVA_POOL) return;
    const party = this.state.party;
    const step = walkOnLava(party, this.combatRng());
    if (step.hits.length === 0) return;
    this.audio.play(ATTACK_SOUND.fire!);
    this.ui.hurtFlash();
    const names = step.hits.map((h) => `${party.characters[h.character]!.name} ${h.damage}`).join(", ");
    this.ui.log(`The lava burns the party: ${names}.`, "combat");
    for (const hit of step.hits) {
      this.ui.hitCard(hit.character, "fire");
      if (hit.conditions.length) this.ui.log(`${party.characters[hit.character]!.name} is ${hit.conditions.join(" and ").toLowerCase()}!`, "bad");
    }
    this.audio.play(this.painSound(step.hits[0]!.character), 0.7);
    if (step.defeated) void this.gameOver();
  }

  /** The cell the party can be set down on: the one asked for, or the nearest floor cell that no object blocks. */
  private landingCell(x: number, y: number): { x: number; y: number } {
    const rt = this.interior;
    if (!rt || rt.campaign) return { x, y };
    const { map, blocked } = rt;
    const standable = (cx: number, cy: number): boolean => cx >= 0 && cy >= 0 && cx < map.width && cy < map.height && map.cells[cy * map.width + cx] === CELL.FLOOR && !blocked.has(cy * map.width + cx) && !this.isClosedDoor(cx, cy);
    if (standable(x, y)) return { x, y };
    const seen = new Set<string>([`${x},${y}`]);
    const queue: [number, number][] = [[x, y]];
    for (let head = 0; head < queue.length && head < 400; head++) {
      const [qx, qy] = queue[head]!;
      for (const d of Object.values(FACING_DELTA)) {
        const nx = qx + d.dx;
        const ny = qy + d.dy;
        if (seen.has(`${nx},${ny}`)) continue;
        seen.add(`${nx},${ny}`);
        if (standable(nx, ny)) return { x: nx, y: ny };
        // (the search goes over floor only, so it never lands behind a wall)
        if (nx >= 0 && ny >= 0 && nx < map.width && ny < map.height && map.cells[ny * map.width + nx] === CELL.FLOOR) queue.push([nx, ny]);
      }
    }
    return { x, y };
  }

  /**
   * The party is about to land on a cell: a monster that stands there (it wandered onto the spot after the place was generated) is pushed to the nearest free cell, so
   * that the party never appears inside a monster (36th playtest, point 4).
   */
  private evictMonsters(x: number, y: number): void {
    const here = this.enc.monsters.filter((m) => m.hp > 0 && m.x === x && m.y === y);
    if (here.length === 0) return;
    const view = this.gridView();
    const taken = (cx: number, cy: number): boolean => this.enc.monsters.some((o) => o.hp > 0 && o.x === cx && o.y === cy);
    for (const m of here) {
      const seen = new Set<string>([`${x},${y}`]);
      const queue: [number, number][] = [[x, y]];
      let spot: [number, number] | null = null;
      for (let head = 0; head < queue.length && !spot && head < 400; head++) {
        const [qx, qy] = queue[head]!;
        for (const d of Object.values(FACING_DELTA)) {
          const nx = qx + d.dx;
          const ny = qy + d.dy;
          const key = `${nx},${ny}`;
          if (seen.has(key)) continue;
          seen.add(key);
          if (!view.walkable(nx, ny)) continue;
          if (!taken(nx, ny)) {
            spot = [nx, ny];
            break;
          }
          queue.push([nx, ny]);
        }
      }
      if (!spot) continue;
      m.x = spot[0];
      m.y = spot[1];
      const w = this.monsterWorld(m);
      this.monsters.place(m.uid, w.x, w.y, w.z);
    }
  }

  /** A rune throws the party to another cell of the place. */
  /** `silent`: the stairs of a tower make no teleport sound; `facing`: the way the party looks when it has arrived (otherwise it keeps its own). */
  private jumpTo(x: number, y: number, silent = false, facing?: Facing): void {
    const rt = this.interior;
    if (!rt) return;
    // never into an object (a chest, a statue, a closed door): the nearest cell the party can stand on takes its place (36th playtest, point 4)
    ({ x, y } = this.landingCell(x, y));
    this.evictMonsters(x, y);
    const p = this.worldPos(x, y);
    const look = facing ?? this.player.facing;
    this.player.place(x, y, look, p.x, p.z);
    if (this.state.at.mode === "interior") this.state.at = { ...this.state.at, x, y, facing: look };
    this.interiorView.focus(x, y);
    if (!silent) this.audio.play(9041);
    this.markExplored();
    this.noteEndRoom(x, y);
    this.minimapDirty = true;
  }

  /**
   * The party stands in the end room of a cave or dungeon: the quest of the place is done (the quest log moves it to "Completed", the map ticks the place off). The flag is
   * `reached:<place id>` in the saved set, so a save from before the log only gets it with the next visit to the end room.
   */
  private noteEndRoom(x: number, y: number): void {
    const rt = this.interior;
    const end = rt?.map.dungeon?.endRoom;
    if (!rt || rt.campaign || !end || x < end.x || y < end.y || x >= end.x + end.w || y >= end.y + end.h) return;
    const flag = reachedFlag(rt.poi.id);
    if (this.state.opened.has(flag)) return;
    this.state.opened.add(flag);
    countFor(this.state.party, "dungeons");
    this.ui.log(`Quest completed: you have reached the end of ${rt.poi.name}. See the quest log (J).`, "good");
    this.audio.play(9018);
    this.refresh();
  }

  /** The uids of the two crates of the storage bay that hold a spare power crystal: the ship's content is a pure function of the seed, so it is generated once from any pyramid. */
  private crystalCrateUids: readonly string[] | null = null;

  /** Has the party done what the section behind this pyramid asks for (`shipSectionDone`)? False for every other place. */
  private pyramidDone(poiId: string): boolean {
    const ref = this.world.dungeonRef(poiId);
    if (ref?.quest !== "spaceship" || ref.section === undefined) return false;
    if (ref.section === STORAGE_BAY && !this.crystalCrateUids) {
      const poi = this.world.poiById(poiId);
      if (!poi) return false;
      const content = buildMapContent(this.world, poi, generateInterior(this.world, poi, 0));
      this.crystalCrateUids = content.actions.filter((a) => a.kind === "treasure" && a.params.quest === POWER_CRYSTAL).map((a) => a.uid);
    }
    return shipSectionDone(ref.section, this.state.opened, this.crystalCrateUids ?? []);
  }

  /** The cells that the heads of a ring block follow the levers: set them again from the state in the save. */
  private syncQuestBlocks(): void {
    const rt = this.interior;
    if (!rt) return;
    const standing = new Set(ringBlocked(rt.content, rt.map.width, this.state.opened));
    for (const a of rt.content.actions) {
      if (a.kind !== "head" || (a.params.mode !== "ring" && a.params.mode !== "moan")) continue;
      const i = a.y * rt.map.width + a.x;
      if (standing.has(i)) rt.blocked.add(i);
      else rt.blocked.delete(i);
    }
  }

  private spawnAmbush(ids: number[]): void {
    const { tx, ty, facing } = this.player;
    const view = this.gridView();
    const [dx, dy] = FACING_VEC[facing];
    // 42nd playtest, point 4: the monsters stand where the party can see and meet them. Two cells ahead may be a wall (a dead end, a statue in the
    // way): the old search then put them on cells behind the walls, in another corridor, and nothing came. Now only cells that are connected to the party
    // by open ground within a few steps count, the nearest to the cell ahead first (a monster behind the party is better than none).
    const reach = new Set<string>();
    const steps: [number, number, number][] = [[tx, ty, 0]];
    for (let head = 0; head < steps.length; head++) {
      const [x, y, d] = steps[head]!;
      if (d >= AMBUSH_REACH) continue;
      for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const key = `${x + ox},${y + oy}`;
        if (reach.has(key) || (x + ox === tx && y + oy === ty) || !view.walkable(x + ox, y + oy)) continue;
        reach.add(key);
        steps.push([x + ox, y + oy, d + 1]);
      }
    }
    let ax = tx + dx * 2;
    let ay = ty + dy * 2;
    if (!reach.has(`${ax},${ay}`)) {
      let best = Infinity;
      for (const [x, y] of steps.slice(1)) {
        const dist = Math.abs(x - ax) + Math.abs(y - ay);
        if (dist < best) { best = dist; ax = x; ay = y; }
      }
    }
    const placed = this.placeGroup(`ambush:${this.state.steps}:${tx},${ty}`, ids, ax, ay, (x, y) => reach.has(`${x},${y}`));
    this.audio.play(9044);
    this.ambushGrace = placed.length > 0;
    for (const m of placed) {
      this.enc.monsters.push(m);
      this.addMonsterView(m, APPEAR_SECONDS);
    }
    updateBattleMode(this.enc, tx, ty, this.gridView());
  }

  private async openServiceScreen(kind: ServiceKind, tier: number): Promise<void> {
    const rt = this.interior;
    this.audio.playMusic(serviceMusic(kind));
    this.audio.play(9001);
    this.setShopOpen(true);
    await openService(this.ui, kind, {
      party: this.state.party,
      world: this.world,
      rootSeed: this.world.rootSeed,
      poi: rt?.poi ?? null,
      tier,
      x: rt?.poi.x ?? this.player.tx,
      y: rt?.poi.y ?? this.player.ty,
      changed: () => this.refresh(),
      sound: (id) => this.audio.play(id),
      soldOut: this.state.opened,
      log: (t, k) => this.ui.log(t, k),
      passTime: (minutes) => this.passTime(minutes),
      // "Drunk blabbermouth": three different passwords from the taverns in one game
      onPassword: (riddle) => {
        if (this.state.campaign) return;
        if (notePassword(this.state.party, riddle)) this.award("tavern");
      },
      // the guild houses of the endless world only let members in; the membership is sold by the guild apprentice who stands in the streets of the town
      membershipFrom: "The guild's apprentice, a young person with a heavy book, stands somewhere in the streets of this town. They sell the membership.",
    });
    this.setShopOpen(false);
    this.audio.playMusic(rt?.map.theme.music ?? 2);
    this.save("auto");
  }

  // ---------------------------------------------------------------- combat

  private combatRng() {
    return rngFor(this.world.rootSeed, LAYER.SPAWN, "combat", this.state.steps, this.state.kills, this.enc.monsters.length, this.state.party.minutes);
  }

  /**
   * What the party aims at: the first monster in the facing direction within reach and sight (walls and closed gates hide what is behind them), and
   * where none stands on that line the nearest one within 45 degrees to either side that it can see, as the monsters can shoot along diagonals too.
   */
  private focusMonster(): MonsterInstance | null {
    const closest = this.closestMonster();
    // "Range attack targets: weakest" (54th playtest, point 2): among everything the party can shoot at, the monster with the fewest hit points; one next to the party is fought first
    if (!closest || this.settings.rangeTarget !== "weakest" || isAdjacent(closest.x, closest.y, this.player.tx, this.player.ty, this.gridView())) return closest;
    const { tx, ty, facing } = this.player;
    const [dx, dy] = FACING_VEC[facing];
    return weakestInCone(this.gridView(), this.enc, tx, ty, dx, dy) ?? closest;
  }

  private closestMonster(): MonsterInstance | null {
    const { tx, ty, facing } = this.player;
    const [dx, dy] = FACING_VEC[facing];
    const view = this.gridView();
    // the wall piece of a brittle wall hides what is behind it from the party standing right in front of it
    if (view.wallBetween?.(tx, ty, tx + dx, ty + dy)) return null;
    // 55th playtest, point 15: "closest" is the monster that needs the fewest steps to reach the party, among all it can see in front of it (the monster straight ahead no longer wins
    // over a diagonal one that is nearer by walking)
    return this.enc.monsters.length === 0 ? null : closestInCone(view, this.enc, tx, ty, dx, dy);
  }

  /** True while the arrows or spells of the last action are still flying. */
  private inFlight(): boolean {
    return performance.now() < this.volleyUntil;
  }

  private async attackFocus(): Promise<void> {
    if (this.busy || this.over || this.player.busy || this.inFlight()) return;
    const m = this.focusMonster();
    if (!m) {
      this.audio.play(9014, 0.4);
      return;
    }
    await this.attackMonster(m);
  }

  private async attackMonster(m: MonsterInstance): Promise<void> {
    if (this.inFlight()) return;
    const { tx, ty } = this.player;
    const view = this.gridView();
    const adjacent = isAdjacent(m.x, m.y, tx, ty, view);
    updateBattleMode(this.enc, tx, ty, view);
    const events = partyAttack(this.state.party, view, this.enc, tx, ty, this.combatRng(), { kind: adjacent ? "melee" : "ranged", targetUid: m.uid });
    this.handleEvents(events);
    updateBattleMode(this.enc, tx, ty, view);
    this.refresh();
  }

  /** Where shots leave the party: just ahead of the camera and a little below the eyes. */
  private muzzle(): Point {
    const p = this.player;
    const [dx, dy] = FACING_VEC[p.facing];
    // tile y grows to the south, which is -z
    return { x: p.x + dx * 0.9, y: p.y - 0.5, z: p.z - dy * 0.9 };
  }

  /**
   * Sends off what the party's ranged and magic attacks throw at the monsters. Returns, per monster, the seconds its hit
   * has to wait for the shot to arrive. `spell` is the kind of a cast spell: it is one projectile aimed at the farthest
   * monster it hits; without it every ranged attack is a volley of arrows.
   */
  private launchPartyShots(events: CombatEvent[], spell?: ProjectileKind, area?: AreaSpell, style?: SpellStyle): Map<string, number> {
    const flights = new Map<string, number>();
    // (the poison of Toxic Cloud has no flight: it works when the monsters have had their turn)
    const hits = events.filter((e): e is PartyAttackEvent => e.type === "party_attack" && e.kind !== "melee" && !e.poison);
    const from = this.muzzle();
    if (area === "toxic_cloud") {
      // a massive green cloud round the party (the monsters in reach get theirs when the poison is on them)
      const { x, y, z } = this.player;
      this.effects.cloud({ x, y, z }, TOXIC_RADIUS * 3);
      for (const e of events) if (e.type === "monster_poisoned") flights.set(e.uid, 0);
      return flights;
    }
    if (area === "star_burst") {
      // no projectile: a bright light at the party that dies down through orange within 0.7 s, and the same over the whole picture (48th playtest, point 2); a ball of fire flies out of the party
      // and fire strikes every monster it hits (bug_fix_81: the burst had no fire in it)
      const { x, y, z } = this.player;
      this.projectiles.burst({ x, y, z }, STAR_BURST_LIGHT);
      this.effects.fireNova({ x, y, z }, STAR_BURST_RADIUS * 3);
      this.ui.lightFlash(STAR_BURST_LIGHT.seconds);
      for (const e of hits) {
        flights.set(e.uid, 0);
        // (every attack spell leaves an impact on what it hits, 19. 11. 2026, playtest 59 point 5)
        const at = this.monsters.anchor(e.uid);
        if (at) this.projectiles.impactAt("fire", at);
      }
      return flights;
    }
    if (area === "fantastic_freeze") {
      // no projectile: a massive light blue cloud that wells up at the party and drifts out over the 5 x 5 field, and frost where it hits (bug_fix_81)
      const { x, y, z } = this.player;
      this.effects.cloud({ x, y, z }, (FANTASTIC_FREEZE_RADIUS + 0.5) * 3, FREEZE_CLOUD);
      this.projectiles.burst({ x, y, z }, FREEZE_LIGHT);
      for (const e of hits) {
        flights.set(e.uid, 0);
        const at = this.monsters.anchor(e.uid);
        if (at) this.projectiles.impactAt("ice", at);
      }
      return flights;
    }
    if (area === "mass_distortion") {
      // the monsters that lose half their health flash violet where they stand (bug_fix_81: the spell has no projectile any more, it reaches everything in view)
      for (const e of hits) {
        flights.set(e.uid, 0);
        const at = this.monsters.anchor(e.uid);
        if (!at) continue;
        this.projectiles.impactAt("magic", at);
        this.projectiles.burst(at, DISTORTION_LIGHT);
      }
      return flights;
    }
    if (area === "holy_word") {
      // a flash of white gold on every undead monster that was struck (bug_fix_83)
      for (const e of hits) {
        flights.set(e.uid, 0);
        const at = this.monsters.anchor(e.uid);
        if (!at) continue;
        this.projectiles.impactAt("magic", at);
        this.projectiles.burst(at, HOLY_LIGHT);
      }
      return flights;
    }
    if (area) {
      hits.forEach((e, i) => {
        const at = this.monsters.anchor(e.uid);
        if (!at) return;
        if (area === "prismatic_light") {
          // a line from the party to every monster in range at once, in the colour of the damage type it got; they fade within 0.7 s
          this.projectiles.beam(e.element ?? "magic", from, at, true);
          flights.set(e.uid, 0);
          return;
        }
        if (area === "dragon_breath") {
          // 51st playtest, point 1: one projectile of the rolled element to every monster, not a line (the shots fly side by side, each hit waits for its own)
          const kind = SPELL_PROJECTILE[e.element ?? "magic"] ?? "magic";
          flights.set(e.uid, this.projectiles.launch(kind, from, at));
          return;
        }
        if (area === "acid_spray") {
          // a green line from the party to every monster it sees, like the lines of Prismatic Light (bug_fix_79)
          this.projectiles.beam("acid", from, at, true);
          flights.set(e.uid, 0);
          return;
        }
        if (area === "dancing_sword") {
          // a sword of a random model flies whirling to every monster in view, side by side like the breath of the dragon (bug_fix_79, bug_fix_83)
          const seconds = this.projectiles.launchSword(SWORD_MODELS[Math.floor(Math.random() * SWORD_MODELS.length)]!, from, at);
          flights.set(e.uid, seconds);
          // its whirr loops until it has reached the monster, fainter the farther away that monster is
          this.audio.playFor(SWOOSH_SOUND, seconds, swooshVolume(Math.hypot(at.x - from.x, at.z - from.z) / SWOOSH_TILE));
          return;
        }
        if (area === "meteor_shower") {
          // fireballs fall out of the sky onto every monster, straight down with the tail up (48th playtest, point 3), one after the other; where one lands it flashes
          const delay = (i % 8) * 0.06;
          const start = { x: at.x, y: at.y + METEOR_HEIGHT, z: at.z };
          this.later(delay, () => this.projectiles.launch("fire", start, at, 1, METEOR_FALL_SECONDS));
          const floor = this.monsters.hitSpot(e.uid)?.floor ?? at.y - 1.5;
          this.later(delay + METEOR_FALL_SECONDS, () => {
            this.projectiles.burst(at, METEOR_IMPACT_LIGHT);
            this.effects.impact("fire", at);
            // big grey clouds of dust and brown splinters of earth where it lands (bug_fix_81)
            this.effects.meteorImpact(at, floor);
          });
          flights.set(e.uid, delay + METEOR_FALL_SECONDS);
          return;
        }
        flights.set(e.uid, 0);
      });
      return flights;
    }
    if (spell && (style === "line" || style === "moon" || style === "sun")) {
      // Cold Ray: one blue line to every monster of the line it hits (the lines lie on top of each other), gone within 0.7 s. Moon Ray (white and violet) and Sun Ray (glowing orange) are thicker rays of the
      // same kind, no projectile any more (bug_fix_81); only the first of the rays on top of each other throws off particles
      const element = style === "moon" ? "magic" : style === "sun" ? "fire" : "ice";
      const look = style === "moon" ? RAY_LOOKS.moon : style === "sun" ? RAY_LOOKS.sun : undefined;
      let first = true;
      for (const e of hits) {
        const at = this.monsters.anchor(e.uid);
        // (the frost strikes where every line ends, like Prismatic Light)
        if (at) this.projectiles.beam(element, from, at, true, { look, particles: first });
        if (at) first = false;
        flights.set(e.uid, 0);
      }
      return flights;
    }
    if (spell && style === "storm") {
      // Elemental Storm (bug_fix_83): the three hits of the monster stand on its body at different places, a little towards the party: the impact picture of the element, which fades as every impact does,
      // and its particles, which stay two seconds and fade out slowly; at once when the monster is dead (bug_fix_84)
      const taken = new Map<string, number>();
      const dying = new Set(events.flatMap((e) => (e.type === "monster_dead" ? [e.uid] : [])));
      for (const e of hits) {
        flights.set(e.uid, 0);
        const spot = this.monsters.hitSpot(e.uid);
        const element = e.element === "ice" ? "ice" : e.element === "acid" ? "acid" : "fire";
        const n = taken.get(e.uid) ?? 0;
        taken.set(e.uid, n + 1);
        const slot = STORM_SPOTS[n % STORM_SPOTS.length]!;
        if (!spot) continue;
        const away = Math.hypot(from.x - spot.x, from.z - spot.z) || 1;
        const ux = (from.x - spot.x) / away;
        const uz = (from.z - spot.z) / away;
        // (the left of someone who looks from the party at the monster: Babylon's x is to the right of +z)
        const body = Math.max(0.5, spot.y - spot.floor);
        const at = { x: spot.x + ux * STORM_FRONT + uz * slot.side * body, y: spot.y + slot.up * body, z: spot.z + uz * STORM_FRONT - ux * slot.side * body };
        this.later(slot.delay, () => {
          const group = this.projectiles.stormHit(element, at);
          if (dying.has(e.uid)) this.effects.fadeGroup(group);
          else this.stormGroups.set(e.uid, [...(this.stormGroups.get(e.uid) ?? []), group]);
        });
      }
      return flights;
    }
    if (spell && style === "swarm") {
      // Deadly Swarm (bug_fix_81): ten insects fly round the monster in front of the party; with a second monster on the line five more fly round it (10 + 5) and no further swarm is drawn
      // (the hits are all there at once, the damage is not held back for the swarm)
      const spots = hits
        .map((e) => ({ uid: e.uid, spot: this.monsters.hitSpot(e.uid) }))
        .filter((h): h is { uid: string; spot: NonNullable<typeof h.spot> } => !!h.spot)
        .sort((a, b) => Math.hypot(a.spot.x - from.x, a.spot.z - from.z) - Math.hypot(b.spot.x - from.x, b.spot.z - from.z));
      // (bug_fix_84: the swarm moves with its monster, which may walk on or flee while the insects fly)
      spots.slice(0, 2).forEach(({ uid, spot }, i) => this.projectiles.swarm({ x: spot.x, y: spot.y, z: spot.z }, i === 0 ? SWARM_INSECTS : SWARM_INSECTS_BEHIND, () => this.monsters.hitSpot(uid)));
      for (const e of hits) flights.set(e.uid, 0);
      return flights;
    }
    if (spell && style === "snakes") {
      // Summon Snakes (bug_fix_79): a coil of snakes stands in front of every monster of the line, there at once, its heads turned to the monster, and fades out in half a second
      for (const e of hits) {
        const at = this.monsters.hitSpot(e.uid);
        if (at) this.projectiles.snakes({ x: at.x, y: at.floor, z: at.z }, from);
        flights.set(e.uid, 0);
      }
      return flights;
    }
    if (spell) {
      let far: { uid: string; at: Point; dist: number } | null = null;
      for (const e of hits) {
        const at = this.monsters.anchor(e.uid);
        const dist = at ? Math.hypot(at.x - from.x, at.z - from.z) : -1;
        // Fireball flies at its target (the first hit) and bursts on the monsters next to it when it lands; a line of monsters is flown at to its far end
        if (at && (style === "splash" ? !far : !far || dist > far.dist)) far = { uid: e.uid, at, dist };
      }
      if (!far) return flights;
      const seconds = this.projectiles.launch(spell, from, far.at);
      for (const e of hits) {
        flights.set(e.uid, seconds);
        // the bolt strikes the farthest monster where it lands; every other monster of a line it passes through gets its impact when the bolt reaches it
        const at = this.monsters.anchor(e.uid);
        if (!at || e.uid === far.uid) continue;
        const reach = style === "splash" ? 1 : Math.hypot(at.x - from.x, at.z - from.z) / (far.dist || 1);
        this.later(seconds * Math.min(1, reach), () => this.projectiles.impactAt(spell, at));
      }
      return flights;
    }
    for (const e of hits) {
      const at = this.monsters.anchor(e.uid);
      if (at) flights.set(e.uid, this.projectiles.launch("arrow", from, at, e.shots ?? 1));
    }
    return flights;
  }

  /** A blow or an arrow has hit a monster: blood, cogwheels, chunks of its colour or grey smoke, by its group (`hitKindOf`, `Effects.hit`). */
  private monsterHitFx(uid: string, defId: number): void {
    const spot = this.monsters.hitSpot(uid);
    if (!spot) return;
    const kind = hitKindOf(monsterGroup(defId));
    this.effects.hit(kind, spot, spot.floor, kind === "chunks" ? chunkTint(defId) : undefined);
  }

  /** A monster's ranged attack flies at the party. Returns how long it takes, so the hit can be shown on arrival. */
  private launchMonsterShot(uid: string, damageType: string, delay: number): number {
    const m = this.enc.monsters.find((x) => x.uid === uid);
    if (!m) return 0;
    const seconds = flightSeconds(Math.hypot(m.x - this.player.tx, m.y - this.player.ty));
    const kind = fliesAsMissile(m.defId) ? "missile" : firesLaser(m.defId) ? "laser" : monsterProjectile(damageType);
    this.later(delay, () => {
      const from = this.monsters.anchor(uid);
      // aimed at the camera, a little lower so that the last frames are not cut off by the near plane
      // (no impact: the shot ends at the party's eyes, the picture of the hit is the screen's)
      if (from) this.projectiles.launch(kind, from, { x: this.player.x, y: this.player.y - 0.7, z: this.player.z }, 1, undefined, false);
    });
    return seconds;
  }

  /**
   * How long a monster needs for one tile: `MONSTER_STEP_SECONDS`, except for the robots that take two steps per tile, which walk as long as both step sounds last (the first one
   * until it has died away, the pause, the second one), so that the walk and the steps end together.
   */
  private monsterStepSeconds(defId: number): number {
    const steps = robotStepSounds(defId);
    if (steps === 0) return MONSTER_STEP_SECONDS;
    return this.audio.audibleDurationOf(ROBOT_SOUND.step, 0.5) * steps + ROBOT_STEP_PAUSE * (steps - 1);
  }

  private poisonClock = 0;

  /**
   * Toxic Cloud (bug_fix_79): green wisps rise from the feet of every poisoned monster up to its top for as long as the poison works, one wisp per dose and monster every 0.15 s.
   * The poison itself is in `MonsterInstance.poison` (the simulation counts its turns down).
   */
  private poisonFx(dt: number): void {
    this.poisonClock += dt;
    if (this.poisonClock < POISON_WISP_EVERY) return;
    this.poisonClock = 0;
    for (const m of this.enc.monsters) {
      if (!m.poison || m.hp <= 0 || isPhased(m)) continue;
      const spot = this.monsters.hitSpot(m.uid);
      if (!spot) continue;
      // (the middle of the body and the floor give the height: twice what lies between them)
      for (let i = 0; i < m.poison.length && i < 3; i++) this.effects.wisp({ x: spot.x, y: spot.floor, z: spot.z }, Math.max(0.6, (spot.y - spot.floor) * 2));
    }
  }

  /**
   * The monsters of the showcase and the cell in front of each (1.4.0): a monster stands in its Alert clip and strikes, with all its effects, every `SHOWCASE_SWING` seconds while the party stands on that cell.
   * `wait` is the time to its next blow.
   */
  private readonly showcaseFronts = new Map<string, { defId: number; x: number; y: number; wait: number }>();

  /** Lets the showcase monster in front of which the party stands strike (`showcaseFronts`). */
  private showcaseStrikes(dt: number): void {
    if (this.showcaseFronts.size === 0 || this.mode !== "interior" || !this.interior?.map.showcase) return;
    for (const [uid, f] of this.showcaseFronts) {
      if (this.player.tx !== f.x || this.player.ty !== f.y || !this.monsters.has(uid)) {
        f.wait = 0;
        continue;
      }
      f.wait -= dt;
      if (f.wait > 0) continue;
      this.monsterBlow(uid, f.defId);
      // (1.4.1: a clip is played to its end, so the next blow waits for a longer one: the axe spin took more than the 2.2 s)
      f.wait = Math.max(SHOWCASE_SWING, this.monsters.attackSeconds(uid) + SHOWCASE_PAUSE);
    }
  }

  /** The blow of a monster as the game shows it: its attack clip, the cloud of those that snort one (`ATTACK_CLOUDS`) and the effects of Fantastic Islands' monsters (`MonsterEffects`). */
  private monsterBlow(uid: string, defId: number): void {
    this.monsters.attack(uid);
    this.attackCloud(uid);
    this.monsterFx.strike(uid, defId);
  }

  /** The cloud a monster of `ATTACK_CLOUDS` lets out in front of its mouth as it strikes (the Cinder Beetle's orange one). */
  private attackCloud(uid: string): void {
    const b = this.monsters.breathers(ATTACK_CLOUDS, uid)[0];
    const cloud = b ? ATTACK_CLOUDS[b.defId] : undefined;
    if (b && cloud) this.effects.breath(b.at, b.dir, b.size, cloud.tint);
  }

  /** Seconds until each breathing monster (by view uid) lets its next cloud out (`breathFx`). */
  private readonly breathClock = new Map<string, number>();

  /**
   * Cold breath (`render/breath.ts`): the frost wolf and the frost wyrm let out a white cloud in front of their mouths every `BREATH_EVERY` seconds. Each monster has its own clock, started at a
   * point of the period that follows from its uid, so a pack does not breathe together; only monsters within `BREATH_REACH` of the party count and show (nobody sees the others).
   */
  private breathFx(dt: number): void {
    const seen = new Set<string>();
    const mouths = breathMouths(this.world.ruleset);
    for (const b of this.monsters.breathers(mouths)) {
      if (Math.hypot(b.at.x - this.player.x, b.at.z - this.player.z) > BREATH_REACH) continue;
      seen.add(b.uid);
      let left = this.breathClock.get(b.uid);
      if (left === undefined) {
        let h = 0;
        for (let i = 0; i < b.uid.length; i++) h = (h * 31 + b.uid.charCodeAt(i)) % 997;
        left = (h / 997) * BREATH_EVERY;
      }
      left -= dt;
      if (left <= 0) {
        this.effects.breath(b.at, b.dir, b.size, mouths[b.defId]?.tint, b.peak);
        left += BREATH_EVERY;
      }
      this.breathClock.set(b.uid, left);
    }
    for (const uid of [...this.breathClock.keys()]) if (!seen.has(uid)) this.breathClock.delete(uid);
  }

  /** What the monsters of `MONSTER_AURAS` throw off their bodies (flames, drops of lava, clouds of cold, drops and bubbles of acid, wisps), for the ones within `AURA_REACH` of the party. */
  private auraFx(dt: number): void {
    if (this.mode === "title") return;
    const ruleset = this.world.ruleset;
    for (const b of this.monsters.bodies((id) => auraKinds(id, ruleset).length > 0)) {
      if (Math.hypot(b.x - this.player.x, b.z - this.player.z) > AURA_REACH) continue;
      for (const kind of auraKinds(b.defId, ruleset)) this.effects.aura(kind, b, dt);
    }
  }

  /** Runs `run` after `seconds` unless the scene has changed by then. */
  private later(seconds: number, run: () => void): void {
    if (seconds <= 0) {
      run();
      return;
    }
    const epoch = this.fxEpoch;
    setTimeout(() => {
      if (epoch === this.fxEpoch) run();
    }, seconds * 1000);
  }

  /**
   * Shows what a combat step did. The simulation has already decided everything; the pictures follow its timeline:
   * the party's arrows and spells fly first and their hits show when they arrive, then the monsters answer (their shots
   * fly as well). Melee has no flight, so it all shows at once.
   */
  private handleEvents(events: CombatEvent[], spell?: ProjectileKind, area?: AreaSpell, style?: SpellStyle): void {
    const party = this.state.party;
    const flights = this.launchPartyShots(events, spell, area, style);
    // the monsters answer when the party's last shot has landed
    let answer = Math.max(0, ...flights.values());
    // Toxic Cloud's poison works at the end of the monsters' turn, after the party's shots have landed (and not for a monster none of them hit)
    const poisoned = new Set(events.flatMap((e) => (e.type === "party_attack" && e.poison ? [e.uid] : [])));
    const landing = (uid: string) => flights.get(uid) ?? (poisoned.has(uid) ? answer : 0);
    // "Wait for death animation" (bug_fix_81): the monsters answer, and with them the party is free again, only when every body that fell in this turn has finished its clip; the simulation freed the cell
    // at once, so without the wait a monster stepped into it while the body was still falling
    // (bug_fix_83: only when a monster steps onto the field of the body; a monster that moves to a free field, or that does not move at all, does not wait for the clip)
    if (this.settings.waitForDeath) {
      const entered = new Set(events.flatMap((e) => (e.type === "monster_move" ? [`${e.to[0]},${e.to[1]}`] : [])));
      for (const e of events) if (e.type === "monster_dead" && entered.has(`${e.x},${e.y}`)) answer = Math.max(answer, landing(e.uid) + this.monsters.deathSeconds(e.uid));
    }
    let end = answer;
    const at = (seconds: number, run: () => void) => {
      end = Math.max(end, seconds);
      this.later(seconds, run);
    };
    // a monster steps first and attacks from the tile it reached; its attack waits until the model has walked there, or the shot
    // would leave a tile the monster has not reached yet (and come out of nowhere, before the monster is seen)
    const walkers = new Set(events.flatMap((e) => (e.type === "monster_move" ? [e.uid] : [])));
    let defeat = false;
    // a robot that woke up in this turn announces itself before it moves
    this.announceAwakeRobots();
    // one noise per robot and turn: a blow that hits all heroes or a second shot is one launch or one laser, not several at once
    const sounded = new Set<string>();
    for (const e of events) {
      switch (e.type) {
        case "monster_move": {
          const defId = this.enc.monsters.find((x) => x.uid === e.uid)?.defId ?? 0;
          // a robot with two steps per tile walks as long as the two steps last (`monsterStepSeconds`)
          const seconds = this.monsterStepSeconds(defId);
          at(answer, () => {
            const m = this.enc.monsters.find((x) => x.uid === e.uid);
            if (!m) return;
            const p = this.monsterWorld(m);
            this.monsters.moveTo(m.uid, p.x, p.y, p.z, seconds);
          });
          // two steps on every tile (Titanic Automato, ED-409): the second one starts when the first has died away, after a very short pause, so that they sound as two steps
          const steps = robotStepSounds(defId);
          const stride = this.audio.audibleDurationOf(ROBOT_SOUND.step, 0.5) + ROBOT_STEP_PAUSE;
          for (let n = 0; n < steps; n++) at(answer + stride * n, () => this.audio.play(ROBOT_SOUND.step, 0.8));
          break;
        }
        case "monster_open_door": {
          // the state is written at once (the door is open for the next step), the door moves with the monsters' turn
          const door = this.interior?.actionAt.get(this.cellIndex(e.at[0], e.at[1]));
          if (!door || door.kind !== "door") break;
          this.state.opened.add(door.uid);
          at(answer, () => {
            this.interiorView.setDoor(door.uid, true);
            this.audio.play(doorSound("slide"), 0.7);
          });
          break;
        }
        case "monster_pull":
          // Gravity: a quick slide to the place it would have walked to, no walking clip
          at(0, () => {
            const m = this.enc.monsters.find((x) => x.uid === e.uid);
            if (!m) return;
            const p = this.monsterWorld(m);
            this.monsters.slideTo(m.uid, p.x, p.y, p.z);
          });
          break;
        case "monster_attack": {
          const target = party.characters[e.target]!;
          const attackerId = this.enc.monsters.find((x) => x.uid === e.uid)?.defId ?? 1;
          const name = monsterById(attackerId).name;
          const start = answer + (walkers.has(e.uid) ? this.monsterStepSeconds(attackerId) : 0);
          // 55th playtest, point 3: the archer's arrow waits for the end of the bow animation (0 for every other attacker)
          const draw = e.ranged ? this.monsters.bowSeconds(e.uid) : 0;
          const flight = e.ranged ? draw + this.launchMonsterShot(e.uid, e.damageType, start + draw) : 0;
          at(start, () => {
            this.monsterBlow(e.uid, attackerId);
          });
          // a robot fires its laser or launches its missile as the shot leaves
          const shot = robotAttackSound(attackerId);
          if (shot !== null && !sounded.has(e.uid)) {
            sounded.add(e.uid);
            at(start, () => this.audio.play(shot));
          }
          at(start + flight, () => {
            if (e.damage > 0) {
              this.ui.log(`${name} ${e.ranged ? "shoots" : "hits"} ${target.name} for ${e.damage}.`, "combat");
              this.ui.hitCard(e.target, e.damageType);
              this.ui.hurtFlash();
              this.audio.play(e.ranged || e.damageType !== "physical" ? ATTACK_SOUND[e.damageType] ?? 9019 : 9016);
              this.audio.play(this.painSound(e.target), 0.7);
            } else {
              this.ui.log(`${name} misses ${target.name}.`, "combat");
              this.audio.play(9017);
            }
            for (const c of e.conditions) this.ui.log(`${target.name} is ${c.toLowerCase()}!`, "bad");
            if (e.drained) this.ui.log(`${name} drains ${e.drained} spell points from ${target.name}.`, "bad");
            if (e.aged) this.ui.log(`${target.name} ages ${e.aged === 1 ? "a year" : `${e.aged} years`}.`, "bad");
            if (e.agedToDeath) this.ui.log(`${target.name} died of old age and can not be resurrected.`, "bad");
            if (e.aged) this.checkOldAge();
          });
          break;
        }
        case "monster_regen":
          // the wound closes when the monsters have had their turn
          at(answer, () => {
            const m = this.enc.monsters.find((x) => x.uid === e.uid);
            if (m && Math.max(Math.abs(m.x - this.player.tx), Math.abs(m.y - this.player.ty)) <= 6) this.ui.log(`${monsterById(m.defId).name} regenerates ${e.amount} hit points.`, "combat");
          });
          break;
        case "party_attack": {
          const def = monsterById(e.defId);
          const who = e.attacker !== null ? party.characters[e.attacker]!.name : "The party";
          // (the state is decided already: the achievement drops now, outside the delayed callback that a change of scene would cancel)
          if (e.kind === "melee" && e.damage >= STING_DAMAGE) this.award("sting");
          // the twang of the bow is heard when the arrows leave; a spell made its sound when it was cast
          if (e.kind === "ranged") this.audio.play(9019);
          at(landing(e.uid), () => {
            if (e.damage > 0) {
              this.ui.log(e.poison ? `${def.name} suffers ${e.damage} from the poison.` : `${who} ${e.kind === "magic" ? "burns" : e.kind === "ranged" ? "shoots" : "hits"} ${def.name} for ${e.damage}.`, "combat");
              if (e.kind === "melee") this.audio.play(9016);
              // (a robot that is hit clangs instead of crying out)
              this.audio.play(isRobot(e.defId) ? ROBOT_SOUND.hit : 9033, 0.6);
              // what flies off the monster depends on what it is made of; spells have their own bursts
              // (a spell of physical damage, the swords of Dancing Sword, hits like a blow: bug_fix_83)
              if (e.kind !== "magic" || e.element === "physical") this.monsterHitFx(e.uid, e.defId);
            } else {
              this.ui.log(`${who} misses.`, "combat");
              this.audio.play(9017);
            }
          });
          break;
        }
        case "monster_poisoned":
          at(0, () => this.ui.log(`${monsterById(e.defId).name} is poisoned${e.stacks > 1 ? ` (${e.stacks} doses)` : ""}.`, "combat"));
          break;
        case "monster_armor":
          at(landing(e.uid), () => this.ui.log(e.cause === "disintegrate" ? `${monsterById(e.defId).name} comes apart at the seams: its armor is down to ${e.armor}.` : `The acid eats into the armor of ${monsterById(e.defId).name}: ${e.armor} left.`, "combat"));
          break;
        case "wolf_kill":
          // zombie_attack is a stand-in until the Wolf gets a sound of its own
          at(landing(e.uid), () => {
            this.ui.log(`The wolf leaps at ${monsterById(e.defId).name} and finishes it off.`, "good");
            this.audio.play(9046);
            // the wolf's card beside the heroes swells once and shrinks back
            this.ui.pulseMascot();
          });
          break;
        case "monster_dead": {
          const def = monsterById(e.defId);
          this.state.killed.add(e.uid);
          this.fallen.add(e.uid);
          for (const group of this.stormGroups.get(e.uid) ?? []) this.effects.fadeGroup(group);
          this.stormGroups.delete(e.uid);
          this.noteHutDeath(e.uid);
          // quest 5: the end boss stands before the end room, and its death opens it
          if (isEndBoss(e.uid)) this.openEndRoom();
          this.state.kills++;
          if (DRAGON_IDS.includes(e.defId)) this.award("dragon");
          else if (e.defId === TERMINATOR_ID) this.award("terminator");
          this.dropLoot(e.x, e.y, scaledGold(e.loot.gold, this.state.scale), e.loot.item ? [e.loot.item] : [], true);
          const epoch = this.fxEpoch;
          at(landing(e.uid), () => {
            this.ui.log(`${def.name} is defeated. +${thousands(e.xp)} xp`, "good");
            this.audio.play(isRobot(e.defId) ? ROBOT_SOUND.powerOff : 9045);
            // the pile appears when the body is gone: at once for a model without a death clip, after the clip for one with
            this.monsters.die(e.uid, () => {
              this.fallen.delete(e.uid);
              this.releaseLoot(e.x, e.y, epoch);
            });
            this.announceLevelUps(party);
          });
          break;
        }
        case "effects_ended":
          at(answer, () => this.logEnded(e.effects));
          break;
        case "conditions_ended":
          at(answer, () => this.logConditions(e.conditions));
          break;
        case "denied":
          this.audio.play(9014);
          this.ui.log(e.reason === "no_ranged_weapon" ? "Nobody has a ranged weapon equipped." : e.reason === "out_of_range" ? "The target is too far away." : e.reason === "cannot_act" ? "Nobody can act." : "Nothing to attack.", "bad");
          break;
        case "defeat":
          defeat = true;
          break;
      }
    }
    if (defeat) at(end + 0.3, () => void this.gameOver());
    if (end > 0) {
      this.volleyUntil = performance.now() + end * 1000;
      // the cards already show the new numbers; once everything has landed they get their final look
      at(end, () => this.refresh());
    }
    this.minimapDirty = true;
  }

  // ---------------------------------------------------------------- spells that need the map

  /** Where the party stands, as a save keeps it (Lloyd's Beacon remembers it). */
  private locationNow(): Place {
    const s = this.state;
    const { tx, ty, facing } = this.player;
    return this.campaignLocation() ?? (this.mode === "interior" && s.at.mode === "interior" ? { ...s.at, x: tx, y: ty, facing } : { mode: "overworld", x: tx, y: ty, facing });
  }

  /** In a town: Pandora's box is too dangerous there. (The campaign's open country is filed as a town of the old maps, but it is no town.) */
  private inTown(): boolean {
    const rt = this.interior;
    return this.mode === "interior" && !!rt && rt.poi.kind === "town" && rt.campaign?.slug !== CAMPAIGN_OUTSIDE;
  }

  /** Whether the party stands in deep water (the sea of the generated world, the campaign's `seafarer` water). */
  private deepWaterHere(): boolean {
    const { tx, ty } = this.player;
    if (this.mode === "overworld") {
      const t = this.world.tile(tx, ty);
      return t.ground === GROUND.WATER && t.deco === 0;
    }
    const rt = this.interior;
    if (!rt?.campaign) return false;
    const abs = rt.campaign.model.toAbsolute(tx, ty);
    return rt.campaign.model.blockDef(abs.x, abs.y)?.water === "seafarer";
  }

  /** Whether the party stands on water of any depth (a ford, a shore, the sea, a campaign river): there is no camping there, not even with magic. */
  private onWater(): boolean {
    const { tx, ty } = this.player;
    if (this.mode === "overworld") {
      const g = this.world.tile(tx, ty).ground;
      return g === GROUND.WATER || g === GROUND.SHALLOW || g === GROUND.LAVA_POOL;
    }
    const rt = this.interior;
    if (!rt?.campaign) return false;
    const abs = rt.campaign.model.toAbsolute(tx, ty);
    return !!rt.campaign.model.blockDef(abs.x, abs.y)?.water;
  }

  /** Tells the simulation where the party stands: Walk on Water holds while it is in deep water. */
  private syncSurroundings(): void {
    surroundings.inDeepWater = !!this.state && this.mode !== "title" && this.deepWaterHere();
  }

  /** Monsters that Dimensional Phasing has taken out of the world are drawn purple and still; the ones that came back normal. */
  private syncMonsterEffects(): void {
    for (const m of this.enc.monsters) this.monsters.setPhased(m.uid, isPhased(m));
  }

  /**
   * Is the cell between two cells of a straight line free to be passed over (Jump)? Inside a map a jump clears floor, a pit or a
   * hole in the floor, but not a wall, a closed door or a brittle wall; the overworld has no walls to speak of.
   */
  private clearBetween(x0: number, y0: number, x1: number, y1: number): boolean {
    const rt = this.interior;
    if (this.mode !== "interior" || !rt) return true;
    const { map, blocked } = rt;
    const sx = Math.sign(x1 - x0);
    const sy = Math.sign(y1 - y0);
    for (let x = x0 + sx, y = y0 + sy; x !== x1 || y !== y1; x += sx, y += sy) {
      if (x < 0 || y < 0 || x >= map.width || y >= map.height) return false;
      const i = y * map.width + x;
      const cell = map.cells[i];
      if (cell !== CELL.FLOOR && cell !== CELL.LOW) return false;
      if (blocked.has(i) && !rt.slabs?.has(i)) return false;
      if (this.isClosedDoor(x, y)) return false;
    }
    // a jump does not pass a support beam either
    for (let x = x0, y = y0; x !== x1 || y !== y1; x += sx, y += sy) if (beamBetween(rt.beams, map.width, x, y, x + sx, y + sy)) return false;
    return !crossesSlab(rt.slabs, map.width, x0, y0, x1, y1);
  }

  /**
   * The first of the distances ahead whose cell the party can reach, as a cell; null when none. "hop" (Jump) also needs the cells
   * in between to be open, "ghost" (Etherealise) passes doors and brittle walls on its way and only needs the target to be free,
   * "warp" (Teleport) is the plain check.
   */
  private ahead(distances: number[], how: "hop" | "ghost" | "warp" = "warp"): { x: number; y: number } | null {
    const { tx, ty, facing } = this.player;
    const [dx, dy] = FACING_VEC[facing];
    for (const d of distances) {
      const x = tx + dx * d;
      const y = ty + dy * d;
      if (!this.canEnter(x, y, how === "ghost") || this.inClosedEndRoom(x, y) || !this.onSameTowerFloor(x)) continue;
      if (how === "hop" && !this.clearBetween(tx, ty, x, y)) continue;
      return { x, y };
    }
    return null;
  }

  /**
   * In a tower no spell carries the party from one floor to another (the floors lie side by side on one map, quest document 1.7): only the stairs do. The rock between the floors is
   * at least ten cells wide, and this holds as well when a pocket of the rock (an end room, a treasure chamber) lies between them.
   */
  private onSameTowerFloor(x: number): boolean {
    const tower = this.mode === "interior" ? this.interior?.map.dungeon?.tower : undefined;
    return !tower || towerFloorAt(tower, x) === towerFloorAt(tower, this.player.tx);
  }

  /** The end room of the place before its quest is done: a spell that carried the party in would pass the boss (and the quest). */
  private inClosedEndRoom(x: number, y: number): boolean {
    const rt = this.interior;
    const end = this.mode === "interior" ? rt?.map.dungeon?.endRoom : undefined;
    return !!rt && inEndRoom(end, x, y) && !this.state.opened.has(endFlag(rt.map.key));
  }

  private moveAhead(distances: number[], how: "hop" | "ghost" | "warp" = "warp"): boolean {
    if (this.player.busy) return false;
    const to = this.ahead(distances, how);
    if (!to) return false;
    const p = this.worldPos(to.x, to.y);
    this.player.place(to.x, to.y, this.player.facing, p.x, p.z);
    void this.onArrived(to.x, to.y);
    this.audio.play(9039);
    return true;
  }

  private jump(): void {
    if (!this.moveAhead([2], "hop")) this.ui.log("There is no room to jump there.", "bad");
  }

  /** The party's wild-card spells that move it are checked before the spell points are paid. */
  private spellRefusal(spellId: number, beacon?: "set" | "return", distance = 0): string | null {
    if (this.enc.battleMode && movesParty(spellId, beacon)) return IN_MELEE_SPELL;
    if (this.enc.battleMode && spellId === 52) return SHELTER_IN_MELEE;
    // the castles and the spaceship are magically closed to every spell that carries the party away (quest document 1.2)
    const here = this.interior?.map;
    if (spellId === 58 && this.state.party.gold < DUPLICATION_GOLD) return `Duplication sacrifices ${thousands(DUPLICATION_GOLD)} gold, and the party has less.`;
    if (movesParty(spellId, beacon) && here?.castle) return "The castle seems to be magically protected against movement spells.";
    if (movesParty(spellId, beacon) && here?.dungeon?.quest === "spaceship") return `Something in this strange construct is preventing you from casting ${SPELLS[spellId]?.title ?? "that spell"}.`;
    const { tx, ty } = this.player;
    const view = this.gridView();
    const near = (radius: number) => this.enc.monsters.filter((m) => m.hp > 0 && !isPhased(m) && (m.x - tx) ** 2 + (m.y - ty) ** 2 <= radius * radius);
    if (isAreaSpell(spellId)) {
      // the meteors fall from the sky: no roof, no storm of fire
      if (spellId === 72 && !(this.outsideNow() || this.interior?.map.theme.open)) return "Meteor Shower only works outside.";
      // Star Burst goes off at the party and reaches three tiles (a circle), the others the whole action radius
      if (spellId === 76) return near(STAR_BURST_RADIUS).length > 0 ? null : "There is no monster in range.";
      // Fantastic Freeze reaches the 5 x 5 field round the party, walls or not (bug_fix_81)
      if (spellId === 53) return this.enc.monsters.some((m) => m.hp > 0 && !isPhased(m) && Math.max(Math.abs(m.x - tx), Math.abs(m.y - ty)) <= FANTASTIC_FREEZE_RADIUS) ? null : "There is no monster in range.";
      // Toxic Cloud spreads through walls: anything within five tiles is poisoned, seen or not
      if (spellId === 14) return near(TOXIC_RADIUS).length > 0 ? null : "There is no monster in range.";
      // Prismatic Light, Acid Spray and Dancing Sword hit what the party sees, and their beams do not pass a wall; Meteor Shower and Holy Word what it could see in every direction
      // (Holy Word only the undead, bug_fix_83)
      if (spellId === 73 || spellId === 38 || spellId === 63 || spellId === 72 || spellId === 69 || spellId === 64) {
        const seen = this.monsterSeen(spellId === 72 || spellId === 69);
        const only = (m: { defId: number }): boolean => spellId !== 69 || isUndead(m.defId);
        return this.enc.monsters.some((m) => m.hp > 0 && !isPhased(m) && Math.max(Math.abs(m.x - tx), Math.abs(m.y - ty)) <= MONSTER_ACTION_RADIUS && only(m) && seen(m)) ? null : spellId === 69 ? "There is no undead monster in view." : "There is no monster in view.";
      }
      return this.enc.monsters.some((m) => m.hp > 0 && !isPhased(m) && Math.max(Math.abs(m.x - tx), Math.abs(m.y - ty)) <= MONSTER_ACTION_RADIUS) ? null : "There is no monster in range.";
    }
    if (isAttackSpell(spellId)) {
      const m = this.focusMonster();
      if (!m) return "There is nothing to aim at.";
      if (needsAdjacent(spellId) && !isAdjacent(m.x, m.y, tx, ty, view)) return "That spell only works on a monster next to the party.";
      // Turn Undead strikes the one monster in front of the party, and only an undead one; nothing is spent on a living target
      if (spellId === 19 && !isUndead(m.defId)) return "Turn Undead only works on the undead.";
      // Pain only hurts beasts and humanoids (bug_fix_79)
      if (spellId === 12 && !isPainable(m.defId)) return "Pain only works on beasts and humanoids.";
      return null;
    }
    switch (spellId) {
      case 13:
        // robots cannot be shifted: when only they are near, the cast is refused and costs nothing
        if (near(PHASE_RADIUS).length === 0) return "No monster is near enough.";
        if (phaseTargets(this.enc, tx, ty).length > 0) return null;
        // nothing left to shift: robots never go, the others only once
        return near(PHASE_RADIUS).every((m) => isPhaseProof(m)) ? PHASE_ROBOT_TEXT : PHASE_USED_TEXT;
      case 22:
        return near(GRAVITY_RADIUS).some((m) => !isAdjacent(m.x, m.y, tx, ty, view)) ? null : "No monster is near enough to be pulled.";
      case 26:
        return identifyMonsters(this.enc, tx, ty).length === 0 ? "There is no monster in range to identify." : null;
      case 66:
        return this.portalOptions().length === 0 ? "The party knows no town portal yet. Touch the portal of a town first." : null;
      case 42:
        return this.safeSpots().length === 0 ? "There is no safe place close enough." : null;
      case 52:
        return this.onWater() ? "The party cannot rest on water or lava." : null;
      case 45:
        this.gateSpot = this.pickGate();
        return this.outsideNow() ? (this.gateSpot ? null : "Nature's Gate finds nowhere to open.") : "Nature's Gate only opens in the open country.";
      case 47:
        return this.ahead([distance]) ? null : "There is no room to teleport there.";
      case 62:
        return this.ahead([2], "ghost") ? null : "There is no room beyond.";
      case 16:
        return this.ahead([2], "hop") ? null : "There is no room to jump there.";
      default:
        return null;
    }
  }

  /** Time Distortion: the cells nearest to the party that no monster can reach. */
  private safeSpots(): Spot[] {
    const { tx, ty } = this.player;
    return safeCells(this.enc, tx, ty, (x, y) => this.canEnter(x, y) && !this.inClosedEndRoom(x, y) && this.onSameTowerFloor(x));
  }

  /** The open country: the generated overworld and the campaign's outside map. */
  private outsideNow(): boolean {
    return this.mode === "overworld" || this.interior?.campaign?.slug === CAMPAIGN_OUTSIDE;
  }

  /** Where Nature's Gate would put the party: a different kind of ground, no monster near. Null when there is nowhere. */
  private gateSpot: { x: number; y: number; facing: Facing } | null = null;

  private pickGate(): { x: number; y: number; facing: Facing } | null {
    const rng = this.combatRng();
    const facingAt = (ok: (x: number, y: number) => boolean, x: number, y: number): Facing => (["N", "E", "S", "W"] as const).find((f) => ok(x + FACING_VEC[f][0], y + FACING_VEC[f][1])) ?? "N";
    if (this.mode === "overworld") {
      const here = this.world.tile(this.player.tx, this.player.ty).biome;
      const spot = pickGateSpot(this.world, rng, here);
      return spot ? { x: spot.x, y: spot.y, facing: facingAt((x, y) => isTileWalkable(this.world.tile(x, y)), spot.x, spot.y) } : null;
    }
    const rt = this.interior;
    if (!rt?.campaign) return null;
    const model = rt.campaign.model;
    const abs = model.toAbsolute(this.player.tx, this.player.ty);
    const here = model.blockDef(abs.x, abs.y)?.id;
    const { tx, ty } = this.player;
    const spots = model
      .entries()
      .filter(([x, y]) => model.isEnterable(x, y) && model.blockDef(x, y)?.family === "outside" && model.blockDef(x, y)?.id !== here)
      .map(([x, y]) => model.toLocal(x, y))
      .filter((l) => this.canEnter(l.x, l.y) && !this.enc.monsters.some((m) => m.hp > 0 && (m.x - l.x) ** 2 + (m.y - l.y) ** 2 <= (MONSTER_ACTION_RADIUS + 2) ** 2) && (l.x !== tx || l.y !== ty));
    const l = spots[rng.int(spots.length)];
    return l ? { x: l.x, y: l.y, facing: facingAt((x, y) => this.canEnter(x, y), l.x, l.y) } : null;
  }

  /** Brings the party to a place it lit a fire at (Lloyd's Beacon): the same ways in as loading a save. */
  private async travelTo(at: Place): Promise<void> {
    this.state.at = at;
    if (isCampaignPlace(at) && this.state.campaign) {
      await this.openCampaignMap(at.poiId.slice("campaign:".length), { x: at.x, y: at.y, rotation: { N: 0, E: 90, S: 180, W: 270 }[at.facing] });
      return;
    }
    if (at.mode === "interior") {
      const poi = this.world.poiById(at.poiId);
      if (poi) {
        await this.openInterior(poi, { x: at.x, y: at.y, facing: at.facing }, at.ret);
        return;
      }
    }
    const free = at.mode === "overworld" ? at : { ...this.world.startPosition() };
    await this.enterOverworld(free.x, free.y, free.facing as Facing);
  }

  /** The towns whose portal the party knows, as the entries of the portal list (the generated world and the campaign each keep their own record). */
  private portalOptions(exclude = ""): Option<string>[] {
    const camp = this.state.campaign;
    if (camp) {
      return Object.keys(camp.progress.portals)
        .slice(0, 12)
        .map((k) => ({ label: textOf(k), value: k }));
    }
    return [...this.state.opened]
      .filter((k) => k.startsWith(PORTAL_KEY) && k !== exclude)
      .map((k) => this.world.poiById(k.slice(PORTAL_KEY.length)))
      // the level of the town and, in the one town that has him, the quartermaster: "Loomhaven (L3, Quartermaster)", "Roomhaven (L3)"
      .flatMap((p) => (p ? [{ label: `${p.name} (L${p.tier}${hasQuartermaster(this.world, p) ? ", Quartermaster" : ""})`, value: p.id, tier: p.tier }] : []))
      // the highest level first (57th playtest, point 1), the towns of one level by name
      .sort((a, b) => b.tier - a.tier || a.label.localeCompare(b.label))
      .map(({ label, value }) => ({ label, value }));
  }

  /** Asks which town and goes there; the party appears next to that town's portal. */
  private async portalTravel(options: Option<string>[]): Promise<void> {
    this.player.locked = true;
    const choice = await this.ui.choose(TEXTS[412]!, "", options);
    this.player.locked = false;
    if (choice === null) return;
    const camp = this.state.campaign;
    if (camp) {
      const p = camp.progress.portals[choice];
      if (!p) return;
      this.audio.play(9041);
      await this.openCampaignMap(mapSlugOf(p.map), { x: p.x, y: p.y, rotation: p.rot });
      return;
    }
    const to = this.world.poiById(choice);
    if (!to) return;
    const map = generateInterior(this.world, to, 0);
    const arrival = portalStart(map, buildMapContent(this.world, to, map));
    this.audio.play(9041);
    await this.openInterior(to, arrival);
  }

  /**
   * The results of the spells the game carries out. Returns whether the cast costs a round of the monsters: spells that move the party
   * to another place (or let it rest) do not, the monsters of the old place are gone.
   */
  private async worldSpell(spellId: number, caster: Character, pick: SpellChoice, result: Extract<SpellResult, { kind: "world" }>): Promise<boolean> {
    const party = this.state.party;
    const { tx, ty } = this.player;
    const events: CombatEvent[] = [];
    switch (spellId) {
      case 13: {
        const reach = phaseReach(this.enc, tx, ty);
        const metal = reach.some((m) => isPhaseProof(m));
        const caught = phaseMonsters(this.enc, tx, ty);
        // the ones that were in the other dimension once before stay where they are, too
        const again = reach.filter((m) => !isPhaseProof(m) && !caught.includes(m)).length;
        this.audio.play(9041);
        this.ui.log(`${caught.length} monster${caught.length === 1 ? "" : "s"} slip out of this world for ${PHASE_TURNS} turns.`, "good");
        // the robots stay where they are
        if (metal) this.ui.log(PHASE_ROBOT_TEXT, "info");
        if (again > 0) this.ui.log(PHASE_USED_TEXT, "info");
        return true;
      }
      case 22: {
        events.push(...pullMonsters(this.gridView(), this.enc, tx, ty));
        this.audio.play(9029);
        this.ui.log(events.length ? "Gravity drags the monsters to the party." : "Nothing moves.", events.length ? "good" : "info");
        this.handleEvents(events);
        return true;
      }
      case 26: {
        const rows = identifyMonsters(this.enc, tx, ty);
        this.audio.play(9039);
        await this.ui.identifyReport(rows);
        return true;
      }
      case 32: {
        if (result.beacon === "set") {
          this.audio.play(9039);
          this.ui.log(`${caster.name} lights a fire here. ${caster.name} can come back to it with Lloyd's Beacon.`, "good");
          return true;
        }
        if (!result.place) return false;
        this.audio.play(9041);
        this.ui.log(`${caster.name} follows the beacon back to the fire.`, "good");
        await this.travelTo(result.place);
        return false;
      }
      case 42: {
        const spots = this.safeSpots();
        const spot = spots[this.combatRng().int(spots.length)];
        if (!spot) return true;
        const p = this.worldPos(spot.x, spot.y);
        this.player.place(spot.x, spot.y, this.player.facing, p.x, p.z);
        this.audio.play(9041);
        this.ui.log("Time bends, and the party stands where nothing can reach it.", "good");
        void this.onArrived(spot.x, spot.y);
        return false;
      }
      case 45: {
        const spot = this.gateSpot ?? this.pickGate();
        this.gateSpot = null;
        if (!spot) return true;
        this.audio.play(9041);
        this.ui.log("The gate opens on another land.", "good");
        if (this.mode === "overworld") await this.enterOverworld(spot.x, spot.y, spot.facing);
        else {
          const p = this.worldPos(spot.x, spot.y);
          this.player.place(spot.x, spot.y, spot.facing, p.x, p.z);
          void this.onArrived(spot.x, spot.y);
        }
        return false;
      }
      case 47:
        if (!this.moveAhead([pick.distance ?? 0])) this.ui.log("There is no room to teleport there.", "bad");
        return false;
      case 62:
        // Etherealise: one field is skipped, doors and brittle walls included (the party passes through them like a shadow)
        if (!this.moveAhead([2], "ghost")) this.ui.log("There is no room beyond.", "bad");
        else this.ui.log(`${caster.name} turns to mist, and the party slips through.`, "good");
        return false;
      case 52: {
        // Super Shelter: the party rests as in camp, but the shelter holds: the monsters of the camp radius gather round it without a blow (57th playtest, point 3),
        // and the party wakes with the first action (no monster's turn follows, `worldSpell` returns false)
        if (party.food <= 0) {
          this.ui.log("No food available. The party cannot rest!", "bad");
          return false;
        }
        this.busy = true;
        try {
          const hunters = monstersReaching(this.gridView(), this.enc, tx, ty, CAMP_RADIUS);
          if (hunters.length > 0) {
            this.ui.log("Monsters gather round the shelter, but cannot get in.", "info");
            for (let turn = 0; turn < CAMP_TURNS; turn++) {
              const moved = monsterTurn(party, this.gridView(), this.enc, tx, ty, this.combatRng(), CAMP_RADIUS, true);
              this.handleEvents(moved);
              updateBattleMode(this.enc, tx, ty, this.gridView());
              this.refresh();
              if (!moved.some((e) => e.type === "monster_move")) break;
              await new Promise((r) => setTimeout(r, 220));
            }
          }
        } finally {
          this.busy = false;
        }
        const r = rest(party);
        if (!r.ok) {
          this.ui.log("No food available. The party cannot rest!", "bad");
          return false;
        }
        this.audio.play(9030);
        // the night in the shelter counts like a night in camp: the monsters that regenerate are whole again
        restoreRegenerators(this.enc, tx, ty, MONSTER_ACTION_RADIUS, true);
        this.ui.log("A shelter of magic closes round the party, which rests and recovers.", "good");
        this.logConditions(r.conditions ?? []);
        this.save("auto");
        return false;
      }
      case 66:
        await this.portalTravel(this.portalOptions());
        return false;
      default:
        void pick;
        return true;
    }
  }

  /** Pandora's box: gold, an item, a monster. */
  private pandora(outcome: PandoraOutcome): void {
    const party = this.state.party;
    switch (outcome.type) {
      case "gold":
        gainGold(party, outcome.amount);
        this.audio.play(9020);
        this.ui.log(`Gold pours out of the rift: ${thousands(outcome.amount)}.`, "loot");
        break;
      case "item": {
        this.audio.play(9018);
        if (giveItem(party, outcome.item)) this.ui.log(`Out of the rift falls ${outcome.item.name.trim()}.`, "loot");
        else {
          this.audio.play(9005);
          this.dropLoot(this.player.tx, this.player.ty, 0, [outcome.item]);
          this.ui.log(`Out of the rift falls ${outcome.item.name.trim()}, and it lies at your feet: the backpacks are full.`, "loot");
        }
        break;
      }
      case "monster": {
        const { tx, ty, facing } = this.player;
        const [dx, dy] = FACING_VEC[facing];
        const view = this.gridView();
        const spot = [1, 2, 3].map((d) => ({ x: tx + dx * d, y: ty + dy * d })).find((c) => view.walkable(c.x, c.y) && !this.monsterAt(c.x, c.y));
        if (!spot) {
          this.ui.log("The rift closes before anything comes through.", "info");
          break;
        }
        const m = createMonster(`pandora:${this.state.steps}:${party.minutes}`, outcome.defId, spot.x, spot.y);
        this.enc.monsters.push(m);
        this.addMonsterView(m, APPEAR_SECONDS);
        this.audio.play(9044);
        this.ui.log(`${monsterById(outcome.defId).name} steps out of the rift!`, "bad");
        updateBattleMode(this.enc, tx, ty, view);
        break;
      }
    }
  }

  /** Combine, Duplication and Transform Ring: which items, then the change. The spell points are spent whatever is chosen (the spell sheet says so). */
  private async itemSpell(spellId: number, hero: number): Promise<void> {
    const c = this.state.party.characters[hero]!;
    const ui = this.ui;
    const cancelled = (why: string) => {
      this.audio.play(9040);
      ui.log(`${why} The spell is cancelled.`, "bad");
    };
    if (spellId === 55) {
      const groups = combineGroups(c);
      if (groups.length === 0) return cancelled(`${c.name} carries no three items of one kind and material.`);
      const picked = await pickFromBackpack(ui, c, { title: "Combine", text: "pick three items of the same kind and material.", allowed: groups.flatMap((g) => g.slots), count: 3, valid: (s) => canCombine(c, s), verb: "Combine" });
      if (!picked) return cancelled("Nothing was combined.");
      const made = combine(c, picked, this.combatRng());
      if (!made) return cancelled("That was no combination.");
      this.audio.play(9024);
      ui.log(`Three items melt into ${made.name.trim()}.`, "good");
    } else if (spellId === 58) {
      const slots = duplicableSlots(c);
      if (slots.length === 0) return cancelled(`${c.name} carries nothing to copy.`);
      const picked = await pickFromBackpack(ui, c, { title: "Duplication", text: `pick the item to copy. ${thousands(DUPLICATION_GOLD)} gold are sacrificed whatever happens, and the item may be lost.`, allowed: slots, count: 1, valid: () => true, verb: "Duplicate" });
      if (!picked) return cancelled("Nothing was copied.");
      const name = c.inventory[picked[0]!]!.name.trim();
      const r = duplicate(this.state.party, c, picked[0]!, this.combatRng());
      this.audio.play(r === "destroyed" || r === "no_gold" ? 9040 : 9024);
      ui.log(r === "no_gold" ? `Duplication needs ${thousands(DUPLICATION_GOLD)} gold.` : r === "duplicated" ? `${name} is copied.` : r === "destroyed" ? `${name} crumbles to dust.` : r === "no_room" ? `${name} would have been copied, but there is no room in the backpacks.` : "Nothing happens.", r === "duplicated" ? "good" : r === "nothing" ? "info" : "bad");
    } else {
      const slots = ringSlots(c);
      if (slots.length === 0) return cancelled(`${c.name} carries no ring.`);
      const picked = await pickFromBackpack(ui, c, { title: "Transform Ring", text: "pick the ring to change. It may be lost.", allowed: slots, count: 1, valid: () => true, verb: "Transform" });
      if (!picked) return cancelled("No ring was changed.");
      const r = transformRing(c, picked[0]!, this.combatRng());
      this.audio.play(r.result === "changed" ? 9024 : 9040);
      ui.log(r.result === "changed" ? `The ring becomes ${r.ring!.name.trim()}.` : "The ring shatters.", r.result === "changed" ? "good" : "bad");
    }
    recalcValues(c, this.state.party.talents, false, this.state.party.mascot);
  }

  /** Test helper: hero `who` casts `spellId` at once, without the menus (the spell must be known and paid for as in the game). */
  async debugCast(who: number, spellId: number): Promise<void> {
    await this.castSpells({ who, pick: { spellId } as SpellChoice });
  }

  private async castSpells(forced?: { who: number; pick: SpellChoice }): Promise<void> {
    if (this.busy || this.over || this.inFlight()) return;
    const party = this.state.party;
    const caster = this.enc.battleMode && this.enc.attacker !== null && canAct(party.characters[this.enc.attacker]!) ? this.enc.attacker : null;
    let who = forced ? forced.who : caster;
    let pick: SpellChoice | null = forced ? forced.pick : null;
    if (who === null) {
      const casters = party.characters.map((c, i) => ({ c, i })).filter(({ c }) => c.spells.length > 0 && canAct(c));
      if (casters.length === 0) {
        this.ui.log(party.characters.every((c) => c.mana <= 0) ? "Nobody in the party has magical abilities." : "Nobody can cast a spell right now.", "bad");
        return;
      }
      if (casters.length === 1) who = casters[0]!.i;
      else {
        const choice = await pickCaster(this.ui, party, casters.map(({ i }) => i), this.focusMonster() !== null, (id) => this.audio.play(id));
        if (choice === null) return;
        who = choice.who;
        if (choice.repeat) {
          pick = await askSpellDetails(this.ui, party, lastCastOf(party, who)?.spellId ?? 6);
          if (!pick) return;
        }
      }
    }
    this.busy = true;
    // the bottom entry of the menu repeats the last spell of this hero: in a fight only on their turn, and an attack spell needs a target in sight
    pick ??= await pickSpell(this.ui, party, who, quickCastOf(party, who, this.focusMonster() !== null, caster), (id) => this.audio.play(id));
    if (!pick) {
      this.busy = false;
      return;
    }
    // what cannot work now is refused before the spell points are spent
    const refusal = this.spellRefusal(pick.spellId, pick.beacon, pick.distance);
    if (refusal) {
      this.audio.play(9014);
      this.ui.log(refusal, "bad");
      this.busy = false;
      return;
    }
    noteCast(party, who, { spellId: pick.spellId, target: pick.target, element: pick.element });
    this.syncSurroundings();
    const result = castSpell(party, who, pick.spellId, this.combatRng(), { ...pick, here: this.locationNow(), town: this.inTown(), battle: this.enc.battleMode });
    const c = party.characters[who]!;
    // spells that carry the party off or let it rest do not give the monsters a round: they are left behind
    let round = result.kind !== "fizzle" && result.kind !== "attack" && result.kind !== "jump";
    switch (result.kind) {
      case "fizzle":
        this.audio.play(9040);
        this.ui.log(FIZZLE_TEXT[result.reason]?.(result.who ?? c.name) ?? `The spell fizzles (${result.reason.replace(/_/g, " ")}).`, "bad");
        break;
      case "attack": {
        // Meteor Shower, Elemental Storm, Prismatic Light and Dragon Breath hit every monster in the action radius, Star Burst every one within three tiles of the party: nothing to aim at
        // (6. 11. 2026, 48th playtest points 2 and 5)
        if (isAreaSpell(result.spellId)) {
          const { tx, ty } = this.player;
          const area = result.special as AreaSpell;
          // Meteor Shower and Elemental Storm hit what the party could see in every direction, Prismatic Light, Acid Spray and Dancing Sword what it sees ahead (bug_fix_79)
          const events = areaSpell(party, this.gridView(), this.enc, tx, ty, this.combatRng(), area, { damage: result.damage, type: result.type }, this.monsterSeen(area === "meteor_shower" || area === "holy_word"));
          // the sound of every element that falls (the storm throws all three)
          const elements = new Set(events.flatMap((e) => (e.type === "party_attack" && e.element ? [e.element] : [])));
          // (the swords of Dancing Sword whirr on their own, one for each monster: `launchPartyShots`)
          if (area !== "dancing_sword") for (const element of elements.size > 0 ? elements : [result.type]) this.audio.play(ATTACK_SOUND[element] ?? 9029);
          this.handleEvents(events, undefined, area);
          break;
        }
        const target = this.focusMonster();
        if (!target) break; // checked before the spell was paid for; only a monster that vanished in between gets here
        // Deadly Swarm has a sound of its own (bug_fix_83); Elemental Storm throws its three elements one after the other, the sounds with them
        if (result.spellId === 49) this.audio.play(SWARM_SOUND);
        else if (result.spellId === 75) ELEMENTAL_STORM_ELEMENTS.forEach((element, i) => this.later(STORM_SPOTS[i]!.delay, () => this.audio.play(ATTACK_SOUND[element] ?? 9029)));
        else this.audio.play(ATTACK_SOUND[result.type] ?? 9029);
        const magic = { damage: result.damage, type: result.type };
        const { tx, ty } = this.player;
        const events = result.special
          ? specialSpell(party, this.gridView(), this.enc, tx, ty, this.combatRng(), result.special, target.uid, magic)
          : result.penetrate
            ? spellInLine(party, this.gridView(), this.enc, tx, ty, this.combatRng(), target.uid, magic, result.undead)
            : partyAttack(party, this.gridView(), this.enc, tx, ty, this.combatRng(), { kind: "magic", targetUid: target.uid, magic });
        // Cold Ray is a blue line of light from the party through the monsters it hits, like the lines of Prismatic Light (the user, 8. 11. 2026), not a flying bolt
        // Summon Snakes sends no bolt: a coil of snakes rises in front of every monster it hits (bug_fix_79); Fireball flies at its target and bursts on the monsters next to it
        this.handleEvents(events, SPELL_PROJECTILE[result.type] ?? "magic", undefined, result.spellId === 39 ? "line" : result.spellId === 37 ? "snakes" : result.spellId === 44 ? "splash" : result.spellId === 60 ? "moon" : result.spellId === 71 ? "sun" : result.spellId === 49 ? "swarm" : result.spellId === 75 ? "storm" : undefined);
        for (const healed of result.healed ?? []) this.ui.avatarEffect(healed.target, "cure_hp");
        if (result.healed?.length) this.ui.log("Moonlight washes over the party and heals it.", "good");
        break;
      }
      // the picture of the spell appears over the portrait of whoever it works on (the old Avatar.avatar_effect)
      case "heal":
        this.audio.play(9031);
        this.ui.avatarEffect(result.target, "cure_hp");
        this.ui.log(`${party.characters[result.target]!.name} is healed for ${result.amount}.`, "good");
        if (result.paid) this.ui.log(`${c.name} pays ${result.paid} hit points for it.`, "info");
        break;
      case "cure":
        this.audio.play(9031);
        for (const fx of cureEffects(result.removed)) this.ui.avatarEffect(result.target, fx);
        this.ui.log(result.removed.length ? `${party.characters[result.target]!.name} is cured of ${result.removed.join(", ")}.` : "It had no effect.", result.removed.length ? "good" : "info");
        break;
      case "awaken":
        this.audio.play(9031);
        for (const i of result.awakened) for (const fx of cureEffects(["Sleeping"])) this.ui.avatarEffect(i, fx);
        this.ui.log(result.awakened.length ? `${result.awakened.map((i) => party.characters[i]!.name).join(", ")} wake${result.awakened.length === 1 ? "s" : ""} up.` : "Nobody was asleep.", result.awakened.length ? "good" : "info");
        break;
      case "suppress":
        this.audio.play(9031);
        if (result.condition) for (const fx of cureEffects([result.condition])) this.ui.avatarEffect(result.target, fx);
        this.ui.log(result.condition ? `${party.characters[result.target]!.name}'s ${result.condition.toLowerCase()} is held back: the time left to find a cure is doubled.` : "It had no effect.", result.condition ? "good" : "info");
        break;
      case "revive":
        this.audio.play(9031);
        this.ui.avatarEffect(result.target, "cure_hp");
        this.ui.log(`${party.characters[result.target]!.name} returns to life.`, "good");
        if (result.endurance) this.ui.log(`${party.characters[result.target]!.name} comes back with one point of Endurance less, and ${c.name} feels older.`, "info");
        if (result.casterDied) this.ui.log(`${c.name} died of old age and can not be resurrected.`, "bad");
        this.checkOldAge();
        break;
      case "intervention":
        this.audio.play(9031);
        for (const i of result.healed) this.ui.avatarEffect(i, "cure_hp");
        this.ui.log(result.revived.length ? "Divine light lifts the fallen and heals the whole party." : "Divine light heals the whole party.", "good");
        this.ui.log(`${c.name} feels ${SPELL_AGING} years older.`, "info");
        if (result.casterDied) this.ui.log(`${c.name} died of old age and can not be resurrected.`, "bad");
        this.checkOldAge();
        break;
      case "bless":
        this.audio.play(9032);
        this.ui.log(`${party.characters[result.target]!.name} is blessed.`, "good");
        break;
      case "buff":
        this.audio.play(result.effect.kind === "light" ? 9035 : result.effect.kind === "protection" ? 9047 : 9039);
        // the protection covers the whole party, so the picture shows over every hero, not only over the caster (45th playtest, point 6)
        if (result.effect.kind === "protection" && result.effect.element) party.characters.forEach((_, i) => this.ui.avatarEffect(i, protectionEffect(result.effect.element!)));
        else if (result.effect.kind === "levitate") this.ui.avatarEffect(who, "gui_levitate");
        this.ui.log(BUFF_TEXT[result.effect.kind]?.(c.name, party.characters[result.effect.character ?? -1]?.name ?? "") ?? `${c.name} casts ${result.effect.kind.replace(/_/g, " ")}.`, "good");
        break;
      case "rift":
        this.audio.play(9041);
        this.ui.log(`${party.characters[result.target]!.name} steps out of the world for ${RIFT_TURNS} turns, or until the party moves.`, "good");
        break;
      case "food":
        this.audio.play(9039);
        this.ui.log("A ration of food appears in the party's hands.", "good");
        break;
      case "monster_effect": {
        const target = this.focusMonster();
        if (!target) break;
        const name = monsterById(target.defId).name;
        this.audio.play(9039);
        if (result.spellId === 31) this.ui.log(immobilize(target) ? `${name} cannot move for ${IMMOBILIZE_TURNS} turns.` : `${name} has been held once already: nothing happens.`, "info");
        else this.ui.log(makeClumsy(target) ? `${name} stumbles about: its attacks miss more often.` : `${name} is clumsy already.`, "info");
        break;
      }
      case "pandora":
        this.audio.play(9041);
        this.pandora(result.outcome);
        break;
      case "items":
        this.audio.play(9039);
        await this.itemSpell(result.spellId, result.target);
        break;
      case "world":
        round = await this.worldSpell(result.spellId, c, pick, result);
        break;
      case "jump":
        this.jump();
        break;
    }
    // every spell that worked and did not strike a monster costs a round (an attack spell has had its round already)
    if (round) {
      const { tx, ty } = this.player;
      this.handleEvents(spellRound(party, this.gridView(), this.enc, tx, ty, this.combatRng()));
      updateBattleMode(this.enc, tx, ty, this.gridView());
    } else if (result.kind === "attack") {
      // the spell may have killed the last monster beside the party: without this the party stayed in melee with nobody there and no step was allowed
      // (32nd playtest, point 12: a Fire Stalker killed with Star Burst)
      updateBattleMode(this.enc, this.player.tx, this.player.ty, this.gridView());
    }
    this.busy = false;
    this.refresh();
  }

  private async gameOver(): Promise<void> {
    if (this.over) return;
    this.over = true;
    this.audio.play(9023);
    this.audio.stopMusic();
    const choice = await this.ui.gameOver();
    const save = readSave(kindOfState(this.state), "auto");
    if (choice === "load" && save) await this.loadFromFile(save);
    else await this.start(this.world.seedText);
  }

  // ---------------------------------------------------------------- input and menus

  private onKey(e: KeyboardEvent): void {
    // the loading screen has the floor: a key pressed under it would turn the party or open a menu on a half-built map
    if (this.mode === "title" || this.ui.modalOpen || this.ui.loading.active || e.metaKey || e.altKey) return;
    const k = e.key;
    const player = this.player;
    const cmd = (dir: MoveDir) => {
      if (!this.busy) player.command({ type: "move", dir });
      e.preventDefault();
    };
    // Ctrl + arrow left / right sidesteps (the arrows alone turn); every other Ctrl combination stays with the browser
    if (e.ctrlKey) {
      if (k === "ArrowLeft") return cmd("left");
      if (k === "ArrowRight") return cmd("right");
      return;
    }
    // Escape is the menu and cannot be given to another action; everything else follows the key bindings of the options (`game/keybindings.ts`)
    if (k === MENU_KEY) {
      void this.menu();
      return;
    }
    switch (actionOf(this.settings.keys, k)) {
      case "forward": return cmd("forward");
      case "back": return cmd("back");
      case "left": return cmd("left");
      case "right": return cmd("right");
      case "turnLeft": player.command({ type: "turn", by: -1 }); e.preventDefault(); return;
      case "turnRight": player.command({ type: "turn", by: 1 }); e.preventDefault(); return;
      case "attack": e.preventDefault(); void this.attackFocus(); return;
      case "cast": void this.castSpells(); return;
      case "inventory": void this.openInventory(0); return;
      case "rest": void this.camp(); return;
      case "quests": void this.openQuestLog(); return;
      case "map": void this.openMap(); return;
      case "quicksave": e.preventDefault(); this.save("quick"); this.ui.toast("Quicksaved"); return;
      case "quickload": { e.preventDefault(); const q = readSave(kindOfState(this.state), "quick"); if (q) void this.loadFromFile(q); return; }
      case "hero1": void this.openInventory(0); return;
      case "hero2": void this.openInventory(1); return;
      case "hero3": void this.openInventory(2); return;
      case "hero4": void this.openInventory(3); return;
      case "mascot": void this.openInventory("mascot"); return;
      case "talents": void this.openInventory("perks"); return;
    }
  }

  private async onAction(a: "attack" | "cast" | "rest" | "map" | "menu" | "inventory"): Promise<void> {
    if (this.ui.modalOpen) return;
    if (a === "attack") await this.attackFocus();
    else if (a === "cast") await this.castSpells();
    else if (a === "rest") await this.camp();
    else if (a === "map") await this.openMap();
    else if (a === "menu") await this.menu();
    else await this.openInventory(0);
  }

  private async openInventory(view: CharacterView): Promise<void> {
    if (this.ui.modalOpen) return;
    this.audio.play(9006);
    await openInventory(this.ui, this.state.party, view, {
      changed: () => this.refresh(),
      mascots: () => this.state.campaign?.progress.mascots ?? this.state.party.mascots,
      log: (t, k) => this.ui.log(t, k ?? "info"),
      sound: (id) => this.audio.play(id),
      placeCrystal: () => this.placeCrystal(),
      useScroll: async (character, slot, item) => {
        const c = this.state.party.characters[character]!;
        const spell = item.spellId;
        if (!spell) return;
        // same rules as the guild and the old game: only the school of the hero's class, and only from the spell's level on
        const block = learnBlock(c, spell);
        if (block !== null) {
          const name = item.name.trim();
          this.audio.play(9014);
          this.ui.log(
            block === "known" ? `${c.name} already knows ${name}.` : block === "level" ? `${c.name} is too inexperienced for ${name} (level ${SPELLS[spell]!.level}).` : `A ${c.classType} cannot learn ${name}.`,
            block === "known" ? "info" : "bad",
          );
        } else {
          c.spells.push(spell);
          c.spells.sort((x, y) => x - y);
          c.inventory[slot] = null;
          this.passTime(ACTION_MINUTES);
          this.audio.play(9024);
          this.ui.log(`${c.name} learns ${item.name.trim()} from the scroll.`, "good");
        }
        this.refresh();
      },
    });
    this.refresh();
  }

  /**
   * Camping, as in the old `rest`: monsters that cannot reach the party do not matter. When some can, all but one of the heroes
   * are asleep and the monsters of the action radius and four tiles more (`CAMP_RADIUS`, 51st playtest, point 7: sleepers lure them) get up to `CAMP_TURNS` turns to arrive; if one stands next to the party by then, the camp is broken up
   * (and the sleepers stay asleep until they are hit, woken or twelve steps have passed). Otherwise the party rests eight hours.
   */
  private async camp(): Promise<void> {
    if (this.busy || this.over || this.inFlight()) return;
    const party = this.state.party;
    if (this.onWater()) {
      this.ui.log("The party cannot rest on water or lava.", "bad");
      return;
    }
    const { tx, ty } = this.player;
    const hunters = monstersReaching(this.gridView(), this.enc, tx, ty, CAMP_RADIUS);
    const warning = hunters.length > 0 ? " Monsters are about: they will find the camp, and most of the party will be asleep when they do." : "";
    if (!(await this.ui.confirm("Rest", `Camp for eight hours? The party eats one ration (${party.food} left).${warning}`, "Rest", "Not now"))) return;
    this.busy = true;
    try {
      if (hunters.length > 0 && !(await this.campAmbush())) return;
      const r = rest(party);
      if (!r.ok) {
        this.ui.log("No food available. The party cannot rest!", "bad");
        return;
      }
      this.audio.play(9030);
      // a night passed: the monsters that regenerate are whole again, wherever they stand
      restoreRegenerators(this.enc, this.player.tx, this.player.ty, MONSTER_ACTION_RADIUS, true);
      this.ui.log("The party rests and recovers.", "good");
      this.logConditions(r.conditions ?? []);
      this.save("auto");
    } finally {
      this.busy = false;
      this.refresh();
    }
  }

  /** The monsters come for the camp. Returns true when nobody reached it and the rest can go on. */
  private async campAmbush(): Promise<boolean> {
    const party = this.state.party;
    const rng = this.combatRng();
    const awake = party.characters.map((c, i) => i).filter((i) => canAct(party.characters[i]!));
    // everybody who can act but one, picked at random, falls asleep
    const keep = awake.length > 0 ? awake[rng.int(awake.length)]! : -1;
    for (const i of awake) if (i !== keep) addCondition(party.characters[i]!, "Sleeping", party.minutes);
    this.ui.log("The party is caught asleep!", "bad");
    this.refresh();
    const { tx, ty } = this.player;
    for (let turn = 0; turn < CAMP_TURNS; turn++) {
      const events = monsterTurn(party, this.gridView(), this.enc, tx, ty, this.combatRng(), CAMP_RADIUS);
      this.handleEvents(events);
      updateBattleMode(this.enc, tx, ty, this.gridView());
      this.refresh();
      if (this.over || events.some((e) => e.type === "defeat")) return false;
      if (this.enc.battleMode) {
        this.ui.log("Monsters have reached the camp!", "bad");
        return false;
      }
      await new Promise((r) => setTimeout(r, 220));
    }
    return true;
  }

  private async openMap(): Promise<void> {
    if (this.ui.modalOpen) return;
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 640;
    const interior = this.mode === "interior" && this.interior ? this.interior : null;
    // the picture can be zoomed and moved (a big outside map does not fit): the middle cell and the cells across; it opens on the party
    // the outside map shows the globe once: the middle stays inside the world, the party stands where the world puts it (the arrow jumps across the seam)
    const bounds = interior ? { width: interior.map.width, height: interior.map.height } : { width: this.world.width, height: this.world.height };
    const limits: ZoomLimits = { min: 11, max: Math.max(bounds.width, bounds.height) + 4 };
    const here = (): { x: number; y: number } => (interior ? { x: this.player.tx, y: this.player.ty } : { x: this.world.wrapX(this.player.tx), y: this.world.wrapY(this.player.ty) });
    // opens 25 cells across (the user's wish); zooming out is one wheel step away
    let view: MapViewport = { ...here(), cells: clampCells(MAP_OPEN_CELLS, limits) };
    // 42nd playtest, point 12: Wizard's Eye uncovers the minimap only; the big map is uncovered by walking, as ever (`eye` stays off here)
    // 53rd playtest, point 25: Detect Monster shows the monsters on the minimap only; the big map shows what the party sees
    const detect = false;
    const monsters = this.mappedMonsters(detect);
    // the game stands still while the map is open, so what the Crow sees is the same until it is closed
    const traps = this.trapsShown();
    const eye = false;
    const events = interior ? [] : this.overworldEvents();
    const crystals = interior ? this.crystalMarks() : new Map<string, string>();
    // only a party with the Cartographer talent has a map to read (35th playtest): the big map stays black, the minimap beside the cards is there for everybody. The campaign keeps its old rules.
    const blank = !this.state.campaign && !this.state.party.talents.includes("talent_cartographer");
    // 52nd playtest, point 8: the outside map zoomed far out is drawn from a picture of the whole world, made now in the background (the game stands still while the map is open)
    const overview = interior || blank ? null : makeOverview(this.world, this.state.explored, eye, this.minimapIcons);
    overview?.start();
    const draw = () => {
      if (blank) {
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "#0a0705";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = "#8a7a5a";
        ctx.font = "20px serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ["Nobody in the party knows how to draw a map.", "The cartographer of a town teaches it:", "the talent \"Cartographer\"."].forEach((line, i) => ctx.fillText(line, canvas.width / 2, canvas.height / 2 + (i - 1) * 30));
        return;
      }
      if (interior) {
        drawInteriorMap(canvas, interior.map, interior.content, this.state.explored, this.state.opened, this.player.tx, this.player.ty, this.player.facing, monsters, view.cells, traps, view, this.minimapIcons, eye, detect, crystals);
      } else {
        drawOverworldMap(canvas, this.world, this.state.explored, this.player.tx, this.player.ty, this.player.facing, monsters, view.cells, eye, view, this.minimapIcons, detect, events, overview);
      }
    };
    // the red rings of the search field lie on a canvas of their own over the map, so that moving and zooming only redraw the rings
    let drawMarks = (): void => undefined;
    const show = (next: MapViewport) => {
      if (next.x === view.x && next.y === view.y && next.cells === view.cells) return;
      view = next;
      draw();
      drawMarks();
    };
    draw();
    const legend = blank ? [] : interior ? interiorLegend(interior.map, interior.content, traps.size > 0, this.state.opened, eye, crystals.size > 0) : OVERWORLD_LEGEND;
    let removeKeys = () => undefined as void;
    await this.ui.panel((close, root) => {
      const tip = h("div", { class: "map-tip hud-hide" });
      // the map is scaled by the style sheet, so the pointer is turned into a cell through the size it is shown at
      const fractions = (e: MouseEvent | WheelEvent) => {
        const r = canvas.getBoundingClientRect();
        return { fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height, cellPx: r.width / view.cells };
      };
      let drag: { x: number; y: number } | null = null;
      canvas.addEventListener("mousemove", (e) => {
        const { fx, fy, cellPx } = fractions(e);
        if (drag) {
          // the map follows the pointer: whole cells at a time, and the pixels that did not make a cell are kept for the next move
          const mx = -Math.trunc((e.clientX - drag.x) / cellPx);
          const my = -Math.trunc((e.clientY - drag.y) / cellPx);
          if (mx !== 0 || my !== 0) {
            show(panBy(view, mx, my, bounds));
            drag = { x: drag.x - mx * cellPx, y: drag.y - my * cellPx };
          }
        }
        const { x: cx, y: cy } = cellAt(view, fx, fy);
        if (blank) {
          tip.classList.add("hud-hide");
          return;
        }
        // beyond the edge of the outside map there is nothing: the world is shown once
        if (!interior && (cx < 0 || cy < 0 || cx >= this.world.width || cy >= this.world.height)) {
          tip.classList.add("hud-hide");
          return;
        }
        const text = interior
          ? describeInteriorCell(interior.map, interior.content, this.state.explored, this.state.opened, cx, cy, monsters, traps, this.state.party.talents.includes("talent_perceptive"), eye, crystals)
          : describeOverworldTile(this.world, this.state.explored, cx, cy, monsters, events);
        const me = here();
        const atParty = cx === me.x && cy === me.y;
        tip.classList.toggle("hud-hide", !!drag || (!text && !atParty));
        if (drag || (!text && !atParty)) return;
        tip.textContent = `${atParty ? "You are here" : text}  (${cx}, ${cy})`;
        // a cave or dungeon whose end room the party has reached gets a green tick after its position (35th playtest)
        const placeId = interior ? null : this.world.tile(cx, cy).poiId;
        // (62nd playtest, point 4: a pyramid gets it once the party has done what its section of the spaceship asks for)
        if (placeId && (this.state.opened.has(reachedFlag(placeId)) || this.pyramidDone(placeId))) tip.append(h("span", { class: "map-tick", text: " ✔", style: "color:#6fdc6f;font-weight:bold" }));
        const box = root.getBoundingClientRect();
        // flush with the game's pointer: left edge at the right edge of the arrow, top edge at its highest point
        const beside = tooltipBesidePointer();
        tip.style.left = `${e.clientX - box.left + beside.dx}px`;
        tip.style.top = `${e.clientY - box.top + beside.dy}px`;
      });
      canvas.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        drag = { x: e.clientX, y: e.clientY };
        canvas.style.cursor = "grabbing";
        e.preventDefault();
      });
      const release = () => {
        drag = null;
        canvas.style.cursor = "grab";
      };
      window.addEventListener("mouseup", release);
      canvas.addEventListener("mouseleave", () => tip.classList.add("hud-hide"));
      // the wheel zooms around the pointer; the page behind must not scroll
      canvas.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          const { fx, fy } = fractions(e);
          show(zoomStep(view, e.deltaY < 0 ? 1 : -1, limits, fx, fy));
        },
        { passive: false },
      );
      const step = () => Math.max(1, Math.round(view.cells / 10));
      const onKey = (e: KeyboardEvent) => {
        // typing in the search field is not a command for the map (c, f, + and - are letters there)
        if (e.target instanceof HTMLInputElement) return;
        const k = e.key;
        const pan: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        if (pan[k]) show(panBy(view, pan[k]![0] * step(), pan[k]![1] * step(), bounds));
        else if (k === "+" || k === "=") show(zoomStep(view, 1, limits));
        else if (k === "-" || k === "_") show(zoomStep(view, -1, limits));
        else if (k === "c" || k === "C" || k === "Home") show(centreOn(view, here().x, here().y));
        else if (k === "f" || k === "F") show(fitMap(bounds.width, bounds.height, limits));
        else return;
        e.preventDefault();
        e.stopPropagation();
      };
      window.addEventListener("keydown", onKey, true);
      removeKeys = () => {
        window.removeEventListener("keydown", onKey, true);
        window.removeEventListener("mouseup", release);
      };
      canvas.style.cssText = "display:block;border:2px solid var(--gold-dim);border-radius:6px;image-rendering:pixelated;cursor:grab";
      root.classList.add("map-panel");
      const tool = (text: string, title: string, onclick: () => void) => h("button", { class: "btn", text, title, onclick });

      // the outside map has a search field: from the third letter on every place the party knows whose name contains the text gets a red ring (not on an inside map, which has no names)
      const marks = h("canvas", { class: "map-marks" }) as HTMLCanvasElement;
      marks.width = canvas.width;
      marks.height = canvas.height;
      const searchBox = h("input", { type: "text", class: "map-search", placeholder: "Search places", title: `Marks every place you know whose name contains the text (from ${SEARCH_MIN_LETTERS} letters)` }) as HTMLInputElement;
      searchBox.maxLength = 40;
      searchBox.spellcheck = false;
      searchBox.autocomplete = "off";
      const found = h("span", { class: "map-found" });
      const refreshMarks = () => {
        const places = searchPlaces(this.world, searchBox.value, (p) => placeSeen(p, (x, y) => this.state.explored.hasOverworld(x, y)));
        drawSearchMarks(marks.getContext("2d")!, marks.width, view, places);
        found.textContent = searchTerm(searchBox.value) === null ? "" : places.length === 0 ? "none found" : `${places.length} found`;
      };
      if (!interior && !blank) {
        drawMarks = refreshMarks;
        // every key changes the rings; the keys of the game (I, J, M ...) must not fire while typing, Escape still closes the map
        searchBox.addEventListener("input", refreshMarks);
        searchBox.addEventListener("keydown", (e) => {
          if (e.key !== "Escape") e.stopPropagation();
        });
      }
      const clearSearch = () => {
        searchBox.value = "";
        refreshMarks();
        searchBox.focus();
      };
      root.append(
        h("button", { class: "btn close", text: "Close (Esc)", onclick: close }),
        h("h2", { text: interior ? interior.poi.name : "The wide world" }),
        h(
          "div",
          { class: "map-tools" },
          tool("+", "Zoom in (+ or the wheel)", () => show(zoomStep(view, 1, limits))),
          tool("−", "Zoom out (- or the wheel)", () => show(zoomStep(view, -1, limits))),
          tool("Whole map", "Show the whole map (F)", () => show(fitMap(bounds.width, bounds.height, limits))),
          tool("My position", "Centre the map on the party (C)", () => show(centreOn(view, here().x, here().y))),
          ...(interior || blank ? [] : [h("div", { class: "map-search-box" }, found, searchBox, tool("Clear", "Delete the text and with it all the rings", clearSearch))]),
        ),
        h(
          "div",
          { class: "map-body" },
          h("div", { class: "map-stage" }, canvas, marks),
          h(
            "div",
            { class: "legend" },
            h("div", { class: "legend-head", text: "Legend" }),
            ...legend.map((e) => {
              // the picture of the old game's symbol where the sheet is there, else the colour
              const icons = this.minimapIcons;
              const picture = icons && e.icon ? `background:url(${icons.legendIcon(e.icon)}) center / cover` : `background:${e.color}`;
              return h("div", { class: "legend-row" }, h("i", { style: picture }), h("span", { text: e.label }));
            }),
            h("div", { class: "small", text: "Move the pointer over the map to see what a spot holds. Drag to move the map, wheel or + and - to zoom, arrow keys to move, C to come back." }),
          ),
        ),
        tip,
      );
    });
    removeKeys();
    overview?.stop();
  }

  private async menu(): Promise<void> {
    if (this.ui.modalOpen) return;
    for (;;) {
      const choice = await this.ui.choose("Menu", this.state.campaign ? "The campaign of the hand-built maps." : `World seed: ${this.state.seed}`, [
        { label: "Resume", value: "resume" },
        { label: "Save game", value: "save" },
        { label: "Load game", value: "load" },
        ...(this.state.campaign ? [] : [{ label: "Copy seed", value: "link" }]),
        { label: "Options", value: "options" },
        ...(DEBUG_MENU ? [{ label: "Debug", value: "debug" }] : []),
        { label: "Back to title", value: "title" },
      ]);
      if (choice === "debug") {
        // some cheats (Reveal map) are for looking at the game: they close the whole menu
        if (await this.debugMenu()) return;
        continue;
      }
      if (choice === "options") {
        // Back from the options returns here; Apply with a change of models reloads the page, which ends the menu
        if (await this.optionsMenu()) return;
        continue;
      }
      if (choice === "save") {
        if (!(await this.saveMenu())) continue; // Back from the save list returns to the menu
      } else if (choice === "load") {
        await this.loadMenu();
      } else if (choice === "link") {
        // only the name of the seed goes to the clipboard (the address of the page is no link in the installed game)
        if (await copyText(this.state.seed)) this.ui.toast("Seed copied");
        else this.ui.log(`World seed: ${this.state.seed}`, "info");
      } else if (choice === "title") {
        this.save("auto");
        await this.start(this.state.seed);
      }
      return;
    }
  }

  /** Esc > Debug (`game/debug.ts`, switched off with `DEBUG_MENU`): cheats for testing. Stays open so that several can be used in a row; true when a cheat asked for the menu to close. */
  private async debugMenu(): Promise<boolean> {
    const party = this.state.party;
    for (;;) {
      const choice = await this.ui.choose("Debug", "Cheats for testing. God mode ends with the game, the rest stays.", [
        { label: `God mode: ${cheats.god ? "on" : "off"}`, value: "god", note: "no damage, endless food" },
        { label: `+${DEBUG_LEVELS} Levels`, value: "levels", note: "each hero, with attributes and resistances" },
        { label: "+100k Gold", value: "gold", note: "for the party" },
        { label: "All spells", value: "spells", note: "of each hero's school" },
        { label: "All talents", value: "talents", note: "for each hero" },
        { label: "All keys & key cards", value: "keys", note: "nine keys, five key cards and the black one" },
        { label: "Reveal map", value: "map", note: this.mode === "overworld" ? (this.state.campaign ? "150 tiles around" : "the whole world") : "this level" },
        { label: "Identify", value: "identify", note: this.mode === "overworld" ? "the nearest place" : "this place" },
        ...(this.state.campaign ? [] : [{ label: "Teleport to Level", value: "teleport", note: "any town, cave, dungeon or castle" }]),
        { label: "Export saves", value: "export", note: "all slots and this game, as one file" },
        { label: "Import saves", value: "import", note: "from such a file or a single save" },
      ]);
      if (!choice) return false;
      this.audio.play(9001); // menu-selection, like every other menu click
      // every cheat (all but looking at a place and moving saves around) takes the achievements of this game: it is no game played any more
      if (choice !== "identify" && choice !== "export" && choice !== "import" && !(choice === "god" && cheats.god)) this.markCheated();
      switch (choice) {
        case "god":
          setGodMode(party, !cheats.god);
          this.ui.toast(`God mode ${cheats.god ? "on" : "off"}`);
          break;
        case "levels":
          debugLevels(party);
          this.ui.toast(`+${DEBUG_LEVELS} levels, attributes and resistances for each hero`);
          break;
        case "gold":
          debugGold(party);
          this.ui.toast(`+${thousands(DEBUG_GOLD)} gold`);
          break;
        case "spells":
          this.ui.toast(`${debugAllSpells(party)} spells learnt`);
          break;
        case "talents":
          this.ui.toast(`${debugAllTalents(party)} talents added`);
          break;
        case "keys":
          this.ui.toast(`${debugAllKeys(party)} keys and key cards added`);
          this.refresh();
          break;
        case "map":
          this.revealMap();
          this.ui.toast("Map revealed");
          this.refresh();
          return true;
        case "identify":
          await this.identifyPlace();
          break;
        case "teleport":
          if (await this.teleportToLevel()) return true;
          break;
        case "export":
          this.exportSavesToFile();
          break;
        case "import":
          await this.importSavesFromFile();
          break;
      }
      this.refresh();
    }
  }

  /** Debug: the saves of this browser in one file (the game being played goes into the auto slot first), so that they can be looked at elsewhere. */
  private exportSavesToFile(): void {
    this.save("auto");
    const bundle = exportSaves();
    if (bundle.saves.length === 0) {
      this.ui.toast("There is no save to export");
      return;
    }
    downloadText(`mm3-saves-${bundle.exportedAt.slice(0, 19).replace(/[:T]/g, "-")}.json`, JSON.stringify(bundle));
    this.ui.toast(`${bundle.saves.length} save${bundle.saves.length === 1 ? "" : "s"} exported`);
  }

  /** Debug: picks a file with saves (an export, or a single save) and writes them into their slots; "Load game" then opens them. */
  private async importSavesFromFile(): Promise<void> {
    const file = await pickTextFile();
    if (!file) return;
    const result = importSaves(file.text);
    if (result.written.length > 0) this.ui.toast(`${result.written.length} save${result.written.length === 1 ? "" : "s"} imported: ${result.written.join(", ")}. Use Load game to play one.`);
    if (result.skipped.length > 0) await this.ui.message(`Left out:\n${result.skipped.join("\n")}`, "Import saves");
  }

  /** Debug: a list of every place of the world with its level; the party appears at the entrance of the one picked, whatever key it asks for. True when the party went. */
  private async teleportToLevel(): Promise<boolean> {
    // the showcase comes first: a dark hall with every monster, person and object of the game (`interiors/showcase.ts`)
    const options: Option<string>[] = [
      { label: "Showcase: all monsters and objects", value: SHOWCASE_ID, note: "Dungeon" },
      // (a pyramid names the section of the spaceship it leads to: "Pyramid: Name (Bridge)")
      ...teleportTargets(this.world.allPois()).map(({ poi, kind }) => {
        const ref = this.world.dungeonRef(poi.id);
        const section = kind === "Pyramid" ? ref?.section : undefined;
        // the quest and the layout of the place behind its name, for whoever looks for one of them: "(quest_8, dungeon_1)"
        const plan = ref ? ` (${ref.quest}, ${ref.layout})` : "";
        return { label: `${kind}: ${poi.name}${plan}${section !== undefined ? ` (${SECTION_NAMES[section] ?? `section ${section}`})` : ""}`, value: poi.id, note: `Level ${poi.tier}` };
      }),
    ];
    const id = await this.ui.choose("Teleport to Level", "The party appears at the entrance. Keys and key cards are not needed.", options);
    const poi = id === null ? null : this.world.poiById(id);
    if (!poi) return false;
    this.audio.play(9041);
    // the showcase is no place of the world: the way out leads back to where the party stood
    const at = this.state.at;
    await this.openInterior(poi, undefined, poi.id === SHOWCASE_ID ? (at.mode === "interior" ? at.ret : { x: at.x, y: at.y, facing: at.facing }) : undefined);
    return true;
  }

  /** Debug: what the generator knows about the place the party is in, or about the closest one in the open country (`game/identify.ts`). */
  private async identifyPlace(): Promise<void> {
    let poi: Poi | null = null;
    if (this.mode === "interior" && this.interior) {
      poi = this.interior.campaign ? null : this.interior.poi;
      if (!poi) {
        await this.ui.message(`${this.interior.map.theme.id}\nA map of the campaign: its quests are the old game's own.`, this.interior.poi.name);
        return;
      }
    } else if (this.mode === "overworld") {
      const { tx, ty } = this.player;
      let best = Infinity;
      for (const p of this.world.poisInRect(tx - IDENTIFY_RADIUS, ty - IDENTIFY_RADIUS, tx + IDENTIFY_RADIUS, ty + IDENTIFY_RADIUS)) {
        const d = Math.max(Math.abs(p.x - tx), Math.abs(p.y - ty));
        if (d < best) {
          best = d;
          poi = p;
        }
      }
    }
    if (!poi) {
      this.ui.toast(`No place within ${IDENTIFY_RADIUS} tiles`);
      return;
    }
    // the brittle walls are in the content of the map: the party's own while it stands inside, else the map is generated once more (it is a pure function of the seed)
    let actions: readonly ActionInstance[];
    if (this.mode === "interior" && this.interior && this.interior.poi.id === poi.id) actions = this.interior.content.actions;
    else {
      const map = generateInterior(this.world, poi, 0);
      actions = buildMapContent(this.world, poi, map).actions;
    }
    const secrets = actions.filter((a) => a.kind === "breakable_wall").map((a) => ({ x: a.x, y: a.y, broken: this.state.broken.has(a.uid) }));
    const [title = "", ...rest] = identifyLines(poi, planDungeon(this.world, poi), this.world.castleSpellsOf(poi.id), secrets, actions);
    await this.ui.message(rest.join("\n"), title);
  }

  /** Marks the whole level as explored: the whole globe of a generated world (the huge one is wider than a square of `REVEAL_RADIUS` tiles), the square around the party in the campaign. */
  private revealMap(): void {
    const ex = this.state.explored;
    if (this.mode === "interior" && this.interior) {
      const { map } = this.interior;
      const key = `in:${map.key}`;
      const size = map.width * map.height;
      for (let i = 0; i < size; i++) ex.mark(key, i, size);
    } else {
      if (this.state.campaign) {
        const { tx, ty } = this.player;
        for (let y = ty - REVEAL_RADIUS; y <= ty + REVEAL_RADIUS; y++) for (let x = tx - REVEAL_RADIUS; x <= tx + REVEAL_RADIUS; x++) ex.markOverworld(x, y);
      } else {
        const { w, h } = spanOf(this.state.size);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) ex.markOverworld(x, y);
      }
    }
    this.minimapDirty = true;
  }

  /**
   * The options: Controls, Graphics and Sound, each a window of its own with Back and Apply. Apply puts what was changed in that window into effect at once (the draft
   * is dropped by Back); the page is reloaded only for a new texture quality, because the renderers keep their textures for the whole session. Returns true when the
   * page reloads and the menu has nothing to return to.
   */
  private async optionsMenu(): Promise<boolean> {
    for (;;) {
      const choice = await this.ui.choose<"controls" | "graphics" | "sound">("Options", "", [
        { label: "Controls", value: "controls" },
        { label: "Graphics", value: "graphics" },
        { label: "Sound", value: "sound" },
      ]);
      if (!choice) return false;
      const reloads = choice === "controls" ? await this.controlsOptions() : choice === "graphics" ? await this.graphicsOptions() : await this.soundOptions();
      if (reloads) return true;
    }
  }

  /** The settings as the options window starts with them: the view distance is the one in use, which a `?view=` in the address may have set. */
  private optionsDraft(): Settings {
    // (the version in use may come from a `?pack=` in the address, not from the stored choice)
    return { ...this.settings, viewDistance: this.viewDistance, pack: activePackId() };
  }

  private async controlsOptions(): Promise<boolean> {
    const draft = this.optionsDraft();
    const onOff = (v: boolean) => (v ? "on" : "off");
    const picked = await this.ui.settingsPanel("Controls", [
      {
        type: "toggle",
        // the saves of the two versions are not compatible (Fantastic Islands has monsters Classic does not know), so each keeps its own and a change reloads the game
        label: () => `Version: ${PACKS[draft.pack].name}${draft.pack === activePackId() ? "" : " (the game reloads)"}`,
        flip: () => (draft.pack = PACK_IDS[(PACK_IDS.indexOf(draft.pack) + 1) % PACK_IDS.length]!),
      },
      {
        type: "button",
        label: () => "Key bindings",
        press: () =>
          // Apply on the key page takes the whole draft of Controls into effect at once, as the Apply of the Controls window does
          this.ui.keyBindings(
            () => draft.keys,
            (action, slot, key) => {
              const result = assignKey(draft.keys, action, slot, key);
              draft.keys = result.bindings;
              return result.stolenFrom ? `The key was taken from "${GAME_ACTIONS.find((a) => a.id === result.stolenFrom)!.label}".` : "";
            },
            () => (draft.keys = defaultKeys()),
          ),
      },
      { type: "toggle", label: () => `Fade out cursor, if unused: ${onOff(draft.fadeCursor)}`, flip: () => (draft.fadeCursor = !draft.fadeCursor) },
      { type: "toggle", label: () => `Show action keys in GUI: ${onOff(draft.showKeys)}`, flip: () => (draft.showKeys = !draft.showKeys) },
      { type: "toggle", label: () => `Range attack targets: ${draft.rangeTarget}`, flip: () => (draft.rangeTarget = RANGE_TARGETS[(RANGE_TARGETS.indexOf(draft.rangeTarget) + 1) % RANGE_TARGETS.length]!) },
      { type: "toggle", label: () => `Wait for death animation: ${onOff(draft.waitForDeath)}`, flip: () => (draft.waitForDeath = !draft.waitForDeath) },
    ]);
    return picked === "apply" ? this.applyOptions(draft) : false;
  }

  /** The quality slider sets five switches at once and follows them: a mix that is no preset is "Custom" (`game/quality.ts`). */
  private async graphicsOptions(): Promise<boolean> {
    const draft = this.optionsDraft();
    const onOff = (v: boolean) => (v ? "on" : "off");
    const picked = await this.ui.settingsPanel("Graphics", [
      {
        type: "slider",
        label: () => `Quality: ${QUALITY_NAMES[qualityOf(draft)]}`,
        min: 0,
        max: QUALITY_LEVELS.length - 1,
        value: () => QUALITY_LEVELS.indexOf(qualityOf(draft)),
        set: (v) => Object.assign(draft, applyQuality(QUALITY_LEVELS[v] ?? "custom", draft)),
        ticks: QUALITY_LEVELS.map((l) => QUALITY_NAMES[l]),
      },
      { type: "toggle", label: () => `Environment: ${ENVIRONMENT_NAMES[draft.environment]}`, flip: () => (draft.environment = ENVIRONMENTS[(ENVIRONMENTS.indexOf(draft.environment) + 1) % ENVIRONMENTS.length]!) },
      { type: "toggle", label: () => `Textures: ${draft.textureQuality}`, flip: () => (draft.textureQuality = draft.textureQuality === "high" ? "normal" : "high") },
      { type: "toggle", label: () => `Distance: ${VIEW_NAMES[draft.viewDistance]}`, flip: () => (draft.viewDistance = VIEW_DISTANCES[(VIEW_DISTANCES.indexOf(draft.viewDistance) + 1) % VIEW_DISTANCES.length]!) },
      { type: "toggle", label: () => `Resolution: ${draft.resolution}`, flip: () => (draft.resolution = draft.resolution === "normal" ? "low" : "normal") },
      { type: "toggle", label: () => `Animated town scenes: ${onOff(draft.animatedTown)}`, flip: () => (draft.animatedTown = !draft.animatedTown) },
      { type: "toggle", label: () => `Effects: ${EFFECT_NAMES[draft.effects]}`, flip: () => (draft.effects = EFFECT_LEVELS[(EFFECT_LEVELS.indexOf(draft.effects) + 1) % EFFECT_LEVELS.length]!) },
      { type: "toggle", label: () => `Show FPS: ${onOff(draft.showFps)}`, flip: () => (draft.showFps = !draft.showFps) },
    ]);
    return picked === "apply" ? this.applyOptions(draft) : false;
  }

  /** The sliders run from nothing to twice the volume the game was made with: the middle is the default. */
  private async soundOptions(): Promise<boolean> {
    const draft = this.optionsDraft();
    const onOff = (v: boolean) => (v ? "on" : "off");
    const ticks = ["0", "Default", "Max"];
    const picked = await this.ui.settingsPanel("Sound", [
      { type: "toggle", label: () => `Music: ${onOff(draft.music)}`, flip: () => (draft.music = !draft.music) },
      { type: "slider", label: () => `Music volume: ${draft.musicVolume}`, min: 0, max: 100, step: 5, value: () => draft.musicVolume, set: (v) => (draft.musicVolume = v), ticks },
      { type: "toggle", label: () => `Sound effects: ${onOff(draft.sfx)}`, flip: () => (draft.sfx = !draft.sfx) },
      { type: "slider", label: () => `Sound volume: ${draft.sfxVolume}`, min: 0, max: 100, step: 5, value: () => draft.sfxVolume, set: (v) => (draft.sfxVolume = v), ticks },
    ]);
    return picked === "apply" ? this.applyOptions(draft) : false;
  }

  /** The names of the action keys on the buttons and in the tips (they follow the key bindings and the option "Show action keys in GUI"). */
  private showKeyHints(): void {
    const k = this.settings.keys;
    this.ui.setKeyHints({ attack: primaryKey(k, "attack"), cast: primaryKey(k, "cast"), inventory: primaryKey(k, "inventory"), rest: primaryKey(k, "rest"), map: primaryKey(k, "map"), menu: "Esc", quests: primaryKey(k, "quests") }, this.settings.showKeys);
  }

  /** Puts a draft of the options into effect and stores it. Everything applies on the spot except the texture quality, which reloads the page. */
  private async applyOptions(next: Settings): Promise<boolean> {
    const before = this.settings;
    // the view distance in the draft is the one in use, which a ?view= in the address may have set: only a changed choice is stored
    const viewChanged = next.viewDistance !== this.viewDistance;
    this.settings = { ...next, viewDistance: viewChanged ? next.viewDistance : before.viewDistance };

    if (next.environment !== before.environment) {
      // the models of the new environment for the map that is shown arrive first (they are only fetched when an environment wants them)
      if (this.mode === "interior") await this.props.ensure(this.staticInfo, this.interiorView.environmentKeys(next.environment));
      this.interiorView.setEnvironment(next.environment);
    }
    if (hasGroundModels(next.environment) !== hasGroundModels(before.environment)) {
      this.applyGround();
      // the caravans, huts and mascots stand a little higher on the 3D ground than on the flat one: draw them again
      this.caravanShown = "";
      this.hutShown = "";
      this.mascotShown = "";
      if (this.mode === "overworld") {
        // monsters and loot stand on the ground too: put them at the new height
        for (const m of this.enc.monsters) {
          const p = this.monsterWorld(m);
          this.monsters.place(m.uid, p.x, p.y, p.z);
        }
        this.renderLoot();
      }
      if (this.chunks && this.mode === "overworld") {
        this.chunks.rebuild();
        this.chunks.update(this.player.tx, this.player.ty);
        this.chunks.loadAll();
      }
    }
    if (viewChanged) {
      this.viewDistance = next.viewDistance;
      // a ?view= in the address would override the choice the next time
      const params = new URLSearchParams(location.search);
      if (params.has("view")) {
        params.delete("view");
        const query = params.toString();
        history.replaceState(null, "", `${location.pathname}${query ? `?${query}` : ""}`);
      }
      if (this.chunks) {
        this.chunks.setRadius(chunkRadius(next.viewDistance));
        if (this.mode === "overworld") this.chunks.update(this.player.tx, this.player.ty);
      }
      this.interiorView.setViewShare(VIEW_SHARE[next.viewDistance]);
      this.campaignView.setViewShare(VIEW_SHARE[next.viewDistance]);
    }
    if (next.resolution !== before.resolution) this.r.setResolution(next.resolution);
    setAnimatedTown(next.animatedTown);
    this.effects.setLevel(next.effects);
    // (the chunks carry the foam of the shore: it comes and goes with the effects)
    if ((before.effects === "off") !== (next.effects === "off") && this.chunks && this.mode === "overworld") {
      this.chunks.rebuild();
      this.chunks.update(this.player.tx, this.player.ty);
      this.chunks.loadAll();
    }
    setCursorFade(next.fadeCursor);
    if (!next.showFps) this.ui.setFps(null);
    this.audio.setMusicVolume(musicGain(next));
    this.audio.sfxVolume = sfxGain(next);
    if (next.sfx !== before.sfx && this.mode !== "title") this.updateAmbient();
    this.showKeyHints();
    writeSettings(this.settings);

    // another version has other files and other saves: it is a reload too, to the title of that version (the settings were stored above)
    if (next.pack !== activePackId()) return this.switchPack();
    // the textures stay in the cache for the whole session, so a new quality is a reload (the settings were stored above)
    if (next.textureQuality !== before.textureQuality) return this.reloadPage();
    this.ui.toast("Options applied");
    return false;
  }

  /**
   * The other version of the game: the game in progress is saved as the autosave of the version being left (its saves are not compatible with the other's), and the page reloads
   * to the title of the new one. Not marked as a continuation: the other version has its own saves, "Continue" there offers its own. A `?pack=` in the address would win over the choice.
   */
  private switchPack(): boolean {
    if (this.mode !== "title") this.save("auto");
    const params = new URLSearchParams(location.search);
    if (params.has("pack")) {
      params.delete("pack");
      const query = params.toString();
      history.replaceState(null, "", `${location.pathname}${query ? `?${query}` : ""}`);
    }
    location.reload();
    return true;
  }

  /** Saves the game, marks the reload as a continuation and reloads the page (after a change that the loaded textures cannot follow). */
  private reloadPage(): boolean {
    this.prepareReload();
    location.reload();
    return true;
  }

  /**
   * The page is about to be reloaded by someone else (the dev server saw a changed file, or came back after a restart: the 62nd playtest's game "just loaded again" in the middle of play):
   * the game is autosaved and the reload marked, so that the next load continues where it was instead of showing the title.
   */
  prepareReload(): void {
    if (this.mode === "title") return;
    this.save("auto");
    markResume(kindOfState(this.state));
  }

  /**
   * Lists the saves (the named ones, newest first, then the quicksave and the autosave) of the kinds of game that are offered (`LISTED_KINDS`),
   * the ones of the game being played first, and continues the chosen one. "Delete a save" at the end removes a named one.
   */
  private async loadMenu(): Promise<void> {
    const mine = kindOfState(this.state);
    for (;;) {
      const kinds = [...LISTED_KINDS].sort((a) => (a === mine ? -1 : 1));
      const named = kinds.flatMap((kind) => listNamedSaves(kind).map((entry) => ({ label: `${kindPrefix(kind)}${entry.name}`, value: { id: entry.id } as LoadPick, note: entry.note })));
      const slots = kinds.flatMap((kind) =>
        SAVE_SLOTS.map((slot) => {
          const file = readSave(kind, slot);
          return { label: `${kindPrefix(kind)}${SLOT_NAMES[slot]}`, value: { kind, slot } as LoadPick, note: file ? describeSave(file) : "empty", disabled: !file };
        }),
      );
      const options: Option<LoadPick | "delete">[] = [...named, ...slots, ...(named.length > 0 ? [{ label: "Delete a save…", value: "delete" as const, note: "remove one of your named saves", apart: true }] : [])];
      const pick = await this.ui.choose("Load game", "The game you are playing now is replaced. Save first if you want to keep it.", options);
      if (!pick) return;
      if (pick === "delete") {
        await this.deleteSaveMenu();
        continue;
      }
      const file = "id" in pick ? readNamedSave(pick.id) : readSave(pick.kind, pick.slot);
      if (file) await this.loadFromFile(file);
      else this.ui.toast("This save could not be read");
      return;
    }
  }

  /** "Save game": a new save (the player names it) or one of the existing ones replaced. True when a game was saved, false for Back. */
  private async saveMenu(): Promise<boolean> {
    if (this.mode === "title" || this.over || !this.state) return false;
    const kind = kindOfState(this.state);
    for (;;) {
      const saves = listNamedSaves(kind);
      const pick = await this.ui.choose("Save game", saves.length > 0 ? "Make a new save, or replace one of these." : "Make a new save.", [
        { label: "New save…", value: "new", note: "you name it" },
        ...saves.map((s, i) => ({ label: s.name, value: s.id, note: s.note, apart: i === 0 })),
      ]);
      if (pick === null) return false;
      let name: string;
      if (pick === "new") {
        const typed = await this.ui.prompt("What shall the save be called?", "Save game", { placeholder: "name of the save", ok: "Save", cancel: "Back", maxLength: MAX_SAVE_NAME });
        if (typed === null) continue;
        name = cleanSaveName(typed);
        if (name === "") {
          this.ui.toast("A save needs a name");
          continue;
        }
        // a name that exists is that save: it is replaced, but not without asking
        if (findNamedSave(name, kind) && !(await this.ui.confirm("Replace save", `A save called "${name}" exists. Replace it with the game you are playing now?`, "Replace", "Back"))) continue;
      } else {
        const entry = saves.find((s) => s.id === pick)!;
        if (!(await this.ui.confirm("Replace save", `Replace "${entry.name}" with the game you are playing now?`, "Replace", "Back"))) continue;
        name = entry.name;
      }
      if (this.saveNamed(name)) {
        this.save("auto");
        this.ui.toast(`Game saved: ${name}`);
        return true;
      }
      // 57th playtest, point 7: a save that did not go in must not look like one that did (the line in the log was easy to miss): say so, and stay in the list
      await this.ui.message("The game could not be saved: the storage of the browser is full. Delete a save you no longer need (Esc > Load game > Delete a save) and try again.", "Save game");
    }
  }

  /** Esc > Load game > Delete a save: lists the named saves, asks, removes. */
  private async deleteSaveMenu(): Promise<void> {
    const kinds = [...LISTED_KINDS];
    const entries = kinds.flatMap((kind) => listNamedSaves(kind).map((entry) => ({ label: `${kindPrefix(kind)}${entry.name}`, value: entry.id, note: entry.note })));
    const id = await this.ui.choose("Delete a save", "Which save shall be removed? This cannot be undone.", entries);
    if (id === null) return;
    const entry = listNamedSaves().find((s) => s.id === id);
    if (entry && (await this.ui.confirm("Delete save", `Delete "${entry.name}" for good?`, "Delete", "Back"))) {
      deleteNamedSave(id);
      this.ui.toast("Save deleted");
    }
  }

  /** The party's place and facing are brought up to date before a save is written: turning on the spot does not move the party. */
  private prepareSave(): void {
    const at = this.state.at;
    this.state.at = this.campaignLocation() ?? (this.mode === "interior" && at.mode === "interior" ? { ...at, x: this.player.tx, y: this.player.ty, facing: this.player.facing } : { mode: "overworld", x: this.player.tx, y: this.player.ty, facing: this.player.facing });
    this.stashCampaign();
  }

  save(slot: SaveSlot): void {
    if (this.mode === "title" || this.over || !this.state) return;
    this.prepareSave();
    const ok = writeSave(this.state, slot);
    this.lastAutosave = this.state.steps;
    if (!ok) this.ui.log("Could not save (browser storage unavailable).", "bad");
  }

  /** Writes the game under a name of the player's choice; false (and a note in the log) when the browser refuses. */
  private saveNamed(name: string): boolean {
    if (this.mode === "title" || this.over || !this.state) return false;
    this.prepareSave();
    const ok = writeNamedSave(this.state, name);
    if (!ok) this.ui.log("Could not save (browser storage unavailable or full).", "bad");
    return ok;
  }

  // ---------------------------------------------------------------- ambient sound

  /** A service window (inn, smithy, temple, ...) is open: the sounds of the street stay quiet. */
  private shopOpen = false;

  private setShopOpen(open: boolean): void {
    if (this.shopOpen === open) return;
    this.shopOpen = open;
    this.updateAmbient();
  }

  /**
   * Background sounds around the party. Campaign maps carry sound cells (`s` the sound, `sp` how far it carries); the closest
   * source of each sound counts and its volume falls off linearly to zero at that distance, as in the old `ambient_sound`
   * (which looked five cells around). The endless world has its fountains in the squares of the towns and its weather over
   * the country: birds by day, crickets by night, wind over snow, desert and mountains.
   */
  private updateAmbient(): void {
    const levels = new Map<number, number>();
    // inside a shop the fountain and the birds of the street are not heard (bug_fix_88)
    if (this.shopOpen) {
      this.audio.setAmbient(levels);
      return;
    }
    const add = (sound: number, distance: number, carries: number) => {
      const volume = Math.max(0, 1 - distance / Math.max(1, carries));
      if (volume > (levels.get(sound) ?? 0)) levels.set(sound, volume);
    };
    const rt = this.interior;
    if (this.mode === "interior" && rt?.campaign) {
      const model = rt.campaign.model;
      const here = model.toAbsolute(this.player.tx, this.player.ty);
      for (let dx = -5; dx < 5; dx++) {
        for (let dy = -5; dy < 5; dy++) {
          const cell = model.get(here.x + dx, here.y + dy);
          if (!cell?.s) continue;
          const distance = Math.hypot(dx, dy);
          if (distance > 5) continue;
          // a sound cell without a parameter carries 5 cells, one with 0 only one
          const carries = cell.sp === undefined || cell.sp === null || cell.sp === "" ? 5 : Number(cell.sp) || 1;
          add(Number(cell.s), distance, carries);
        }
      }
    } else if (this.mode === "interior" && rt) {
      for (const a of rt.content.actions) if (a.kind === "fountain" || (a.kind === "decor" && FOUNTAIN_ITEMS.includes(Number(a.params.item)))) add(1, Math.hypot(a.x - this.player.tx, a.y - this.player.ty), 5);
      // the engines of the spaceship hum everywhere inside it, in every section, as soon as they run (quest_7)
      if (rt.map.spaceship && this.state.opened.has(ENGINES_FLAG)) levels.set(ENGINE_HUM_SOUND, ENGINE_HUM_LEVEL);
    } else if (this.mode === "overworld") {
      const tile = this.world.tile(this.player.tx, this.player.ty);
      const night = isNight(this.state.party);
      if (tile.biome === BIOME.SNOW || tile.biome === BIOME.DESERT || tile.ground === GROUND.MOUNTAIN || tile.ground === GROUND.PASS) levels.set(5, 0.5);
      else if (tile.biome === BIOME.LAVA) levels.set(7, 0.3);
      else if (night || tile.biome === BIOME.SWAMP) levels.set(6, 0.5);
      else if (tile.biome !== BIOME.OCEAN) levels.set(2, 0.5);
    }
    this.audio.setAmbient(levels);
  }

  // ---------------------------------------------------------------- hud

  /**
   * The map shows what the party has seen: the cells at its feet, and in front of it, inside the cone of the screen, whatever no
   * wall hides (a wall that was seen is drawn, what lies behind it is not: a wall that can be broken must not give away the way
   * behind it). Turning on the spot reveals as well, see `frame`.
   */
  private markExplored(): void {
    const { tx, ty, facing } = this.player;
    const ex = this.state.explored;
    const view = this.gridView();
    const seen = visibleCells(view.opaque, tx, ty, facing, this.sightRadius());
    if (this.mode === "interior" && this.interior) {
      const { map } = this.interior;
      const key = `in:${map.key}`;
      for (const [x, y] of seen) {
        if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue;
        ex.mark(key, y * map.width + x, map.width * map.height);
      }
    } else {
      for (const [x, y] of seen) ex.markOverworld(x, y);
    }
    this.minimapDirty = true;
  }

  /** The short list beside the minimap: the campaign shows all its open quests, the generated world the first few (the whole log is one click or J away); the panel is there before the first one and says "none" (37th playtest, point 5). */
  private hudQuests(): HudInfo["quests"] {
    if (this.state.campaign) return { open: Object.keys(this.state.campaign.progress.quests.active).map(tidy), done: Object.keys(this.state.campaign.progress.quests.completed).length };
    const view = this.questLogView();
    // (the lines are cut short: the panel is narrow and sits above the buttons; the full text is in the log)
    const shown = view.open.slice(0, HUD_QUESTS).map((q) => (q.length > HUD_QUEST_CHARS ? `${q.slice(0, HUD_QUEST_CHARS - 1).trimEnd()}…` : q));
    return { open: view.open.length > shown.length ? [...shown, `... and ${view.open.length - shown.length} more (J)`] : shown, done: view.done.length };
  }

  /**
   * The name of the place the party stands in, for titles and pop-ups. Inside the spaceship it is the section (it changes at the airlocks), not the name of the
   * pyramid that opened it (6. 11. 2026: the pop-up on entering showed the pyramid's name).
   */
  private placeTitle(): string {
    const rt = this.interior;
    if (!rt) return "The wilds";
    return rt.map.spaceship ? (SECTION_NAMES[sectionAt(rt.map.spaceship, this.player.tx, this.player.ty)] ?? rt.poi.name) : rt.poi.name;
  }

  private hudInfo(): HudInfo {
    const rt = this.interior;
    const tile = this.mode === "overworld" ? this.world.tile(this.player.tx, this.player.ty) : null;
    return {
      place: this.placeTitle(),
      // (51st playtest, point 5: the landscape starts with a capital, "Meadow")
      sub: capitalise(rt?.campaign ? "campaign" : rt ? `${rt.map.theme.id.replace(/_/g, " ")} - level ${rt.poi.tier}` : `${tile ? OVERWORLD_THEMES[tile.biome === BIOME.OCEAN ? BIOME.MEADOW : tile.biome].id : ""}`),
      facing: this.player.facing,
      // the world is a globe: the position shown is the one on the map, not how far the party has walked past the seam
      x: this.mode === "overworld" ? this.world.wrapX(this.player.tx) : this.player.tx,
      y: this.mode === "overworld" ? this.world.wrapY(this.player.ty) : this.player.ty,
      battle: this.enc.battleMode,
      attacker: battleActor(this.state.party, this.enc),
      quests: this.hudQuests(),
      mascot: this.state.party.mascot,
      alarm: this.dangerNear(),
    };
  }

  /**
   * What makes the crow come alive: a monster within the action radius (the old `monster_action` switched its clip on for
   * exactly that) or a trap on the cell the party stands on or up to three ahead, which the crow gives away before the party
   * steps on it.
   */
  private dangerNear(): boolean {
    const { tx, ty, facing } = this.player;
    if (this.enc.monsters.some((m) => m.hp > 0 && Math.max(Math.abs(m.x - tx), Math.abs(m.y - ty)) <= MONSTER_ACTION_RADIUS)) return true;
    const rt = this.interior;
    if (this.mode !== "interior" || !rt) return false;
    const [dx, dy] = FACING_VEC[facing];
    for (let i = 0; i <= 3; i++) {
      const a = rt.actionAt.get(this.cellIndex(tx + dx * i, ty + dy * i));
      if (a && isTrapAction(a) && !isSpent(a, this.state.opened)) return true;
    }
    return false;
  }

  /** Wizard's Eye is on: the map shows everything for as long as it lasts, and its frame turns gold. */
  private eyeOn(): boolean {
    return !!this.state && hasEffect(this.state.party, "wizard_eye");
  }

  /**
   * The traps the maps mark (42nd playtest, point 3): a trap that has gone off, a visible one the party has had in view (a blade, a puddle of
   * acid or fire: `isVisibleTrap`, its cell is explored) and, with the Crow as the mascot, every trap. The maps draw only explored cells, so the Crow
   * alone marks the traps of the explored part; with Wizard's Eye on as well the minimap, which then shows the whole level, marks all of them.
   * Keys are `x,y`.
   */
  private trapsShown(): Set<string> {
    const out = new Set<string>();
    const rt = this.interior;
    if (this.mode !== "interior" || !rt) return out;
    const crow = this.state.party.mascot === "Crow";
    const key = `in:${rt.map.key}`;
    for (const a of rt.content.actions) {
      if (!isTrapAction(a)) continue;
      if (crow || this.state.opened.has(`${a.uid}@fired`) || (isVisibleTrap(a) && this.state.explored.has(key, a.y * rt.map.width + a.x))) out.add(`${a.x},${a.y}`);
    }
    return out;
  }

  /** Loads the sheets with the portraits of the heroes of the party (all their states); the ones that are cut already cost nothing. */
  private preloadPortraits(): Promise<void> {
    const avatars = this.state.party.characters.map((c) => c.avatar);
    this.portraitKey = avatars.join(",");
    return preloadPortraits(avatars);
  }

  private refresh(): void {
    if (this.mode === "title") return;
    // a new party (a hero swapped in the inn, a new game): its sheets load now, the portraits change to the ready pictures with the next update
    if (this.state.party.characters.map((c) => c.avatar).join(",") !== this.portraitKey) void this.preloadPortraits();
    if (cheats.god) maintainGod(this.state.party);
    // (a night at the inn and every other service pass through here; the notice shows once)
    this.checkOldAge();
    this.syncAchievements();
    this.ui.updateHud(this.state.party, this.hudInfo());
    this.syncMonsterEffects();
    this.syncCrystals();
    this.minimapDirty = true;
    if (!activeCharacters(this.state.party).length && !this.over) void this.gameOver();
  }

  /** Detect Monster is on: the maps show every monster, not only the ones on ground the party has seen. */
  private detectOn(): boolean {
    return !!this.state && hasEffect(this.state.party, "detect_monster");
  }

  /**
   * The monsters the maps may show (36th playtest): only the ones inside the viewing cone, where nothing hides them. Detect Monster lifts that (every monster of the level,
   * the maps then skip the ground check). Wizard's Eye does not: it uncovers the map and no monster (the spell sheet, 8. 11. 2026).
   */
  private mappedMonsters(detect = this.detectOn()): { x: number; y: number }[] {
    const alive = this.enc.monsters.filter((m) => m.hp > 0).map((m) => ({ x: m.x, y: m.y }));
    if (detect || alive.length === 0) return alive;
    const { tx, ty, facing } = this.player;
    const seen = new Set<string>();
    for (const [x, y] of visibleCells(this.gridView().opaque, tx, ty, facing, this.sightRadius())) seen.add(`${x},${y}`);
    if (this.mode === "interior") return alive.filter((m) => seen.has(`${m.x},${m.y}`));
    // outside the world wraps: a monster stands at its place in the world, the cone at the copy next to the party
    return alive.filter((m) => seen.has(`${tx + wrapDelta(tx, m.x, this.world.width)},${ty + wrapDelta(ty, m.y, this.world.height)}`));
  }

  /** Whether the party sees a monster now: it stands in a cell of the viewing cone that no wall hides (the cells of `mappedMonsters`, without Wizard's Eye). */
  private monsterSeen(allAround = false): (m: { x: number; y: number }) => boolean {
    const { tx, ty, facing } = this.player;
    const seen = new Set<string>();
    // (`allAround`: what the party could see turning on the spot, Meteor Shower and Elemental Storm; bug_fix_79)
    for (const way of allAround ? (["N", "E", "S", "W"] as const) : [facing]) for (const [x, y] of visibleCells(this.gridView().opaque, tx, ty, way, this.sightRadius())) seen.add(`${x},${y}`);
    if (this.mode === "interior") return (m) => seen.has(`${m.x},${m.y}`);
    // outside the world wraps: a monster stands at its place in the world, the cone at the copy next to the party
    return (m) => seen.has(`${tx + wrapDelta(tx, m.x, this.world.width)},${ty + wrapDelta(ty, m.y, this.world.height)}`);
  }

  private drawMinimap(): void {
    const canvas = this.ui.minimap;
    const monsters = this.mappedMonsters();
    const detect = this.detectOn();
    if (this.mode === "interior" && this.interior) {
      const rt = this.interior;
      drawInteriorMap(canvas, rt.map, rt.content, this.state.explored, this.state.opened, this.player.tx, this.player.ty, this.player.facing, monsters, undefined, this.trapsShown(), undefined, this.minimapIcons, this.eyeOn(), detect, this.crystalMarks());
    } else {
      drawOverworldMap(canvas, this.world, this.state.explored, this.player.tx, this.player.ty, this.player.facing, monsters, undefined, this.eyeOn(), undefined, this.minimapIcons, detect, this.overworldEvents());
    }
    canvas.classList.toggle("eye", this.eyeOn());
  }

  /** Every caravan of the world (fixed by the seed), for the maps. */
  private caravanSites: { world: World; list: (MapEvent & { talent: string | null; hint?: string; islandMap?: number; home: string })[] } | null = null;

  /**
   * What the maps mark with a question mark on the open land: the mascots still waiting (the one in the party is gone from its place), the Monster Huts
   * that still stand and the caravans of the talent traders. Where they stand is known from the seed, the maps show them once the tile has been seen.
   */
  private overworldEvents(): MapEvent[] {
    if (!this.state) return [];
    if (this.caravanSites?.world !== this.world) {
      const list: (MapEvent & { talent: string | null; hint?: string; islandMap?: number; home: string })[] = [];
      // a wagon drawn as the cottage is called a cottage on the maps; the ones near a locked place only tell a tale
      for (const poi of this.world.allPois()) for (const c of caravansOf(this.world, poi)) list.push({ x: c.x, y: c.y, label: `${c.cottage ? "Cottage" : "Caravan"} (${c.hint ? "old tales" : "talent trader"})`, talent: c.talent, ...(c.hint ? { hint: c.hint.place } : {}), home: c.cottage ? "Cottage" : "Caravan" });
      // the cartographer of every island (58th playtest, point 8)
      for (const c of mapCottages(this.world)) list.push({ x: c.x, y: c.y, label: "Cottage (island map)", talent: null, islandMap: c.islandMap!.island, home: "Cottage" });
      this.caravanSites = { world: this.world, list };
    }
    // a caravan whose talent the party has bought has nothing left to sell: its question mark is grey
    // (and one whose tale the party has heard has told it: grey too)
    const out: MapEvent[] = this.caravanSites.list.map(({ talent, hint, islandMap, home, ...ev }) => {
      if (islandMap !== undefined) return this.state.opened.has(islandMapFlag(islandMap)) ? { ...ev, label: `${home} (island map: bought)`, done: true } : ev;
      if (hint) return this.state.opened.has(hintHeardFlag(hint)) ? { ...ev, label: `${home} (old tales: heard)`, done: true } : ev;
      return talent !== null && this.state.party.talents.includes(talent) ? { ...ev, label: `${home} (${talentInfo(talent).name}: bought)`, done: true } : ev;
    });
    for (const s of this.mode === "overworld" ? this.mascotSpots() : []) if (s.mascot !== this.state.party.mascot) out.push({ x: s.x, y: s.y, label: "Mascot" });
    for (const h of hutIndex(this.world).huts) if (!this.hutBurnt(h)) out.push({ x: h.x, y: h.y, label: "Monster Hut" });
    return out;
  }

  // ---------------------------------------------------------------- frame

  private frame(): void {
    const now = performance.now();
    const dt = Math.min(0.1, this.r.engine.getDeltaTime() / 1000 || 0.016);
    this.frameTimes.push(this.r.engine.getDeltaTime());
    if (this.frameTimes.length > 600) this.frameTimes.shift();
    const fps = this.r.engine.getFps();
    if (Number.isFinite(fps) && fps > 0) this.fpsSmooth += (fps - this.fpsSmooth) * 0.05;
    // the engine's own count is the mean of the last frames; shown four times a second so that the digits can be read
    if (this.settings.showFps && now - this.fpsShownAt > 250) {
      this.fpsShownAt = now;
      this.ui.setFps(Number.isFinite(fps) ? fps : null);
    }

    if (this.mode === "title" || !this.state) {
      // slow orbit around the start of the world as a backdrop
      this.r.camera.position.set(0, 14, -30);
      this.r.camera.rotation.set(0.25, performance.now() / 12000, 0);
      this.r.scene.render();
      void now;
      return;
    }

    if (this.campaignDirty && !this.busy) this.campaignChanged();
    this.player.update(dt);
    // turning does not go through onArrived, so the compass and the minimap arrow would show the old direction until the next step
    if (this.player.facing !== this.hudFacing) {
      this.hudFacing = this.player.facing;
      this.markExplored();
      this.refresh();
    }
    this.interiorView.update(dt);
    this.terrain.animate(dt);
    this.monsters.update(dt, this.player.x, this.player.z);
    this.pruneIn -= dt;
    if (this.pruneIn <= 0) {
      this.pruneIn = 1;
      this.pruneMonsterViews();
    }
    this.projectiles.update(dt);
    this.poisonFx(dt);
    this.breathFx(dt);
    this.auraFx(dt);
    this.showcaseStrikes(dt);
    this.monsterFx.tick(dt);
    this.effects.update(dt);
    this.campaignView.tick(dt);
    this.syncMascots();
    this.syncCaravans();
    this.syncHuts();
    this.syncRaft();
    this.syncPirate(dt);
    if (this.chunks) {
      this.chunks.update(this.player.tx, this.player.ty);
      this.chunks.tick(5);
    }
    this.updateAtmosphere(dt);

    this.r.camera.position.set(this.player.x, this.player.y, this.player.z);
    this.r.camera.rotation.set((window as unknown as { __pitch?: number }).__pitch ?? 0, this.player.yaw, 0); // __pitch: test hook to look up or down
    this.r.torch.position.set(this.player.x, this.player.y + 0.3, this.player.z);
    this.updateLamps(dt);
    this.r.scene.render();

    if (this.minimapDirty && !this.ui.modalOpen) {
      this.minimapDirty = false;
      this.drawMinimap();
    }
    const focus = this.focusMonster();
    if (focus) {
      const def = monsterById(focus.defId);
      this.ui.setFocus(def.name, focus.hp, def.health);
    } else this.ui.setFocus(null);
  }

  /** Whether the raft is in the scene, so that it is taken out once when the party leaves the water and not asked about every frame. */
  private raftShown = false;

  /**
   * The raft under the party while it stands in deep water (or steps onto it): it follows the camera and turns with it, since the party looks over its
   * deck. The prop renderer takes one instance of the Float model, owned by `raft`; leaving the water or the open country removes it.
   */
  private syncRaft(): void {
    const key = itemModelKey(RAFT_ITEM);
    let show = false;
    if (key && this.mode === "overworld" && this.props.has(key)) {
      const here = this.world.tile(this.player.tx, this.player.ty);
      const next = this.player.entering;
      show = here.ground === GROUND.WATER || (next !== null && this.world.tile(next.x, next.y).ground === GROUND.WATER);
    }
    if (!show) {
      if (this.raftShown) {
        this.props.removeOwner(RAFT_OWNER);
        this.props.flush();
        this.raftShown = false;
      }
      return;
    }
    this.raftShown = true;
    const yaw = this.player.yaw;
    this.props.setInstances(RAFT_OWNER, [{ model: key!, x: this.player.x + Math.sin(yaw) * RAFT_AHEAD, y: RAFT_Y, z: this.player.z + Math.cos(yaw) * RAFT_AHEAD, rotY: yaw, scale: RAFT_SCALE }]);
    this.props.flush();
  }

  private updateAtmosphere(dt: number): void {
    const party = this.state.party;
    const hour = (party.minutes % 1440) / 60;
    const day = hour >= 7 && hour < 18 ? 1 : hour >= 5 && hour < 7 ? (hour - 5) / 2 : hour >= 18 && hour < 20 ? 1 - (hour - 18) / 2 : 0;
    this.lightLevel += (day - this.lightLevel) * Math.min(1, dt * 2);
    const lit = hasLight(party);
    // the party's own light: a ring of three cells (six with the Light spell). It is all there is underground, and it takes over from the sun at night
    const ring = lit ? TORCH_LIT : TORCH;
    if (this.mode === "interior" && this.interior?.map.spaceship) {
      this.shipAtmosphere(dt, ring);
      return;
    }
    if (this.mode === "interior" && this.interior) {
      const t = this.interior.map.theme;
      const k = 1 - Math.exp(-dt * 3);
      const open = t.open;
      // under the open sky of a town or castle the fog follows the day like the overworld's does (white fog around a black night looks wrong)
      const nightK = open ? NIGHT_FOG + (1 - NIGHT_FOG) * this.lightLevel : 1;
      const target = hex(t.fog.color);
      // (1.3.14: in a closed place the fog is at least as thick as the view distance's windows of 3D pieces need, so that their edge is never seen)
      const density = Math.max(t.fog.density * (lit ? 0.7 : 1), this.interiorView.minFogDensity());
      this.interiorView.setFogDensity(density);
      this.fog = {
        r: this.fog.r + (target.r * nightK - this.fog.r) * k,
        g: this.fog.g + (target.g * nightK - this.fog.g) * k,
        b: this.fog.b + (target.b * nightK - this.fog.b) * k,
        d: this.fog.d + (density - this.fog.d) * k,
      };
      this.r.setAtmosphere({
        fogColor: toHex(this.fog),
        fogDensity: this.fog.d,
        fogRange: open ? VIEW_FOG_RANGE[this.viewDistance] : null,
        light: this.lightLevel,
        ambient: t.ambient,
        underground: !open,
        torch: { intensity: ring.intensity * (open ? 1 - this.lightLevel : 1), range: ring.range },
      });
      if (open) {
        this.sky.set("#ffffff", this.lightLevel);
        this.sky.setHaze(toHex(this.fog), VIEW_FOG_RANGE[this.viewDistance]?.end);
      }
      this.props.setDaylight(open ? this.lightLevel : 0);
      return;
    }
    const tile = this.world.tile(this.player.tx, this.player.ty);
    const theme = OVERWORLD_THEMES[tile.biome === BIOME.OCEAN ? BIOME.MEADOW : tile.biome];
    const k = 1 - Math.exp(-dt * 1.4);
    const target = hex(theme.fog.color);
    const nightK = NIGHT_FOG + (1 - NIGHT_FOG) * this.lightLevel;
    this.fog = {
      r: this.fog.r + (target.r * nightK - this.fog.r) * k,
      g: this.fog.g + (target.g * nightK - this.fog.g) * k,
      b: this.fog.b + (target.b * nightK - this.fog.b) * k,
      d: this.fog.d + (theme.fog.density - this.fog.d) * k,
    };
    this.r.setAtmosphere({
      fogColor: toHex(this.fog),
      fogDensity: this.fog.d,
      fogRange: VIEW_FOG_RANGE[this.viewDistance],
      light: this.lightLevel,
      ambient: "#ffffff",
      underground: false,
      torch: { intensity: ring.intensity * (1 - this.lightLevel), range: ring.range },
    });
    this.sky.set(theme.sky.horizon, this.lightLevel);
    this.sky.setHaze(toHex(this.fog), VIEW_FOG_RANGE[this.viewDistance]?.end);
    this.props.setDaylight(this.lightLevel);
  }

  /**
   * What the party has done in the spaceship changes the whole ship (quest document 1.5): the light of life support turns the red emergency light into daylight, the crystals glow
   * strongly, the hum of the engines starts. `initial`: the party has just come in, the light is as it was left (no fading).
   */
  private syncShip(initial = false): void {
    const rt = this.interior;
    if (!rt?.map.spaceship) return;
    this.shipTarget = this.state.opened.has(LIFE_FLAG) ? 1 : 0;
    if (initial) this.shipLight = this.shipTarget;
    else this.shipFade = this.audio.durationOf(9055, 1.44);
    this.lamps = crystalLamps(rt.content, this.state.opened, ceilingHeightOf(rt.map));
    this.interiorView.refreshObjects();
    this.updateAmbient();
  }

  /** The atmosphere of the spaceship: red and dark while life support is dead, daylight after it was mended (the fade lasts as long as the sound). */
  private shipAtmosphere(dt: number, ring: { intensity: number; range: number }): void {
    const step = dt / Math.max(0.05, this.shipFade);
    this.shipLight = this.shipLight < this.shipTarget ? Math.min(this.shipTarget, this.shipLight + step) : Math.max(this.shipTarget, this.shipLight - step);
    const s = this.shipLight;
    const mix = (from: string, to: string): string => {
      const a = hex(from);
      const b = hex(to);
      return toHex({ r: a.r + (b.r - a.r) * s, g: a.g + (b.g - a.g) * s, b: a.b + (b.b - a.b) * s });
    };
    const fog = this.interior!.map.theme.fog;
    this.r.setAtmosphere({
      fogColor: mix("#1c0503", "#5b6a76"),
      fogDensity: fog.density * (1 - 0.6 * s),
      fogRange: null,
      light: s * SHIP_DAYLIGHT,
      ambient: mix("#ff2a18", "#ffffff"),
      underground: false,
      torchColor: mix("#ff4a30", "#ffd18c"),
      torch: { intensity: ring.intensity * (1 - s), range: ring.range },
    });
    this.props.setDaylight(s * SHIP_DAYLIGHT);
  }

  /** Campaign objects that give light, with their cells in this map's own grid. */
  private collectLamps(model: CampaignMapModel): LampSource[] {
    const out: LampSource[] = [];
    for (const [x, y, c] of model.entries()) {
      const lamp = c.i === undefined ? undefined : itemLamp(c.i);
      if (!lamp) continue;
      const l = model.toLocal(x, y);
      out.push(lampSource(lamp, cellCenterX(l.x), cellCenterZ(l.y), c.i === 10 ? `${MASCOT_ORB_KEY}${x},${y}` : undefined));
    }
    return out;
  }

  private setLamps(sources: LampSource[], monsters = false): void {
    this.lamps = sources;
    // the lights of the pool only exist for a map that has lamps (switching them changes the shaders once, at the map change); a place under ground
    // has them as well, because a monster that glows (a ghost, a candle creep) may come into it at any time
    this.glowMonsters = monsters;
    this.lampSlots = this.r.lamps.map(() => ({ lamp: null, level: 0 }));
    this.enableLampLights();
  }

  /** A spell has flown: the lights of the pool stay on from then (switching them is a recompile of the shaders, once; the lasers fly in places that have them on anyway). */
  private spellLights = false;

  private enableLampLights(): void {
    const on = this.lamps.length > 0 || this.glowMonsters || this.lootLamps.length > 0 || this.crystalLampList.length > 0 || this.mascotLamps.length > 0 || this.towerLamps.length > 0 || this.spellLights;
    for (const light of this.r.lamps) light.setEnabled(on);
  }

  /**
   * Hands the pool of lamp lights to the lamps nearest to the party. A light stays with its lamp while the lamp is among the nearest, and the lamps
   * fade in and out over `LAMP_FADE` (32nd playtest, point 2): a lamp that moves out of the nearest few dims where it is, and the next one waits for
   * the free light and then fades in, instead of one popping off and the other on in a single frame. By day outside they add nothing; underground and at night they do.
   */
  private updateLamps(dt: number): void {
    const beams = this.projectiles.glows();
    if (beams.length > 0 && !this.spellLights) {
      this.spellLights = true;
      // (in a place without lamps the slots of the pool were never made)
      if (this.lampSlots.length === 0) this.lampSlots = this.r.lamps.map(() => ({ lamp: null, level: 0 }));
      this.enableLampLights();
    }
    this.syncTowerLamps();
    // (a light of the pool that still holds a lamp goes on until it has faded out: a shot's light was left shining where the last shot ended in a scene without any other lamp, 50th bug fix)
    this.syncLavaGlow(dt);
    if (this.lamps.length === 0 && !this.glowMonsters && this.lootLamps.length === 0 && this.crystalLampList.length === 0 && this.mascotLamps.length === 0 && this.towerLamps.length === 0 && beams.length === 0 && !this.lampSlots.some((s) => s.lamp)) {
      this.effects.setLamps([...this.lavaGlow, ...this.towerFlames, ...this.handGlintLamps()], 0);
      return;
    }
    const open = this.interior ? this.interior.map.theme.open : true;
    const need = open ? 1 - this.lightLevel : 1;
    const { x, z } = this.player;
    // the monsters that glow carry their light with them: they are lamps that move
    const carried: LampSource[] = this.glowMonsters
      ? this.monsters.glowing(this.glowModels).map((g) => ({ ...MONSTER_GLOW.get(g.defId)!, x: g.x, y: g.y, z: g.z, key: `m:${g.uid}` }))
      : [];
    // so do the lasers of the robots (a blue light) and the spells in flight (orange for fire, green for acid, blue for ice, pink for magic): a light flies along with each, and fades in and out quickly
    for (const b of beams) carried.push({ ...b.lamp, x: b.x, y: b.y, z: b.z, key: b.key, fade: LASER_LAMP_FADE, reach: PROJECTILE_REACH, priority: true });
    // the Orb in the party is no longer at its place: its lamp goes out with it
    const orbAway = this.state.party.mascot === "Orb";
    const inReach = [...this.lamps, ...this.lootLamps, ...this.crystalLampList, ...this.mascotLamps, ...this.towerLamps, ...carried]
      .filter((lamp) => !(orbAway && lamp.key.startsWith(MASCOT_ORB_KEY)))
      .map((lamp) => ({ lamp, d: Math.hypot(lamp.x - x, lamp.z - z) }))
      .filter((e) => e.d < (e.lamp.reach ?? LAMP_REACH));
    // the effects add what rises from every lamp in reach, not only from the few that get a light of the pool (a shot in flight has its burst, and the light of a torch hangs beside its flame: what
    // rises there is the flame's, `towerFlames`). Only the crystals of the crystal paths have a halo (the user, 18. 11. 2026: elsewhere the light of the pool is enough)
    this.effects.setLamps([...inReach.filter((e) => !e.lamp.priority && !e.lamp.key.startsWith("tt:")).map((e) => ({ ...e.lamp, halo: e.lamp.key.startsWith("q8:") || e.lamp.halo === true })), ...this.lavaGlow, ...this.towerFlames, ...this.handGlintLamps()], 1 - need);
    const near = inReach
      .sort((a, b) => Number(b.lamp.priority ?? false) - Number(a.lamp.priority ?? false) || a.d - b.d)
      .slice(0, this.lampSlots.length);
    // a shot that finds no free light takes one from the lamps of the map at once: it must shine from the muzzle on, not after their slow fade
    const shotWaits = near.some((n) => n.lamp.priority && !this.lampSlots.some((s) => s.lamp?.key === n.lamp.key)) && !this.lampSlots.some((s) => !s.lamp);
    for (const slot of this.lampSlots) {
      if (!slot.lamp) continue;
      const key = slot.lamp.key;
      const e = near.find((n) => n.lamp.key === key);
      const step = Math.min(dt, 0.1) / (!e && shotWaits ? LASER_LAMP_FADE : (slot.lamp.fade ?? LAMP_FADE));
      if (e) {
        slot.lamp = e.lamp;
        const target = Math.min(1, ((e.lamp.reach ?? LAMP_REACH) - e.d) / 4);
        slot.level = slot.level < target ? Math.min(target, slot.level + step) : Math.max(target, slot.level - step);
      } else {
        slot.level -= step;
        if (slot.level <= 0) slot.lamp = null;
      }
    }
    for (const e of near) {
      if (this.lampSlots.some((s) => s.lamp?.key === e.lamp.key)) continue;
      const free = this.lampSlots.find((s) => !s.lamp);
      if (free) {
        free.lamp = e.lamp;
        free.level = 0;
      }
    }
    this.r.lamps.forEach((light, i) => {
      const slot = this.lampSlots[i];
      if (!slot?.lamp || slot.level <= 0) {
        light.intensity = 0;
        return;
      }
      const lamp = slot.lamp;
      light.position.set(lamp.x, lamp.y, lamp.z);
      light.diffuse.set(lamp.color[0], lamp.color[1], lamp.color[2]);
      light.range = lamp.range ?? LAMP_RANGE;
      // the mascot orb keeps a share of its light by day, so that the gold glow shows in the forest as well
      const share = lamp.key.startsWith(MASCOT_ORB_KEY) ? Math.max(need, 0.4) : Math.max(need, lamp.daylight ?? 0);
      light.intensity = (lamp.intensity ?? LAMP_INTENSITY) * share * slot.level;
    });
  }

  /** The glints of magic that rise from the hand of the apprentice of Fantastic Islands (`MonsterRenderer.handGlints`), as lamps for the effects: every frame, for the hand moves. */
  private handGlintLamps(): FxLamp[] {
    return this.monsters.handGlints().map((g) => ({ ...g, color: [0.75, 0.6, 1], fx: "handmagic" }));
  }

  /**
   * The lava of the overworld glows and throws off embers (bug_fix_68): the lava fields round the party, the nearest few, as lamps for the effects. Looked at twice a second, only in the overworld
   * (an island of lava is nothing but lava, so a few hundred fields are looked at, not a lamp each).
   */
  private syncLavaGlow(dt: number): void {
    this.lavaGlowIn -= dt;
    if (this.lavaGlowIn > 0) return;
    this.lavaGlowIn = 0.5;
    if (this.mode !== "overworld" || !this.state || !this.effects.active) {
      if (this.lavaGlow.length > 0) this.lavaGlow = [];
      return;
    }
    const { tx, ty } = this.player;
    const found: { lamp: FxLamp; d: number }[] = [];
    for (let dy = -LAVA_GLOW_RADIUS; dy <= LAVA_GLOW_RADIUS; dy++) {
      for (let dx = -LAVA_GLOW_RADIUS; dx <= LAVA_GLOW_RADIUS; dx++) {
        const t = this.world.tile(tx + dx, ty + dy);
        if (t.ground !== GROUND.LAVA_POOL) continue;
        const x = tileCenterX(tx + dx);
        const z = tileCenterZ(ty + dy);
        found.push({ lamp: { key: `lava:${tx + dx},${ty + dy}`, x, y: 0.05, z, color: [1, 0.42, 0.12], range: 5, fx: "lava" }, d: dx * dx + dy * dy });
      }
    }
    this.lavaGlow = found.sort((a, b) => a.d - b.d).slice(0, LAVA_GLOW_MAX).map((e) => e.lamp);
  }

  /**
   * The torches in front of the towers near the party (49th playtest): two lamps each, taken for the chunk the party stands in and handed to the pool like every other lamp. The
   * towers stand in the open, so only the overworld has them; a tower seen across the seam is lit at the place of its copy (`poisInRect`).
   */
  private syncTowerLamps(): void {
    const key = this.mode === "overworld" && this.state ? `${this.world.seedText}:${Math.floor(this.player.tx / CHUNK_SIZE)},${Math.floor(this.player.ty / CHUNK_SIZE)}` : "";
    if (key === this.towerLampsFor) return;
    this.towerLampsFor = key;
    const had = this.towerLamps.length;
    this.towerLamps = [];
    this.towerFlames = [];
    if (key !== "") {
      const reach = LAMP_REACH + 2 * CHUNK_SIZE;
      const { tx, ty } = this.player;
      for (const poi of this.world.poisInRect(tx - reach, ty - reach, tx + reach, ty + reach)) {
        // the tower has two wall torches beside its door, the cave entrance one (18. 11. 2026: the user's `Cave_Entrance.glb`), both lit and burning in the same way
        const tower = isTower(poi);
        if (!tower && poi.kind !== "cave") continue;
        const light = tower ? towerTorchSpots(poi).map((s) => ({ ...s, y: TOWER_TORCH_LAMP.y })) : caveTorchSpots(poi);
        light.forEach((s, k) => this.towerLamps.push({ ...lampSource(TOWER_TORCH_LAMP, s.x, s.z, `tt:${poi.id}:${k}@${poi.x},${poi.y}`), y: s.y }));
        // the flames of the wall torches themselves (not where their light hangs): sparks and smoke start there
        (tower ? towerFlameSpots(poi) : caveFlameSpots(poi)).forEach((s, k) => this.towerFlames.push({ key: `tf:${poi.id}:${k}@${poi.x},${poi.y}`, x: s.x, y: s.y, z: s.z, color: TOWER_TORCH_LAMP.color, range: 5, fx: "torch" }));
      }
    }
    if ((had === 0) !== (this.towerLamps.length === 0)) this.enableLampLights();
  }

  /** Whether the party is in the dark (underground, or outside at night): what it sees is the ring of its own light. */
  private inTheDark(): boolean {
    if (this.mode === "interior" && this.interior && !this.interior.map.theme.open) return true;
    return this.lightLevel < 0.5;
  }

  /** How far the party sees ahead, in cells: the ring of its light (and a cell beyond) in the dark, far in daylight. */
  private sightRadius(): number {
    if (!this.inTheDark()) return 8;
    return hasLight(this.state.party) ? 9 : 5;
  }

  // ---------------------------------------------------------------- tools for tests and benchmarks

  /** Teleports the party (overworld coordinates or interior cells). */
  teleport(x: number, y: number, facing: Facing = "N"): void {
    if (this.mode === "title") return;
    const p = this.worldPos(x, y);
    this.player.place(x, y, facing, p.x, p.z);
    if (this.mode === "interior") this.interiorView.focus(x, y);
    if (this.mode === "overworld") {
      this.state.at = { mode: "overworld", x, y, facing };
      this.chunks?.update(x, y);
      this.syncOverworldMonsters();
    } else if (this.interior?.campaign) {
      this.campaignView.focus(x, y);
      const place = this.campaignLocation();
      if (place) this.state.at = place;
    } else if (this.state.at.mode === "interior") this.state.at = { ...this.state.at, x, y, facing };
    this.markExplored();
    this.updateAmbient();
    this.refresh();
  }

  /**
   * Test helper: puts the party next to the first action of a kind (and service) facing it.
   * Returns the action or null. Used by automated play-throughs.
   */
  debugGoto(kind: string, service?: string): ActionInstance | null {
    const rt = this.interior;
    if (!rt) return null;
    const a = rt.content.actions.find((x) => x.kind === kind && (!service || x.params.service === service) && !this.state.opened.has(x.uid));
    if (!a) return null;
    const view = this.gridView();
    const dirs = ["N", "E", "S", "W"] as const;
    for (const d of dirs) {
      const dx = FACING_VEC[d][0];
      const dy = FACING_VEC[d][1];
      const x = a.x - dx;
      const y = a.y - dy;
      if (view.walkable(x, y)) {
        this.teleport(x, y, d);
        return a;
      }
    }
    return null;
  }

  /** Test helper: puts the party `distance` tiles from the first living monster (with free ground in between), facing it. */
  debugGotoMonster(distance = 2): MonsterInstance | null {
    const view = this.gridView();
    for (const m of this.enc.monsters) {
      if (m.hp <= 0) continue;
      for (const d of ["N", "E", "S", "W"] as const) {
        const [dx, dy] = FACING_VEC[d];
        let free = true;
        for (let k = 1; k <= distance; k++) free = free && view.walkable(m.x - dx * k, m.y - dy * k);
        if (free) {
          this.teleport(m.x - dx * distance, m.y - dy * distance, d);
          return m;
        }
      }
    }
    return null;
  }

  /** Test helper: opens a campaign map (starting a campaign game first when none is running). */
  async debugCampaign(slug: string, x?: number, y?: number, rotation = 0): Promise<void> {
    if (!this.state?.campaign) await this.newCampaign(this.state?.seed ?? "campaign");
    await this.openCampaignMap(slug, x === undefined || y === undefined ? undefined : { x, y, rotation });
  }

  /** Test helper: puts the party next to the n-th action with a legacy id, facing it (or on it when it fires on entering). */
  debugCampaignGoto(id: number, nth = 0): { x: number; y: number } | null {
    const rt = this.interior;
    if (!rt?.campaign) return null;
    const hits = rt.content.actions.filter((a) => a.legacy?.id === id);
    const a = hits[nth];
    if (!a) return null;
    const view = this.gridView();
    for (const d of ["N", "E", "S", "W"] as const) {
      const [dx, dy] = FACING_VEC[d];
      const x = a.x - dx;
      const y = a.y - dy;
      if (view.walkable(x, y) || (x === this.player.tx && y === this.player.ty)) {
        this.teleport(x, y, d);
        return { x: a.legacy!.ex, y: a.legacy!.ey };
      }
    }
    return null;
  }

  /** Test helper: the campaign model of the current map (editor coordinates). */
  get campaignModel(): CampaignMapModel | null {
    return this.interior?.campaign?.model ?? null;
  }

  async enterPoiById(id: string): Promise<boolean> {
    const poi = this.world.poiById(id);
    if (!poi) return false;
    await this.openInterior(poi);
    return true;
  }

  async leave(): Promise<void> {
    await this.exitInterior();
  }

  stats() {
    return {
      fps: this.fpsSmooth,
      frameMs: this.sceneInst.frameTimeCounter.current,
      drawCalls: this.sceneInst.drawCallsCounter.current,
      activeMeshes: this.r.scene.getActiveMeshes().length,
      triangles: this.r.scene.getActiveIndices() / 3,
      chunks: this.chunks?.stats.loaded ?? 0,
      maxChunkBuildMs: this.chunks?.stats.maxBuildMs ?? 0,
      instances: this.props.instanceCount(),
      monsters: this.monsters.count(),
      frameTimes: this.frameTimes.slice(),
    };
  }

  /** Tells a hero that the next level is within reach, but only the first time it is (not after every kill that adds experience). */
  private announceLevelUps(party: Party): void {
    for (const c of party.characters) {
      if (!xpReady(c) || this.levelToasted.get(c) === c.level) continue;
      this.levelToasted.set(c, c.level);
      this.ui.toast(`${c.name} can advance a level!`);
    }
  }

  get internals() {
    return { r: this.r, interiorView: this.interiorView, player: this.player, props: this.props, enc: this.enc, interior: this.interior, ui: this.ui, chunks: this.chunks, monsters: this.monsters, projectiles: this.projectiles, effects: this.effects, monsterFx: this.monsterFx };
  }
}

/** True when a character has enough experience for the next level (XP is capped at what the level needs). */
function xpReady(c: Character): boolean {
  return c.xp > 0 && xpToNextLevel(c) === 0;
}

function stepSound(t: TileInfo): number {
  // in the water the party swims: the three strokes of the old game take turns instead of footsteps
  if (t.ground === GROUND.WATER || t.ground === GROUND.SHALLOW) return 9051;
  if (t.biome === BIOME.SNOW) return 9053;
  // the cobbled roads of a swamp island are hard ground: the plain step (58th playtest, point 6); the squelch is for the swamp itself
  if (t.biome === BIOME.SWAMP) return t.ground === GROUND.ROAD || t.ground === GROUND.BRIDGE || t.ground === GROUND.PASS ? 9010 : 9054;
  return 9010;
}

function hex(c: string): { r: number; g: number; b: number } {
  const n = parseInt(c.slice(1), 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}

function toHex(c: { r: number; g: number; b: number }): string {
  const h = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0");
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
}
