/**
 * Finds the standard axes of a weapon or shield from the points of its model, so that the grip editor's auto position can put any item of a kind into a hand the way another one was put there:
 * the models do not agree about which way they point (the sword of the Paladin has its blade at +y, the dark sword, the sapphire sword and the dagger at -y). No Babylon, no DOM: a tool
 * (`tools/dev/detect-sockets.ts`) reads the model files and writes `equipment-geometry.json`, a test reads them again and says when the file is out of date.
 *
 * The long axis is the one with the largest extent. Along it the widest slice is the guard of a sword or the head of an axe, a hammer, a staff or a scythe. A blade points away from its guard (the
 * handle lies between the guard and the near end), the head of the others lies at the guard. The width axis is the other axis that is wider at the guard.
 */
export type Vec3 = [number, number, number];

export type DetectKind = "blade" | "staff" | "axe" | "hammer" | "scythe" | "bow" | "shield" | "rifle";

export interface DetectedSocket {
  /** The point of the item that lies in the palm, in item units. */
  grip: Vec3;
  /** The unit axis that points to the tip of a blade or the head of the others. */
  tip: Vec3;
  /** The unit axis along the guard or the head, the same sign as the model's own axis. */
  width: Vec3;
}

const BINS = 40;
const r3 = (n: number): number => Math.round(n * 100) / 100 + 0;

/**
 * A rifle is long and thin at the muzzle, the stock at the other end is deeper: the tip points to the thinner end (the cross extent of the outer fifth at each end decides). It is carried at the middle
 * of its length, the cross coordinates in the middle of the points there; the width axis is the one along which the rifle is deeper (the height of the stock), so that two rifles that lie differently in
 * their files still agree once turned into the standard frame.
 */
function detectRifle(points: readonly Vec3[], lo: Vec3, hi: Vec3, axis: number, others: number[], unit: (a: number, sign: number) => Vec3): DetectedSocket {
  const length = hi[axis]! - lo[axis]!;
  const cross = (from: number, to: number): number => {
    const q = points.filter((p) => p[axis]! >= from && p[axis]! <= to);
    return q.length ? Math.max(...others.map((o) => Math.max(...q.map((p) => p[o]!)) - Math.min(...q.map((p) => p[o]!)))) : 0;
  };
  const nearLo = cross(lo[axis]!, lo[axis]! + length / 5);
  const nearHi = cross(hi[axis]! - length / 5, hi[axis]!);
  const tip = unit(axis, nearHi < nearLo ? 1 : -1);
  const middle = points.filter((p) => Math.abs(p[axis]! - (lo[axis]! + hi[axis]!) / 2) <= length / 10);
  const grip: Vec3 = [0, 0, 0];
  grip[axis] = (lo[axis]! + hi[axis]!) / 2;
  for (const o of others) {
    const v = (middle.length ? middle : points).map((p) => p[o]!);
    grip[o] = (Math.min(...v) + Math.max(...v)) / 2;
  }
  const deep = others.map((o) => hi[o]! - lo[o]!);
  return { grip: [r3(grip[0]!), r3(grip[1]!), r3(grip[2]!)], tip, width: unit(deep[1]! > deep[0]! * 1.0001 ? others[1]! : others[0]!, 1) };
}

