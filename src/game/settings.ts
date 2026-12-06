/**
 * Preferences that belong to the player and not to a save: kept in the browser's storage, so they survive new games.
 * Storage can be missing (private window, blocked site data): a failed read gives the default, a failed write just means the
 * choice is not remembered.
 */
import { parsePackId, type PackId } from "../assets/pack";
import type { TextureQuality } from "../render/assets";
import type { Resolution, ViewDistance } from "../render/engine";
import { ENVIRONMENTS, type Environment } from "../render/environment";
import { EFFECT_LEVELS, type EffectsLevel } from "../render/fxSheets";
import { defaultKeys, parseKeys, type KeyBindings } from "./keybindings";

export interface Settings {
  /**
   * The environment: flat (the painted ground tiles and textured quads), "3D Floor/Ceiling" (the ground models of the overworld and the campaign's
   * outdoor maps, the 3D floors and ceilings of the interiors) or "Full 3D" (and the wall pieces). Stored settings from before the option
   * existed have `floorModel`: true was the 3D ground and floors, which is "3D Floor/Ceiling".
   */
  environment: Environment;
  /** How much of the world is drawn around the party (chunks, windows of models, fog). */
  viewDistance: ViewDistance;
  /** `low` renders the picture smaller and lets the browser scale it up. */
  resolution: Resolution;
  /** Frames per second in the corner of the screen. */
  showFps: boolean;
  music: boolean;
  /** 0 to 100; 50, the middle of the slider, is the volume the game was made with (`MUSIC_VOLUME` in game.ts), 100 twice that. */
  musicVolume: number;
  /** Sound effects and the background sounds of the surroundings. */
  sfx: boolean;
  /** Like `musicVolume`, for the effects. */
  sfxVolume: number;
  /** The service windows of the towns show the old game's moving pictures (`ui/townScenes.ts`) instead of stills. */
  animatedTown: boolean;
  /** The wall and floor textures of the interiors: 512 px, or the 1024 px set of `npm run assets:hd`. Applying a change reloads the page. Absent in older stored settings: normal. */
  textureQuality: TextureQuality;
  /** The water of the fountains and the impact of the spells (`render/fx.ts`): off, low (cheap) or full. Absent in older stored settings: full. */
  effects: EffectsLevel;
  /** The mouse pointer fades out after five steps of the party without a mouse movement (`ui/cursor.ts`). Absent in older stored settings: on. */
  fadeCursor: boolean;
  /** The keys of the actions (Options > Controls > Key bindings). */
  keys: KeyBindings;
  /** The keys are written on the action buttons of the screen ("Attack (Space)"). */
  showKeys: boolean;
  /**
   * Whom the party aims at among the monsters it can see and shoot at (Options > Controls > Range attack targets): the one closest to the party, or the one with the fewest
   * hit points. A monster next to the party is always fought first. Absent in older stored settings: closest.
   */
  rangeTarget: RangeTarget;
  /**
   * The monsters take their turn only when the death animation of every monster that fell in this turn is over, so that none steps into a cell where a body still lies falling (Options > Controls > Wait for
   * death animation, bug_fix_81). Off is how it was before: they move as soon as the last shot has landed. Absent in older stored settings: on.
   */
  waitForDeath: boolean;
  /**
   * The version of the game (Options > Controls > Version): Classic or Fantastic Islands (`assets/pack.ts`, `docs/PLAN_FANTASTIC_ISLANDS.md`). The saves of the two are not compatible and are kept apart;
   * a change reloads the page. Absent in older stored settings: Classic.
   */
  pack: PackId;
}

export type RangeTarget = "closest" | "weakest";
export const RANGE_TARGETS: readonly RangeTarget[] = ["closest", "weakest"];

const KEY = "mm3-seed-rpg:settings:v1";
/** The defaults are the "Medium" quality (`game/quality.ts`): flat ground, normal textures, medium distance, normal resolution, animated town scenes. */
export function defaultSettings(): Settings {
  return { environment: "flat", viewDistance: "medium", resolution: "normal", showFps: false, music: true, musicVolume: 50, sfx: true, sfxVolume: 50, animatedTown: true, effects: "full", fadeCursor: true, textureQuality: "normal", keys: defaultKeys(), showKeys: true, rangeTarget: "closest", waitForDeath: true, pack: "fantastic" };
}
export const DEFAULT_SETTINGS: Settings = defaultSettings();

