import type { Effects, SpawnSpec } from "./fx";
import { EMIT_GLINTS, MONSTER_EMITTERS, MONSTER_STRIKES, STATIC_LUNGE, type Emit, type Rgb, type Spot, type Strike } from "./monsterEmitters";
import type { AuraBody } from "./monsterFx";
import type { MonsterRenderer } from "./monsters";

/** Monsters this close to the party (units) work their effects; the others are out of sight. */
const REACH = 24;
/** The share of the way a lunge covers when the monster is a static model (the rest of the table is for the animated ones). */
export const STATIC_REACH_SHARE = 0.5;
/** How long the record of a blow is kept (seconds): the windows of the emitters lie inside it. */
const STRIKE_KEEP = 4;

interface V3 {
  x: number;
  y: number;
  z: number;
}

/**
 * The effects of the monsters of Fantastic Islands (1.4.0, `render/monsterEmitters.ts` holds the data): what they let off their bodies all the time (fire on the floor round the feet, clouds, blinking glints, motes that circle a
 * hand) and what they do when they strike (a lunge, a cloud that wraps the party, a stream of particles that flies at it). The game hands every blow to `strike` (the fight and the showcase alike) and runs `tick` every frame.
 */
export class MonsterEffects {
  private clock = 0;
  /** The blows that are going on, by view uid: when they started. */
  private readonly struck = new Map<string, number>();
  /** What is yet to happen: the particles of a stream leave one after the other. */
  private queue: { at: number; uid: string; run: () => void }[] = [];

  /**
   * `party` is where the party's eyes are (null when there is none); `enabled` says whether the effects of this version are on (Fantastic Islands only).
   */
  constructor(
    private readonly monsters: MonsterRenderer,
    private readonly fx: Effects,
    private readonly party: () => V3 | null,
    private readonly enabled: () => boolean,
  ) {}

  /** Forgets what is going on (a scene change). */
  clear(): void {
    this.queue = [];
    this.struck.clear();
  }

  /** True when the monster has something to show at its blow (the showcase and the game call `strike` for every one). */
  static strikes(defId: number): boolean {
    return MONSTER_STRIKES[defId] !== undefined || (MONSTER_EMITTERS[defId]?.some((e) => e.window !== undefined) ?? false);
  }

  /** The blow of a monster: its lunge, its clouds and streams, and the start of the windows of its emitters. */
  strike(uid: string, defId: number): void {
    if (!this.enabled()) return;
    this.struck.set(uid, this.clock);
    const own = MONSTER_STRIKES[defId] ?? [];
    for (const s of own) this.begin(uid, s);
    // (1.4.1: a static monster has no attack clip, so it comes at the party and back unless its own table has a lunge)
    if (this.monsters.isStatic(uid) && !own.some((s) => s.k === "lunge")) this.begin(uid, STATIC_LUNGE);
  }

  private begin(uid: string, s: Strike): void {
    switch (s.k) {
      case "lunge":
        // (1.4.1, the user: a static monster, which has no clip to show a blow, comes only half as far as the table says; the animated ones with a lunge keep their way)
        this.monsters.lunge(uid, s.seconds, this.monsters.isStatic(uid) ? s.reach * STATIC_REACH_SHARE : s.reach, s.gap, s.spins ?? 0, s.hold ?? 0.2);
        break;
      case "envelop":
        this.later(uid, s.after ?? 0, () => this.envelop(uid, s));
        break;
      case "stream": {
        const from = Array.isArray(s.from) ? (s.from as readonly Spot[]) : [s.from as Spot];
        for (let i = 0; i < s.count; i++) this.later(uid, (s.delay ?? 0) + (s.over * i) / Math.max(1, s.count), () => this.shoot(uid, s, from, i));
        break;
      }
      case "muzzle":
        for (let b = 0; b < s.bursts; b++) this.later(uid, (s.delay ?? 0) + b * s.gap, () => this.muzzle(uid, s));
        break;
    }
  }

