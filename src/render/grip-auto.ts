import { BUILTIN_GRIPS, SOCKETS, type Socket } from "../data/equipment-sockets";
import type { GripSlot, Hand } from "../data/monster-grips";

/**
 * The auto position of the grip editor: where an item goes in a hand, learned from grips the user accepted (`reference` slots) and from the built-in ones (`BUILTIN_GRIPS`). No Babylon: plain numbers, so a test can run it.
 *
 * A grip is a hand pose: which way the item points and which point of it lies in the palm. The palm point is what an item of the same kind shares with another, so every example is turned into
 * a template (the item's turn, the palm point in the joint's frame, the size), and a template becomes the grip of any item of its kind by putting that item's own grip point on the palm point.
 */
type Quat = readonly [number, number, number, number];
type Vec = readonly [number, number, number];

export interface Template {
  rotation: Quat;
  /** Where the item's grip point lies in the joint's frame, in centimetres. */
  palm: Vec;
  size: number;
}

/** An accepted grip and the item it is for. */
export interface Example {
  item: string;
  slot: GripSlot;
}

/** v turned by the unit quaternion q (the same turn that Babylon's `Matrix.Compose` makes). */
export function rotate(q: Quat, v: Vec): Vec {
  const [x, y, z, w] = q;
  // t = 2 (q.xyz x v), v' = v + w t + q.xyz x t
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

const gripPoint = (socket: Socket, size: number): Vec => [socket.grip[0] * size, socket.grip[1] * size, socket.grip[2] * size];

/** The template of a grip of an item: its palm point is the grip point's place in the joint's frame. */
export function templateOf(slot: GripSlot, socket: Socket): Template {
  const g = rotate(slot.rotation, gripPoint(socket, slot.size));
  return { rotation: slot.rotation, palm: [slot.position[0] + g[0], slot.position[1] + g[1], slot.position[2] + g[2]], size: slot.size };
}

/** The grip that puts the item's grip point on the template's palm point. */
export function slotOf(template: Template, item: string, socket: Socket): GripSlot {
  const g = rotate(template.rotation, gripPoint(socket, template.size));
  const r = (n: number): number => Math.round(n * 100) / 100;
  return { item, rotation: template.rotation, position: [r(template.palm[0] - g[0]), r(template.palm[1] - g[1]), r(template.palm[2] - g[2])], size: template.size };
}

/** The mean of templates: the turns are averaged on the same side of the sphere (q and -q are one turn), the rest plainly. */
export function averageTemplates(list: readonly Template[]): Template {
  const first = list[0]!;
  const sum = [0, 0, 0, 0];
  for (const t of list) {
    const sign = t.rotation[0] * first.rotation[0] + t.rotation[1] * first.rotation[1] + t.rotation[2] * first.rotation[2] + t.rotation[3] * first.rotation[3] < 0 ? -1 : 1;
    for (let i = 0; i < 4; i++) sum[i]! += sign * t.rotation[i]!;
  }
  const len = Math.hypot(sum[0]!, sum[1]!, sum[2]!, sum[3]!) || 1;
  const n = list.length;
  const r4 = (v: number): number => Math.round((v / len) * 10000) / 10000;
  return {
    rotation: [r4(sum[0]!), r4(sum[1]!), r4(sum[2]!), r4(sum[3]!)],
    palm: [list.reduce((a, t) => a + t.palm[0], 0) / n, list.reduce((a, t) => a + t.palm[1], 0) / n, list.reduce((a, t) => a + t.palm[2], 0) / n],
    size: list.reduce((a, t) => a + t.size, 0) / n,
  };
}

/**
 * Where an item goes in a hand of a figure with the Mixamo rig. The examples of the same item come first (their mean is the grip), then those of another item of the same kind (the same hand pose
 * with this item's grip point in the palm), then the built-in grip of the kind (`builtin`: only the Mixamo rigs have them). Null when the item is unknown or nothing is there for it.
 */
export function autoGrip(item: string, hand: Hand, examples: readonly Example[], builtin = true): GripSlot | null {
  const socket = SOCKETS[item];
  if (!socket) return null;
  const known = examples.filter((e) => SOCKETS[e.item]);
  const same = known.filter((e) => e.item === item);
  const kind = known.filter((e) => SOCKETS[e.item]!.kind === socket.kind);
  const picked = same.length ? same : kind;
  if (picked.length) return slotOf(averageTemplates(picked.map((e) => templateOf(e.slot, SOCKETS[e.item]!))), item, socket);
  const built = builtin ? BUILTIN_GRIPS[hand][socket.kind] : undefined;
  if (!built) return null;
  return slotOf(templateOf(built.slot, SOCKETS[built.item]!), item, socket);
}
