import { FANTASTIC_MONSTER_MODELS, FANTASTIC_REPLACEMENT_MODELS, USER_MONSTER_MODELS } from "../data/monster-models";
import type { GripSlot, Hand, MonsterGripFile } from "../data/monster-grips";
import { autoGrip, type Example } from "../render/grip-auto";

/** What the auto position gets to know about the hand it places an item in. */
export interface AutoContext {
  defId: number;
  hand: Hand;
  /** The registry key of the item to place. */
  item: string;
  /** The Mixamo rigs count in metres, the old skeletons in centimetres: their joint frames differ, so references of one family never serve the other. */
  mixamo: boolean;
  /** The grips on disk: the slots with `reference` are the examples. */
  saved: MonsterGripFile;
}

/** The user's own files carry the Mixamo rig (`monster-models.ts`); every other model is one of the old game's skeletons. */
const hasMixamoRig = (defId: number): boolean => defId in FANTASTIC_MONSTER_MODELS || defId in FANTASTIC_REPLACEMENT_MODELS || defId in USER_MONSTER_MODELS;

/** The reference examples for one hand of one rig family. */
export function referenceExamples(saved: MonsterGripFile, hand: Hand, mixamo: boolean): Example[] {
  const out: Example[] = [];
  for (const [id, grips] of Object.entries(saved.monsters)) {
    const slot: GripSlot | null | undefined = grips[hand];
    if (slot?.reference && slot.item && hasMixamoRig(Number(id)) === mixamo) out.push({ item: slot.item, slot });
  }
  return out;
}

/**
 * The auto position of one hand: the reference examples first, then the rules (`autoGrip`). Null when neither has anything for the item (the editor then keeps the old fit): the old skeletons have
 * no built-in grips, their old fit (`render/equipment.ts`) is what the user accepted for them.
 */
export async function autoSlot(ctx: AutoContext): Promise<GripSlot | null> {
  return autoGrip(ctx.item, ctx.hand, referenceExamples(ctx.saved, ctx.hand, ctx.mixamo), ctx.mixamo);
}