  private later(uid: string, seconds: number, run: () => void): void {
    if (seconds <= 0) run();
    else this.queue.push({ at: this.clock + seconds, uid, run });
  }

  private pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.fx.rand() * list.length)]!;
  }

  /** The party's place and the horizontal unit vector from it to the monster (the way the cloud of a monster that wraps the party comes from). */
  private towardsMonster(uid: string): { party: V3; dir: { x: number; z: number } } | null {
    const party = this.party();
    const m = this.monsters.anchor(uid);
    if (!party || !m) return null;
    const dx = m.x - party.x;
    const dz = m.z - party.z;
    const d = Math.hypot(dx, dz) || 1;
    return { party, dir: { x: dx / d, z: dz / d } };
  }

  /** A cloud that wraps the party: puffs round its eyes, in front of them and beside them, swelling and thinning out. */
  private envelop(uid: string, s: Extract<Strike, { k: "envelop" }>): void {
    if (!this.fx.shown) return;
    const w = this.towardsMonster(uid);
    if (!w) return;
    const r = this.fx.rand;
    const { party, dir } = w;
    const side = { x: -dir.z, z: dir.x };
    for (let i = 0; i < s.count; i++) {
      // (from just in front of the eyes to a few steps towards the monster, wide enough to reach past the edges of the picture)
      const away = 0.5 + r() * 3;
      const across = (r() - 0.5) * (1.6 + away * 1.6);
      const up = (r() - 0.5) * (1.4 + away * 0.7);
      const size = s.size * (0.7 + r() * 0.6);
      this.fx.spawn({
        kind: "smoke", x: party.x + dir.x * away + side.x * across, y: party.y - 0.15 + up, z: party.z + dir.z * away + side.z * across, vx: (r() - 0.5) * 0.2, vy: 0.04 + r() * 0.1, vz: (r() - 0.5) * 0.2,
        life: s.life * (0.8 + r() * 0.4), size0: size * 0.6, size1: size * 1.5, peak: s.peak, tint: this.pick(s.tints), delay: r() * 0.35, minLight: 0.9,
      });
    }
  }

  /** One particle of a stream: it leaves a spot of the monster and flies to the party's eyes. */
  private shoot(uid: string, s: Extract<Strike, { k: "stream" }>, from: readonly Spot[], index: number): void {
    if (!this.fx.shown) return;
    const party = this.party();
    const at = this.monsters.spotWorld(uid, this.pick(from));
    if (!party || !at) return;
    const r = this.fx.rand;
    const spread = s.spread ?? 0.25;
    const aim = { x: party.x + (r() - 0.5) * spread * 2, y: party.y - 0.3 + (r() - 0.5) * spread * 1.4, z: party.z + (r() - 0.5) * spread * 2 };
    let x = at.x;
    let y = at.y;
    let z = at.z;
    if (s.swirl) {
      // (the particles leave on a ring round the line of flight, each a step further round than the one before: a corkscrew)
      const ax = aim.x - x;
      const az = aim.z - z;
      const len = Math.hypot(ax, az) || 1;
      const a = index * 0.9;
      const lateral = Math.cos(a) * s.swirl;
      x += (-az / len) * lateral;
      z += (ax / len) * lateral;
      y += Math.sin(a) * s.swirl;
    }
    const vx = (aim.x - x) / s.flight;
    const vy = (aim.y - y) / s.flight;
    const vz = (aim.z - z) / s.flight;
    const base = { x, y, z, vx, vy, vz, life: s.flight * 1.4, size0: s.size0, size1: s.size1, ...(s.peak !== undefined ? { peak: s.peak } : {}), tint: this.pick(s.tints) };
    if (s.style === "cloud") this.fx.spawn({ ...base, kind: "smoke", minLight: 0.9 });
    else if (s.style === "glint") this.fx.spawn({ ...base, kind: "glint", cell: this.pick(s.cells ?? EMIT_GLINTS) });
    else if (s.style === "ring") this.fx.spawn({ ...base, kind: "puff", cell: this.pick(s.cells ?? [37]) });
    else this.fx.spawn({ ...base, kind: "puff", cell: this.pick(s.cells ?? [32, 33, 34]) });
  }

  /** A burst of fire at the muzzles of a weapon: a flash and a few sparks leaving the spots in the way the monster faces. */
  private muzzle(uid: string, s: Extract<Strike, { k: "muzzle" }>): void {
    if (!this.fx.shown) return;
    const r = this.fx.rand;
    const body = this.monsters.anchor(uid);
    const party = this.party();
    for (const spot of s.at) {
      const at = this.monsters.spotWorld(uid, spot);
      if (!at || !body || !party) continue;
      const dx = party.x - at.x;
      const dz = party.z - at.z;
      const d = Math.hypot(dx, dz) || 1;
      const fx = dx / d;
      const fz = dz / d;
      this.fx.spawn({ kind: "puff", cell: 15, x: at.x, y: at.y, z: at.z, vx: fx * 0.6, vz: fz * 0.6, life: 0.22, size0: s.size * 1.6, size1: s.size * 0.8, peak: 1, tint: [1, 0.78, 0.3] });
      this.fx.spawn({ kind: "puff", cell: 32, x: at.x + fx * 0.05, y: at.y, z: at.z + fz * 0.05, vx: fx * 1.6, vy: (r() - 0.5) * 0.3, vz: fz * 1.6, life: 0.3, size0: s.size, size1: s.size * 1.7, peak: 0.9, tint: [1, 0.5, 0.12] });
      for (let i = 0; i < 3; i++) {
        this.fx.spawn({ kind: "puff", cell: 1, x: at.x, y: at.y, z: at.z, vx: fx * (2.5 + r() * 2) + (r() - 0.5) * 0.8, vy: (r() - 0.5) * 1.2, vz: fz * (2.5 + r() * 2) + (r() - 0.5) * 0.8, life: 0.25 + r() * 0.15, size0: s.size * 0.5, size1: s.size * 0.2, peak: 1, tint: [1, 0.85, 0.4] });
      }
    }
  }

  /** Every frame: the queue of what comes later, then the emitters of every monster of the table that is in reach. */
  tick(dt: number): void {
    this.clock += dt;
    if (this.queue.length > 0) {
      const due = this.queue.filter((q) => q.at <= this.clock);
      if (due.length > 0) {
        this.queue = this.queue.filter((q) => q.at > this.clock);
        for (const q of due) q.run();
      }
    }
    for (const [uid, at] of this.struck) if (this.clock - at > STRIKE_KEEP) this.struck.delete(uid);
    if (!this.enabled() || !this.fx.shown) return;
    const party = this.party();
    if (!party) return;
    for (const body of this.monsters.bodies((id) => MONSTER_EMITTERS[id] !== undefined)) {
      if (Math.hypot(body.x - party.x, body.z - party.z) > REACH) continue;
      const struck = this.struck.get(body.uid);
      const age = struck === undefined ? undefined : this.clock - struck;
      for (const e of MONSTER_EMITTERS[body.defId]!) {
        if (e.window && (age === undefined || age < e.window[0] || age > e.window[1])) continue;
        this.emit(e, body, party, dt);
      }
    }
  }

  /** How many particles an emitter lets out this frame: the rate times the time, the rest of it a chance. */
  private count(rate: number, dt: number): number {
    const x = rate * dt;
    const n = Math.floor(x);
    return n + (this.fx.rand() < x - n ? 1 : 0);
  }

  private emit(e: Emit, b: AuraBody & { uid: string; defId: number }, party: V3, dt: number): void {
    const r = this.fx.rand;
    const sc = Math.min(2.2, Math.max(0.6, b.height / 1.8));
    const tint = (): Rgb => this.pick(e.tints);
    // where: the places of a point emitter, or one random place on the feet's ring or the skin per particle
    const spots: Spot[] = e.at === "feet" || e.at === "skin" ? [] : Array.isArray(e.at) ? [...(e.at as readonly Spot[])] : [e.at as Spot];
    const jitter = (v: number): number => (r() - 0.5) * 2 * v;
    const place = (): V3 | null => {
      if (e.at === "feet") {
        const [lo, hi] = e.ring ?? [0.3, 1];
        const a = r() * Math.PI * 2;
        const rad = b.radius * (lo + (hi - lo) * r());
        return { x: b.x + Math.cos(a) * rad, y: b.ground + 0.04 + r() * 0.2 * sc, z: b.z + Math.sin(a) * rad };
      }
      if (e.at === "skin") {
        const [lo, hi] = e.between ?? [0.1, 0.9];
        // (the side the party sees: a point on the far side of the body would be hidden by it)
        const a = e.front ? Math.atan2(party.z - b.z, party.x - b.x) + jitter(1.1) : r() * Math.PI * 2;
        const rad = b.radius * (0.9 + 0.4 * r());
        return { x: b.x + Math.cos(a) * rad, y: b.floor + b.height * (lo + (hi - lo) * r()), z: b.z + Math.sin(a) * rad };
      }
      return null;
    };
    const pointsOf = (): V3[] => {
      if (spots.length === 0) return [];
      const out: V3[] = [];
      for (const s of spots) {
        const p = this.monsters.spotWorld(b.uid, s);
        if (p) out.push(p);
      }
      return out;
    };
    const free = e.at === "feet" || e.at === "skin";
    const points = free ? [] : pointsOf();
    if (!free && points.length === 0) return;
    const spread = e.spread ?? 0;
    const rise = e.rise ?? 0;
    const peak = e.peak ?? 1;

    switch (e.style) {
      case "glint": {
        for (const src of free ? [null] : points) {
          for (let n = this.count(e.rate, dt); n > 0; n--) {
            const at = free ? place() : src;
            if (!at) continue;
            this.fx.spawn({
              kind: "glint", cell: this.pick(e.cells ?? EMIT_GLINTS), x: at.x + jitter(spread), y: at.y + jitter(spread), z: at.z + jitter(spread), vx: jitter(0.06), vy: rise * (0.6 + 0.8 * r()), vz: jitter(0.06),
              life: e.life * (0.7 + 0.6 * r()), size0: e.size * (0.7 + 0.6 * r()), size1: e.size * 0.6, peak, tint: tint(),
            });
          }
        }
        break;
      }
      case "cloud": {
        const grow = e.grow ?? 2.2;
        for (const src of free ? [null] : points) {
          for (let n = this.count(e.rate, dt); n > 0; n--) {
            const p = free ? place() : src;
            if (!p) continue;
            // (clouds at the feet drift outward and rise a little; the ones of a point rise and drift off sideways)
            const a = Math.atan2(p.z - b.z, p.x - b.x);
            const out = e.at === "feet" ? 0.12 : 0;
            this.fx.spawn({
              kind: "smoke", x: p.x + jitter(spread), y: p.y + jitter(spread * 0.5), z: p.z + jitter(spread), vx: Math.cos(a) * out + jitter(0.05), vy: rise * (0.7 + 0.6 * r()), vz: Math.sin(a) * out + jitter(0.05),
              life: e.life * (0.7 + 0.6 * r()), size0: e.size * sc * (0.7 + 0.6 * r()), size1: e.size * sc * grow * (0.8 + 0.4 * r()), peak, tint: tint(), minLight: 0.7,
            });
          }
        }
        break;
      }
      case "fire": {
        for (let n = this.count(e.rate * sc, dt); n > 0; n--) {
          const p = place();
          if (!p) break;
          const h = e.size * sc * (0.7 + 0.6 * r());
          this.fx.spawn({ kind: "flame", x: p.x, y: b.ground + 0.02, z: p.z, vy: rise, life: e.life * (0.7 + 0.6 * r()), size0: h, size1: h * 0.7, peak, tint: e.tints[0] ? tint() : [1, 1, 1] });
        }
        break;
      }
      case "orbit": {
        const turns = e.turns ?? 1;
        const rad = e.radius ?? 0.3;
        for (const at of points) {
          // (the circle stands upright in the picture the party sees: its plane is the one across the line from the party to the spot)
          const dx = at.x - party.x;
          const dz = at.z - party.z;
          const d = Math.hypot(dx, dz) || 1;
          const sx = -dz / d;
          const sz = dx / d;
          for (let n = this.count(e.rate, dt); n > 0; n--) {
            // (the motes leave the circle at the point the turning light has reached, so that they trace it; several lights turn at once)
            const a = this.clock * turns * Math.PI * 2 + (n % 3) * 2.09 + r() * 0.35;
            const c = Math.cos(a) * rad;
            this.fx.spawn({
              kind: "puff", cell: this.pick(e.cells ?? [26, 0]), x: at.x + sx * c - (dx / d) * 0.12, y: at.y + Math.sin(a) * rad, z: at.z + sz * c - (dz / d) * 0.12, vy: rise, life: e.life * (0.7 + 0.6 * r()),
              size0: e.size * (0.8 + 0.4 * r()), size1: e.size * 0.4, peak, tint: tint(),
            });
          }
        }
        break;
      }
      case "drop": {
        for (let n = this.count(e.rate * sc, dt); n > 0; n--) {
          const p = place();
          if (!p) break;
          this.fx.spawn({ kind: "puff", cell: this.pick(e.cells ?? [3]), x: p.x, y: p.y, z: p.z, vx: jitter(0.06), life: e.life, size0: e.size, size1: e.size * 0.8, peak, tint: tint(), fall: 0.9, floor: b.ground });
        }
        break;
      }
      case "sweep": {
        const from = spots[0];
        if (!from || !e.to) break;
        const a = this.monsters.spotWorld(b.uid, from);
        const z = this.monsters.spotWorld(b.uid, e.to);
        if (!a || !z) break;
        // (a light that runs to and fro along the line: where it is now is a bright core, where it was a moment ago a dimmer trail)
        const u = 0.5 + 0.5 * Math.sin((this.clock * Math.PI * 2) / (e.period ?? 1.6));
        // (with a spot in the middle the way is the arc through the three spots, the visor's bend: Lagrange's weights of the ends and the middle, which add up to 1)
        const m = e.via ? this.monsters.spotWorld(b.uid, e.via) : null;
        const wa = m ? 2 * (u - 0.5) * (u - 1) : 1 - u;
        const wm = m ? -4 * u * (u - 1) : 0;
        const wz = m ? 2 * u * (u - 0.5) : u;
        for (let n = this.count(e.rate, dt); n > 0; n--) {
          const at = (k: "x" | "y" | "z"): number => a[k] * wa + (m ? m[k] * wm : 0) + z[k] * wz;
          this.fx.spawn({ kind: "puff", cell: 26, x: at("x"), y: at("y"), z: at("z"), life: e.life, size0: e.size, size1: e.size * 0.35, peak, tint: tint() });
        }
        break;
      }
      case "candle": {
        for (const at of points) {
          if (!e.smokeOnly) {
            for (let n = this.count(e.rate, dt); n > 0; n--) {
              const h = (e.flame ?? 0.4) * (0.85 + 0.3 * r());
              this.fx.spawn({ kind: "flame", x: at.x + jitter(0.01), y: at.y, z: at.z + jitter(0.01), life: e.life, size0: h, size1: h * 0.8, peak, tint: [1, 1, 1] });
            }
          }
          // (the smoke rises over the flame, grey and thin)
          for (let n = this.count(e.rate * 0.3, dt); n > 0; n--) {
            this.fx.spawn({ kind: "smoke", x: at.x + jitter(0.02), y: at.y + (e.flame ?? 0.4) * 0.9, z: at.z + jitter(0.02), vx: jitter(0.08), vy: 0.35 + r() * 0.25, vz: jitter(0.08), life: 1.8 + r() * 0.8, size0: 0.1, size1: 0.45, peak: 0.45, tint: [0.7, 0.7, 0.72], minLight: 0.8 });
          }
        }
        break;
      }
    }
  }
}
