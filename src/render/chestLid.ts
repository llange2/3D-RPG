import type { StaticModelInfo } from "./assets";
import { PROP_SINK } from "./props";
import type { PropInstance } from "./terrainMesher";

/**
 * 1.3.15, the chests of Fantastic Islands: the interior view draws a chest as two models, the body and the lid (`obj_chest_lid` ...). The lid's origin is its hinge, the register's `pivot` says where that lies in the
 * body's coordinates, so the lid is put there and turned about its own x axis; Classic's chests are one model and have no lid (`chestLidProp` gives null).
 */
export const LID_OF: Readonly<Record<string, string>> = {
  obj_chest: "obj_chest_lid",
  obj_chest_iron: "obj_chest_iron_lid",
  obj_chest_noble: "obj_chest_noble_lid",
  obj_chest_sapphire: "obj_chest_sapphire_lid",
};
export const CHEST_LID_MODELS: readonly string[] = Object.values(LID_OF);

/** How far the lid swings up (radians) and how long it takes (seconds). */
export const LID_OPEN_ANGLE = (105 * Math.PI) / 180;
export const LID_SECONDS = 0.7;
/**
 * How far the open lid sinks and moves towards the body (in the chest's own units, with `open`): the lid is a shell with a wall, turned about the outer edge of its underside its inner edge rises by the wall's
 * thickness and the open lid seemed to hover over the body (1.3.16, the user's sight); sunk, its back wall stands on the body's back wall.
 */
export const LID_SAG = 0.07;
export const LID_NUDGE = 0.03;

/**
 * The lid of a chest body (`body` is the instance as the prop renderer gets it: its lowest point on `y`), `open` from 0 (shut) to 1 (wide open), or null when the version's chest has no lid. The body rests its
 * lowest point on `y` (less `PROP_SINK`), so the hinge lies `pivot.y - bounds.y` above that.
 */
export function chestLidProp(body: PropInstance, staticInfo: Record<string, StaticModelInfo>, open: number): PropInstance | null {
  const lid = LID_OF[body.model];
  const pivot = lid ? staticInfo[lid]?.pivot : undefined;
  const bounds = staticInfo[body.model]?.bounds;
  if (!lid || !pivot || !bounds) return null;
  const [sx, sy, sz] = body.scaleXYZ ?? [body.scale, body.scale, body.scale];
  const c = Math.cos(body.rotY);
  const s = Math.sin(body.rotY);
  const behind = (pivot[2] + LID_NUDGE * open) * sz;
  return {
    model: lid,
    x: body.x + behind * s + pivot[0] * sx * c,
    y: body.y + (pivot[1] - LID_SAG * open - bounds[1]) * sy - PROP_SINK,
    z: body.z + behind * c - pivot[0] * sx * s,
    rotY: body.rotY,
    // the lid's front edge swings up and back: a negative pitch in Babylon's left-handed frame
    rotX: -LID_OPEN_ANGLE * open,
    scale: body.scale,
    ...(body.scaleXYZ ? { scaleXYZ: body.scaleXYZ } : {}),
    atOrigin: true,
  };
}

/** The shape of the swing: quick at first, settling at the end. */
export const lidEase = (t: number): number => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
