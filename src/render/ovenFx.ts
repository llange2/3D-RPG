/**
 * Where the fire and the chimney of the Oven (item 46, `ci_46.glb`) stand, for the lamp of a generated place (`lamps.ts`) and the effects (`fx.ts`). Measured on the file (1.54 x 1.91 x 1.07, centred on its origin,
 * drawn 1.4 times as large and resting on the floor, so a point of the file at height f is 0.06 + (f + 0.956) * 1.4 over the floor): the firebox opens to the front (+z of the file) between x = -0.35 and 0.35 (world,
 * after the scale), its hearth is 0.52 over the floor, the logs reach 0.9, the arch is 1.29 high at its middle, and the chimney is a round flue at z = -0.08 whose top is 2.74 high. All in world units from the middle of the model.
 */
export const OVEN_ITEM = 46;
/** The middle of the fire, in front of the middle of the model, and how far to either side its flames may stand (the opening is 0.49 either side of the middle: a flame's picture is up to 0.3 wide). */
export const OVEN_FIRE_Z = 0.16;
export const OVEN_FIRE_HALF_WIDTH = 0.2;
/** Where the flames start (between the logs) and how far up they may rise: the arch is lower than 1.29 off the middle, and above it lies stone. */
export const OVEN_FIRE_Y = 0.68;
export const OVEN_FIRE_RISE = 0.3;
export const OVEN_CHIMNEY_Z = -0.08;
export const OVEN_CHIMNEY_TOP = 2.78;

/** The spot `forward` in front of and `right` of the middle of a model turned by `rotY` (Babylon: the file's +z looks along (sin, cos), its +x along (cos, -sin)) on the floor plan. */
export function turnedSpot(x: number, z: number, rotY: number, right: number, forward: number): { x: number; z: number } {
  return { x: x + Math.cos(rotY) * right + Math.sin(rotY) * forward, z: z - Math.sin(rotY) * right + Math.cos(rotY) * forward };
}