export function detectSocket(points: readonly Vec3[], kind: DetectKind): DetectedSocket {
  const lo: Vec3 = [Infinity, Infinity, Infinity];
  const hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of points) for (let a = 0; a < 3; a++) {
    lo[a] = Math.min(lo[a]!, p[a]!);
    hi[a] = Math.max(hi[a]!, p[a]!);
  }
  const ext = [0, 1, 2].map((a) => hi[a]! - lo[a]!);
  const axis = ext.indexOf(Math.max(...ext));
  const others = [0, 1, 2].filter((a) => a !== axis);
  const unit = (a: number, sign: number): Vec3 => [a === 0 ? sign : 0, a === 1 ? sign : 0, a === 2 ? sign : 0];
  if (kind === "bow" || kind === "shield") return { grip: [0, 0, 0], tip: unit(axis, 1), width: unit(others[0]!, 1) };
  if (kind === "rifle") return detectRifle(points, lo, hi, axis, others, unit);

  const length = ext[axis]!;
  const bin = (p: Vec3): number => Math.min(BINS - 1, Math.floor(((p[axis]! - lo[axis]!) / length) * BINS));
  const slices = Array.from({ length: BINS }, () => ({ lo: [Infinity, Infinity], hi: [-Infinity, -Infinity], n: 0 }));
  for (const p of points) {
    const s = slices[bin(p)]!;
    others.forEach((o, i) => {
      s.lo[i] = Math.min(s.lo[i]!, p[o]!);
      s.hi[i] = Math.max(s.hi[i]!, p[o]!);
    });
    s.n++;
  }
  const span = slices.map((s) => (s.n ? Math.max(s.hi[0]! - s.lo[0]!, s.hi[1]! - s.lo[1]!) : 0));
  const maxSpan = Math.max(...span);
  const minSpan = Math.min(...span.filter((v) => v > 0));
  const widest = span.map((v, i) => (v >= 0.85 * maxSpan ? i : -1)).filter((i) => i >= 0);
  const at = (b: number): number => lo[axis]! + (length * b) / BINS;
  const guardLo = at(widest[0]!);
  const guardHi = at(widest[widest.length - 1]! + 1);
  const guard = (guardLo + guardHi) / 2;
  // which axis is wider at the guard
  const wide = others.map((o) => {
    const q = points.filter((p) => widest.includes(bin(p)));
    return Math.max(...q.map((p) => p[o]!)) - Math.min(...q.map((p) => p[o]!));
  });
  const widthAxis = wide[1]! > wide[0]! * 1.0001 ? others[1]! : others[0]!;
  const widthPoints = points.filter((p) => widest.includes(bin(p)));

  // a blade points away from its guard; a head lies at it; without a head (a plain staff) the model's own +axis stays
  const nearLo = guard - lo[axis]! < hi[axis]! - guard;
  const headed = maxSpan / minSpan > 1.8;
  const towardHi = kind === "blade" ? nearLo : headed ? !nearLo : true;
  const tip = unit(axis, towardHi ? 1 : -1);

  // the grip: a blade is held on the middle of its handle (between the guard's near edge and the pommel end), a staff in the middle, the others at the foot of the haft
  const foot = towardHi ? lo[axis]! : hi[axis]!;
  const toward = towardHi ? 1 : -1;
  let along: number;
  let from = lo[axis]!;
  let to = hi[axis]!;
  if (kind === "blade") {
    // the handle runs from the guard's near edge to the pommel: the pommel is where the slices swell past 1.5 times the thinnest of them, the fist lies in the middle of what is left
    const edge = towardHi ? guardLo : guardHi;
    const handle = span.map((v, i) => ({ v, mid: at(i) + length / BINS / 2 })).filter((s) => s.v > 0 && (foot < edge ? s.mid > foot && s.mid < edge : s.mid < foot && s.mid > edge));
    const thin = Math.min(...handle.map((s) => s.v));
    const bare = handle.filter((s) => s.v <= 1.5 * thin).map((s) => s.mid);
    const near = bare.length ? (foot < edge ? Math.min(...bare) : Math.max(...bare)) : foot;
    along = (near + edge) / 2;
    [from, to] = near < edge ? [near, edge] : [edge, near];
  } else if (kind === "staff") {
    along = (lo[axis]! + hi[axis]!) / 2;
    from = lo[axis]! + length / 3;
    to = hi[axis]! - length / 3;
  } else if (kind === "scythe") {
    along = foot + toward * length * 0.3;
    [from, to] = towardHi ? [foot, foot + length * 0.3] : [foot - length * 0.3, foot];
  } else {
    along = foot + toward * length * 0.05;
    [from, to] = towardHi ? [foot, foot + length * 0.25] : [foot - length * 0.25, foot];
  }
  // the cross coordinates: the middle of the points of the handle or shaft (a shaft that lies beside the origin, like the scythe's, is held where it is)
  const shaft = points.filter((p) => p[axis]! >= from && p[axis]! <= to);
  const grip: Vec3 = [0, 0, 0];
  grip[axis] = along;
  for (const o of others) {
    const v = shaft.map((p) => p[o]!);
    grip[o] = v.length ? (Math.min(...v) + Math.max(...v)) / 2 : 0;
  }
  // an axe or a scythe has its head on one side of the shaft: the width axis points there (a symmetric guard keeps +, so that noise cannot turn it)
  const side = widthPoints.map((p) => p[widthAxis]!);
  const reach = [Math.max(...side) - grip[widthAxis]!, grip[widthAxis]! - Math.min(...side)];
  const width = unit(widthAxis, reach[1]! > reach[0]! + 0.1 * (reach[0]! + reach[1]!) ? -1 : 1);
  return { grip: [r3(grip[0]!), r3(grip[1]!), r3(grip[2]!)], tip, width };
}
