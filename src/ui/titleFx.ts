import { resolveAsset } from "../assets/pack";
import { FX_FILES, PARTICLE_CELLS, PARTICLE_GRID } from "../render/fxSheets";

/**
 * The life on the title picture of Fantastic Islands (bug_fix_85, an attempt the user may have taken off again): a canvas over the picture, drawn in the picture's own pixels (1672 x 941) so that the
 * effects stay on their islands whatever the window. A white cloud with snowflakes crosses the ice islands every now and then, a cloud of sand with blowing grains the desert, green bubbles rise
 * from the swamps, a rain cloud with drops crosses the meadow island, turquoise glints twinkle on the logo, the volcano smokes and now and then throws a few pieces of lava, which fall into the
 * sea and rise from it as clouds of steam. Nothing here touches the game: no `Math.random` rule applies to the interface, and everything stops with `stop`.
 */

export interface TitleFxBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface TitleFx {
  stop(): void;
}

/** The picture's size: every number below is a pixel of it. */
const W = 1672;
const H = 941;

type Rgb = readonly [number, number, number];
const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
const rgba = (c: Rgb, a: number): string => `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
/** Rises and falls over a life from 0 to 1: `fade` of the life to come in and the same to go out. */
const envelope = (t: number, fade = 0.2): number => Math.min(1, t / fade, (1 - t) / fade);

/** A region of the picture a cloud crosses, and the ground its precipitation falls to. */
interface Channel {
  kind: "snow" | "sand" | "rain";
  /** The stretch the cloud crosses (x) and its height (y of the middle). */
  x0: number;
  x1: number;
  y: number;
  /** Where the precipitation ends: the top and the bottom of the island under the cloud. */
  groundY0: number;
  groundY1: number;
  /** Seconds to the next cloud, the range it is drawn from afterwards, and the width of the cloud. */
  next: number;
  every: readonly [number, number];
  width: number;
}

const CHANNELS: Channel[] = [
  { kind: "snow", x0: 90, x1: 720, y: 255, groundY0: 290, groundY1: 380, next: 2.5, every: [14, 24], width: 300 },
  { kind: "snow", x0: 880, x1: 1260, y: 290, groundY0: 320, groundY1: 410, next: 11, every: [16, 26], width: 260 },
  { kind: "sand", x0: 10, x1: 560, y: 480, groundY0: 470, groundY1: 590, next: 6, every: [16, 26], width: 340 },
  { kind: "rain", x0: 1050, x1: 1480, y: 450, groundY0: 520, groundY1: 620, next: 8.5, every: [18, 28], width: 300 },
];

const CLOUD_COLOUR: Record<Channel["kind"], Rgb> = { snow: [238, 246, 255], sand: [226, 188, 100], rain: [112, 126, 150] };
const CLOUD_ALPHA: Record<Channel["kind"], number> = { snow: 0.38, sand: 0.38, rain: 0.52 };

/** Where the swamps bubble: a box each (x0, y0, x1, y1). */
const SWAMPS: readonly (readonly [number, number, number, number])[] = [
  [930, 300, 1500, 400],
  [90, 690, 400, 830],
  [1230, 690, 1580, 810],
  [1150, 470, 1420, 600],
];

/** The crater of the volcano, and the ranges in the sea where the lava falls (x0, x1, y0, y1). */
const CRATER = { x: 818, y: 362 };
const SEAS: readonly (readonly [number, number, number, number])[] = [
  [470, 590, 470, 560],
  [1050, 1170, 440, 520],
  [640, 960, 545, 600],
];
const GRAVITY = 330;

interface Cloud {
  channel: Channel;
  x: number;
  t: number;
  dur: number;
  puffs: { dx: number; dy: number; r: number }[];
}
interface Mote {
  /** What it is: a flake, a grain of sand, a drop of rain, a bubble, a glint, a lump of lava. */
  kind: "flake" | "grain" | "drop" | "bubble" | "glint" | "lava";
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  life: number;
  size: number;
  phase: number;
  /** Rain: the y it lands at. Lava: where it falls into the sea. */
  endY?: number;
  endX?: number;
  trail?: { x: number; y: number }[];
  cell?: number;
}
interface Puff {
  kind: "smoke" | "steam" | "flash" | "ring" | "mist";
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  life: number;
  r0: number;
  r1: number;
  /** Mist: its colour. */
  colour?: Rgb;
}

/** Starts the animation on `host` (the title element); `box` says where the picture is on the screen. `level` "low" draws half as many particles. */
export function startTitleFx(host: HTMLElement, box: () => TitleFxBox, level: "off" | "low" | "full"): TitleFx {
  const canvas = document.createElement("canvas");
  canvas.className = "title-fx";
  host.prepend(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) return { stop: () => canvas.remove() };
  // "off": no animation, but the soft edge of the picture stays
  const still = level === "off";
  const rate = level === "low" ? 0.5 : 1;

  // the particle sheet: tinted copies of the cells it draws are made once
  let sheet: HTMLImageElement | null = null;
  const image = new Image();
  image.onload = () => (sheet = image);
  image.src = resolveAsset(FX_FILES.particles);
  const tinted = new Map<string, HTMLCanvasElement>();
  const sprite = (cell: number, colour: Rgb): HTMLCanvasElement | null => {
    if (!sheet) return null;
    const key = `${cell}:${colour.join(",")}`;
    let c = tinted.get(key);
    if (!c) {
      const size = sheet.naturalWidth / PARTICLE_GRID;
      c = document.createElement("canvas");
      c.width = c.height = size;
      const g = c.getContext("2d")!;
      g.drawImage(sheet, (cell % PARTICLE_GRID) * size, Math.floor(cell / PARTICLE_GRID) * size, size, size, 0, 0, size, size);
      g.globalCompositeOperation = "source-atop";
      g.fillStyle = rgba(colour, 1);
      g.fillRect(0, 0, size, size);
      tinted.set(key, c);
    }
    return c;
  };

  const clouds: Cloud[] = [];
  const motes: Mote[] = [];
  const puffs: Puff[] = [];
  const channels = CHANNELS.map((c) => ({ ...c }));
  let smokeIn = 0.4;
  let sparkleIn = 0.3;
  let eruptionIn = 3.5;
  let mistIn = 0;
  const bubbleIn = SWAMPS.map(() => rand(0, 1));

  const startCloud = (channel: Channel): void => {
    const w = channel.width * rand(0.85, 1.2);
    const puffsOf = Array.from({ length: 9 }, () => ({ dx: rand(-0.5, 0.5) * w, dy: rand(-0.16, 0.16) * w, r: rand(0.17, 0.3) * w }));
    clouds.push({ channel: { ...channel, width: w }, x: channel.x0 - w / 2, t: 0, dur: rand(13, 18), puffs: puffsOf });
  };

  const erupt = (): void => {
    puffs.push({ kind: "flash", x: CRATER.x, y: CRATER.y, vx: 0, vy: 0, t: 0, life: 0.7, r0: 14, r1: 60 });
    const count = Math.round(rand(8, 14) * rate + 2);
    for (let i = 0; i < count; i++) {
      const sea = pick(SEAS);
      const endX = rand(sea[0], sea[1]);
      const endY = rand(sea[2], sea[3]);
      const flight = rand(1.8, 2.5);
      const x = CRATER.x + rand(-8, 8);
      const y = CRATER.y + rand(-4, 4);
      motes.push({
        kind: "lava", x, y, vx: (endX - x) / flight, vy: (endY - y - 0.5 * GRAVITY * flight * flight) / flight, t: 0, life: flight, size: rand(2.6, 5.4), phase: 0, endX, endY, trail: [],
      });
    }
    for (let i = 0; i < 4; i++) puffs.push({ kind: "smoke", x: CRATER.x + rand(-10, 10), y: CRATER.y - 6, vx: rand(-14, 22), vy: rand(-46, -26), t: 0, life: rand(3.5, 5), r0: 12, r1: 46 });
  };

  const newMist = (age: number): Puff => {
    const life = rand(5, 8);
    return { kind: "mist", x: rand(690, 980), y: rand(745, 805), vx: rand(-9, 9), vy: rand(-9, -3), t: age * life, life, r0: rand(26, 40), r1: rand(60, 95), colour: Math.random() < 0.5 ? [238, 230, 250] : [168, 120, 214] };
  };
  // the mist is there from the first picture on
  for (let i = 0; i < (still ? 0 : Math.round(18 * rate)); i++) puffs.push(newMist(Math.random() * 0.8));

  const update = (dt: number): void => {
    // the clouds of the four islands come and go
    for (const channel of channels) {
      channel.next -= dt;
      if (channel.next <= 0 && !clouds.some((c) => c.channel.x0 === channel.x0 && c.channel.kind === channel.kind)) {
        startCloud(channel);
        channel.next = rand(channel.every[0], channel.every[1]);
      } else if (channel.next <= 0) channel.next = 2;
    }
    for (const cloud of clouds) {
      cloud.t += dt / cloud.dur;
      cloud.x = cloud.channel.x0 - cloud.channel.width / 2 + cloud.t * (cloud.channel.x1 - cloud.channel.x0 + cloud.channel.width);
      const e = envelope(cloud.t, 0.18);
      if (e <= 0.25) continue;
      const { kind, y, groundY0, groundY1, width } = cloud.channel;
      const spread = width * 0.34;
      if (kind === "snow" && Math.random() < dt * 26 * rate * e) {
        const x = cloud.x + rand(-spread, spread);
        motes.push({ kind: "flake", x, y: y + rand(10, 40), vx: rand(-6, 6), vy: rand(22, 40), t: 0, life: rand(2.6, 4.2), size: rand(6, 12), phase: rand(0, 6.28), endY: rand(groundY0, groundY1) });
      } else if (kind === "sand" && Math.random() < dt * 40 * rate * e) {
        motes.push({ kind: "grain", x: cloud.x + rand(-spread, spread), y: y + rand(-26, 70), vx: rand(110, 200), vy: rand(-8, 8), t: 0, life: rand(1.1, 2), size: rand(1.4, 2.6), phase: rand(0, 6.28) });
      } else if (kind === "rain" && Math.random() < dt * 70 * rate * e) {
        const endY = rand(groundY0, groundY1);
        motes.push({ kind: "drop", x: cloud.x + rand(-spread, spread), y: y + rand(20, 44), vx: -22, vy: rand(250, 320), t: 0, life: 1, size: 9, phase: 0, endY });
      }
    }
    for (let i = clouds.length - 1; i >= 0; i--) if (clouds[i]!.t >= 1) clouds.splice(i, 1);

    // swamp bubbles
    SWAMPS.forEach((s, i) => {
      bubbleIn[i] = bubbleIn[i]! - dt;
      if (bubbleIn[i]! <= 0) {
        bubbleIn[i] = rand(0.25, 0.6) / rate;
        motes.push({ kind: "bubble", x: rand(s[0], s[2]), y: rand(s[1], s[3]), vx: rand(-4, 4), vy: rand(-26, -12), t: 0, life: rand(2.4, 4), size: rand(7, 16), phase: rand(0, 6.28) });
      }
    });

    // the glints of the logo (the turquoise of the signet behind the letters)
    sparkleIn -= dt;
    if (sparkleIn <= 0) {
      sparkleIn = rand(0.1, 0.28) / rate;
      motes.push({ kind: "glint", x: rand(455, 1215), y: rand(40, 215), vx: 0, vy: 0, t: 0, life: rand(0.8, 1.5), size: rand(18, 38), phase: rand(0, 6.28), cell: Math.random() < 0.5 ? PARTICLE_CELLS.spark : PARTICLE_CELLS.cross_glint });
    }

    // the smoke of the volcano, and its eruptions
    smokeIn -= dt;
    if (smokeIn <= 0) {
      smokeIn = rand(0.4, 0.8) / rate;
      puffs.push({ kind: "smoke", x: CRATER.x + rand(-6, 6), y: CRATER.y - 4, vx: rand(8, 20), vy: rand(-26, -14), t: 0, life: rand(4, 6), r0: 9, r1: 36 });
    }
    // the mist at the feet of the scarecrow (bug_fix_86): white and lilac puffs roll out of the purple haze of the picture all the time, swell as they rise a little and thin out again
    mistIn -= dt;
    if (mistIn <= 0) {
      mistIn = rand(0.18, 0.4) / rate;
      puffs.push(newMist(0));
    }
    eruptionIn -= dt;
    if (eruptionIn <= 0) {
      eruptionIn = rand(9, 16);
      erupt();
    }

    for (let i = motes.length - 1; i >= 0; i--) {
      const m = motes[i]!;
      m.t += dt;
      if (m.kind === "lava") {
        m.vy += GRAVITY * dt;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.trail!.push({ x: m.x, y: m.y });
        if (m.trail!.length > 7) m.trail!.shift();
        if (m.t >= m.life) {
          // into the sea: a ring on the water and a cloud of steam
          puffs.push({ kind: "ring", x: m.endX!, y: m.endY!, vx: 0, vy: 0, t: 0, life: 0.7, r0: 3, r1: 16 });
          for (let k = 0; k < 2; k++) puffs.push({ kind: "steam", x: m.endX! + rand(-6, 6), y: m.endY! - 2, vx: rand(-5, 8), vy: rand(-34, -20), t: 0, life: rand(2.2, 3.4), r0: 6, r1: rand(22, 34) });
          motes.splice(i, 1);
        }
        continue;
      }
      if (m.kind === "flake") {
        m.x += (m.vx + Math.sin(m.t * 2.2 + m.phase) * 12) * dt;
        m.y += m.vy * dt;
        if (m.y >= m.endY! || m.t >= m.life) motes.splice(i, 1);
        continue;
      }
      if (m.kind === "drop") {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (m.y >= m.endY!) {
          puffs.push({ kind: "ring", x: m.x, y: m.y, vx: 0, vy: 0, t: 0, life: 0.35, r0: 1, r1: 6 });
          motes.splice(i, 1);
        }
        continue;
      }
      m.x += (m.vx + (m.kind === "bubble" ? Math.sin(m.t * 3 + m.phase) * 6 : 0)) * dt;
      m.y += m.vy * dt;
      if (m.t >= m.life) motes.splice(i, 1);
    }
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i]!;
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.t >= p.life) puffs.splice(i, 1);
    }
  };

  /** A soft round puff: a radial gradient, in the normal blend (clouds, smoke, steam) or added (light). */
  const blob = (x: number, y: number, r: number, colour: Rgb, alpha: number, core = 0.2): void => {
    const g = ctx.createRadialGradient(x, y, r * core, x, y, r);
    g.addColorStop(0, rgba(colour, alpha));
    g.addColorStop(1, rgba(colour, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };

  const draw = (): void => {
    const b = box();
    const dpr = canvas.width / Math.max(1, host.clientWidth);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // the picture's pixels: the corner of the picture at (left, top), one picture pixel `s` screen pixels, and nothing outside the picture
    const s = (b.width / W) * dpr;
    ctx.setTransform(s, 0, 0, s, b.left * dpr, b.top * dpr);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();

    // clouds, smoke and steam in the normal blend
    for (const cloud of clouds) {
      const e = envelope(cloud.t, 0.18) * CLOUD_ALPHA[cloud.channel.kind];
      const colour = CLOUD_COLOUR[cloud.channel.kind];
      for (const p of cloud.puffs) blob(cloud.x + p.dx, cloud.channel.y + p.dy, p.r, colour, e * 0.8, 0.1);
    }
    for (const p of puffs) {
      const k = p.t / p.life;
      if (p.kind === "smoke") blob(p.x, p.y, p.r0 + (p.r1 - p.r0) * k, [64, 58, 60], 0.34 * envelope(k, 0.25), 0.1);
      else if (p.kind === "mist") blob(p.x, p.y, p.r0 + (p.r1 - p.r0) * k, p.colour ?? [238, 230, 250], 0.3 * envelope(k, 0.3), 0.05);
      else if (p.kind === "steam") blob(p.x, p.y, p.r0 + (p.r1 - p.r0) * k, [246, 249, 252], 0.62 * envelope(k, 0.25), 0.1);
    }
    for (const p of puffs) {
      if (p.kind !== "ring") continue;
      const k = p.t / p.life;
      ctx.strokeStyle = rgba([235, 245, 255], 0.7 * (1 - k));
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.r0 + (p.r1 - p.r0) * k, (p.r0 + (p.r1 - p.r0) * k) * 0.4, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // flakes, grains, drops and bubbles
    for (const m of motes) {
      const k = m.t / m.life;
      if (m.kind === "flake") {
        const c = sprite(PARTICLE_CELLS.snowflake, [240, 248, 255]);
        if (c) {
          ctx.globalAlpha = 0.9 * envelope(Math.min(1, k), 0.2);
          ctx.drawImage(c, m.x - m.size / 2, m.y - m.size / 2, m.size, m.size);
          ctx.globalAlpha = 1;
        }
      } else if (m.kind === "grain") {
        ctx.fillStyle = rgba([236, 196, 112], 0.8 * envelope(k, 0.25));
        ctx.fillRect(m.x, m.y, m.size * 1.6, m.size * 0.8);
      } else if (m.kind === "drop") {
        ctx.strokeStyle = rgba([176, 208, 255], 0.65);
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(m.x + (m.vx / m.vy) * m.size, m.y - m.size);
        ctx.stroke();
      } else if (m.kind === "bubble") {
        const c = sprite(PARTICLE_CELLS.bubble, [150, 238, 110]);
        // it grows a little as it rises and bursts at the end (a quick swell and gone)
        const pop = k > 0.88 ? 1 + (k - 0.88) * 5 : 1;
        if (c) {
          ctx.globalAlpha = 0.85 * envelope(k, 0.15) * (k > 0.88 ? (1 - k) / 0.12 : 1);
          const size = m.size * (0.7 + 0.5 * k) * pop;
          ctx.drawImage(c, m.x - size / 2, m.y - size / 2, size, size);
          ctx.globalAlpha = 1;
        }
      }
    }

    // light is added: the glints of the logo, the flash of the crater and the lava with its tail
    ctx.globalCompositeOperation = "lighter";
    for (const m of motes) {
      const k = m.t / m.life;
      if (m.kind === "glint") {
        const e = Math.sin(Math.PI * Math.min(1, k));
        blob(m.x, m.y, m.size * 0.6 * e, [40, 210, 200], 0.4 * e, 0);
        const c = sprite(m.cell ?? PARTICLE_CELLS.spark, [90, 245, 232]);
        if (c) {
          ctx.save();
          ctx.translate(m.x, m.y);
          ctx.rotate(m.phase + k * 0.8);
          ctx.globalAlpha = Math.min(1, e * 1.2);
          ctx.drawImage(c, (-m.size * e) / 2, (-m.size * e) / 2, m.size * e, m.size * e);
          ctx.restore();
        }
      } else if (m.kind === "lava") {
        m.trail!.forEach((t, i) => blob(t.x, t.y, m.size * (0.4 + (i / m.trail!.length) * 0.6), [255, 110, 30], 0.35 * (i / m.trail!.length), 0.2));
        blob(m.x, m.y, m.size * 1.7, [255, 170, 60], 0.95, 0.15);
      }
    }
    for (const p of puffs) {
      if (p.kind !== "flash") continue;
      const k = p.t / p.life;
      blob(p.x, p.y, p.r0 + (p.r1 - p.r0) * k, [255, 140, 40], 0.7 * (1 - k), 0.1);
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;

    // nothing reaches the edge of the picture: the picture has a dark edge of its own, and a cloud that ends in a hard line at the border of the picture stood there as a white strip on a wide window
    // (bug_fix_86). Everything fades out over the outer tenth at the sides and the outer twentieth at top and bottom.
    ctx.globalCompositeOperation = "destination-in";
    const across = ctx.createLinearGradient(0, 0, W, 0);
    across.addColorStop(0, "rgba(0,0,0,0)");
    across.addColorStop(0.1, "rgba(0,0,0,1)");
    across.addColorStop(0.9, "rgba(0,0,0,1)");
    across.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = across;
    ctx.fillRect(0, 0, W, H);
    const down = ctx.createLinearGradient(0, 0, 0, H);
    down.addColorStop(0, "rgba(0,0,0,0)");
    down.addColorStop(0.05, "rgba(0,0,0,1)");
    down.addColorStop(0.95, "rgba(0,0,0,1)");
    down.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = down;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "source-over";
    // (the soft edge below is drawn without the clip: the picture ends at a fraction of a screen pixel, and the one pixel at its edge, half picture and half margin, showed through a black that stopped
    // exactly at the clip as a hairline down the sides, Streifen3.jpg; the black reaches a few pixels beyond the picture)
    ctx.restore();

    // the edge of the picture itself: its border is nearly black but not quite, and next to the pure black of a wide window it showed as a thin pale line down the sides (bug_fix_86, streifen2.png);
    // the outer 3 % fade to black, which the dark vignette of the picture hides
    const edge = (x0: number, y0: number, x1: number, y1: number, x: number, y: number, w: number, h: number): void => {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, "rgba(0,0,0,1)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w, h);
    };
    const side = W * 0.03;
    const cap = H * 0.03;
    const out = 6 / s;
    edge(0, 0, side, 0, -out, -out, side + out, H + 2 * out);
    edge(W, 0, W - side, 0, W - side, -out, side + out, H + 2 * out);
    edge(0, 0, 0, cap, -out, -out, W + 2 * out, cap + out);
    edge(0, H, 0, H - cap, -out, H - cap, W + 2 * out, cap + out);
  };

  const fit = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(1, Math.round(host.clientWidth * dpr));
    const h = Math.max(1, Math.round(host.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  };

  let raf = 0;
  let last = performance.now();
  const frame = (now: number): void => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    fit();
    if (!still) update(dt);
    draw();
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return {
    stop: () => {
      cancelAnimationFrame(raf);
      canvas.remove();
    },
  };
}