/** The chunk radius of the old quality setting (`low` 2, `med` 3, `high` and `ultra` 4) is what the view distance is now. */
const OLD_QUALITY_VIEW: Record<string, ViewDistance> = { low: "close", med: "medium", high: "far", ultra: "far" };

/** Settings from the stored text; older versions kept a `quality` (view and resolution in one) that is split up here. */
export function parseSettings(raw: string | null): Settings {
  const out: Settings = defaultSettings();
  if (!raw) return out;
  let stored: Record<string, unknown>;
  try {
    stored = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return out; // corrupt: start from the defaults
  }
  if (typeof stored !== "object" || stored === null) return out;
  const quality = typeof stored.quality === "string" ? stored.quality : undefined;
  if (quality) {
    out.resolution = quality === "low" ? "low" : "normal";
    out.viewDistance = OLD_QUALITY_VIEW[quality] ?? out.viewDistance;
  }
  if (typeof stored.floorModel === "boolean") out.environment = stored.floorModel ? "floor" : "flat";
  if (ENVIRONMENTS.includes(stored.environment as Environment)) out.environment = stored.environment as Environment;
  if (stored.viewDistance === "close" || stored.viewDistance === "medium" || stored.viewDistance === "far") {
    if (!quality) out.viewDistance = stored.viewDistance;
    else {
      // the old view setting was relative to the quality: far was the quality's own radius, medium one less, close half of it
      const base = quality === "low" ? 2 : quality === "high" || quality === "ultra" ? 4 : 3;
      const radius = stored.viewDistance === "far" ? base : stored.viewDistance === "medium" ? Math.max(1, base - 1) : Math.max(1, Math.floor(base / 2));
      out.viewDistance = radius <= 2 ? "close" : radius === 3 ? "medium" : "far";
    }
  }
  if (stored.resolution === "normal" || stored.resolution === "low") out.resolution = stored.resolution;
  if (typeof stored.showFps === "boolean") out.showFps = stored.showFps;
  if (typeof stored.music === "boolean") out.music = stored.music;
  if (typeof stored.sfx === "boolean") out.sfx = stored.sfx;
  if (typeof stored.musicVolume === "number" && Number.isFinite(stored.musicVolume)) out.musicVolume = Math.max(0, Math.min(100, Math.round(stored.musicVolume)));
  if (typeof stored.sfxVolume === "number" && Number.isFinite(stored.sfxVolume)) out.sfxVolume = Math.max(0, Math.min(100, Math.round(stored.sfxVolume)));
  if (typeof stored.showKeys === "boolean") out.showKeys = stored.showKeys;
  if (stored.keys !== undefined) out.keys = parseKeys(stored.keys);
  if (typeof stored.animatedTown === "boolean") out.animatedTown = stored.animatedTown;
  if (EFFECT_LEVELS.includes(stored.effects as EffectsLevel)) out.effects = stored.effects as EffectsLevel;
  if (typeof stored.fadeCursor === "boolean") out.fadeCursor = stored.fadeCursor;
  if (stored.rangeTarget === "closest" || stored.rangeTarget === "weakest") out.rangeTarget = stored.rangeTarget;
  if (typeof stored.waitForDeath === "boolean") out.waitForDeath = stored.waitForDeath;
  if (stored.pack !== undefined) out.pack = parsePackId(stored.pack);
  if (stored.textureQuality === "normal" || stored.textureQuality === "high") out.textureQuality = stored.textureQuality;
  return out;
}

export function readSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return defaultSettings(); // storage blocked
  }
}

export function writeSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // not remembered
  }
}

/** 1.3.9: Fantastic Islands' effects were too loud, so its "Sound volume" slider is half as loud (what its 25 was, its 50 is now); Classic keeps its levels. */
export const sfxPackFactor = (pack: string): number => (pack === "fantastic" ? 0.5 : 1);
