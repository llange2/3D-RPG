"""The flame flipbook (`fx/flame_loop.webp` of the Fantastic Islands pack): one tongue of fire, 16 frames that loop seamlessly, made from noise (no foreign material, no licence).

How it looks like fire and not like a cloud: the picture is a tapering teardrop whose outline is torn by fractal noise that travels upwards (the way a flame's gas rises); the noise is periodic
in height and in time, and it moves exactly one period in the loop, so that the last frame leads into the first without a jump. The sway grows with the height (the tip of a flame is restless, its foot is
not), the tip breaks up into islands, and the heat (hot core to cool edge) gives the colour: white-yellow, orange, deep red. Alpha = intensity (the game blends it with SRC_ALPHA + ONE, so the colour
under a transparent pixel never counts).

Sheet: 4 x 4 frames of 256 px (1024 x 1024), read row by row from the top left; a frame is the flame standing in the middle, its foot at 8 % of the height above the bottom edge.
Usage: python -I flame_tex.py <out.webp|out.png> [seed=7] [preview.png]   (the preview shows the sheet on black, the way the game adds it)
The game's file is `tools/assets/sources-packs/fantastic/assets/fx/flame_loop.webp` (seed 7; the script is its source, so the picture can be made again and is never edited by hand).
"""
import sys

import numpy as np
from PIL import Image

FRAMES = 16
GRID = 4
CELL = 256


def smooth(t):
    return t * t * t * (t * (t * 6 - 15) + 10)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Noise:
    """Value noise on a lattice that repeats in y and in z (time): 3D, quintic interpolation, values 0..1."""

    def __init__(self, rng, nx, ny, nz):
        self.nx, self.ny, self.nz = nx, ny, nz
        # x does not repeat on the picture but the lattice is big enough, so that the lookup never leaves it
        self.lat = rng.random((nx, ny, nz))

    def at(self, x, y, z):
        x0 = np.floor(x).astype(int)
        y0 = np.floor(y).astype(int)
        z0 = np.floor(z).astype(int)
        fx, fy, fz = smooth(x - x0), smooth(y - y0), smooth(z - z0)
        out = 0.0
        for dx in (0, 1):
            wx = fx if dx else 1 - fx
            ix = (x0 + dx) % self.nx
            for dy in (0, 1):
                wy = fy if dy else 1 - fy
                iy = (y0 + dy) % self.ny
                for dz in (0, 1):
                    wz = fz if dz else 1 - fz
                    iz = (z0 + dz) % self.nz
                    out = out + self.lat[ix, iy, iz] * wx * wy * wz
        return out


def fbm(noises, x, y, z, octaves):
    """Sum of octaves; octave o has 2^o times the frequency and a lattice period that grows with it, so that one base period of travel is a whole number of periods of every octave (the loop is seamless)."""
    total, amp, norm = 0.0, 0.5, 0.0
    for o in range(octaves):
        f = 2 ** o
        total = total + amp * noises[o].at(x * f, y * f, z)
        norm += amp
        amp *= 0.5
    return total / norm


def ramp(heat):
    """Colour by heat 0..1: deep red, orange, yellow, white-yellow."""
    stops = [(0.0, (0.45, 0.02, 0.0)), (0.3, (0.95, 0.22, 0.02)), (0.6, (1.0, 0.6, 0.1)), (0.85, (1.0, 0.78, 0.28)), (1.0, (1.0, 0.92, 0.55))]
    out = np.zeros(heat.shape + (3,))
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        m = ((heat >= a) & (heat <= b)).astype(float)
        t = np.clip((heat - a) / (b - a), 0, 1)[..., None]
        out += m[..., None] * (np.array(ca) * (1 - t) + np.array(cb) * t)
    return out


def frame(noises, k, size):
    frac = k / FRAMES
    ys, xs = np.mgrid[0:size, 0:size]
    u = (xs + 0.5) / size * 2 - 1  # -1..1
    v = 1 - (ys + 0.5) / size  # 0 bottom, 1 top
    f = np.clip((v - 0.08) / 0.92, 0, 1)  # 0 at the foot of the flame, 1 at its tip
    PY, PZ = 4, 2
    # the noise travels up: at height f it shows what was lower down a moment ago; at frac = 1 it has moved one period of every octave
    yy = f * PY - frac * PY
    zz = frac * PZ
    # four fields at different places of the lattice: sway, contour, break-up of the tip, flicker of the heat
    # (the y factors are whole numbers: the period of the lattice must still fit)
    sway = fbm(noises, (u + 1) * 1.1, yy, zz, 3)
    edge = fbm(noises, (u + 1) * 2.4 + 7.3, yy * 2, zz, 5)
    tip = fbm(noises, (u + 1) * 2.0 + 13.1, yy, zz, 4)
    heatn = fbm(noises, (u + 1) * 1.7 + 21.9, yy, zz, 3)
    # the body: a teardrop (wide and round at the foot, tapering to the tip), swayed more and more towards the tip
    # round foot: a quarter circle over the lowest fifth (the flame sits on a surface and does not end in a point)
    foot = np.sqrt(np.clip(1 - (1 - np.clip(f / 0.14, 0, 1)) ** 2, 0, 1))
    width = 0.42 * (1 - f) ** 1.6 * foot
    centre = (sway - 0.5) * 1.3 * f ** 1.3
    d = (width - np.abs(u - centre)) / 0.06 + (edge - 0.5) * 3.6 * (0.3 + f)
    body = np.clip(d, 0, 1)
    # tongues: vertical streaks (high frequency across, low along) that eat into the body the higher it goes, so that the flame splits into licks that run up to separate tips
    streak = fbm(noises, (u - centre) * 7 + 40.0, yy, zz, 3)
    licks = np.clip(0.05 + 2.3 * streak + 0.5 * (1 - f) - 0.3 * f, 0, 1)
    licks = 1 - smoothstep(0.05, 0.55, f) * (1 - licks)
    # the tip tears into islands the higher it goes; below 15 % of the height nothing is torn
    tear = np.clip(1.6 - 1.25 * f + (tip - 0.5) * 1.6 * smoothstep(0.1, 0.6, f), 0, 1)
    # nothing may reach the border of the cell (the noise of the contour can push a tip or a lick out of the picture, and the quad would show a straight cut): fade out towards all four sides
    rim = (1 - smoothstep(0.78, 0.97, f)) * (1 - smoothstep(0.8, 0.97, np.abs(u))) * smoothstep(0.02, 0.09, v)
    dens = body * tear * licks * rim
    # hot in the middle and low, cool at the edge and high; the flicker moves the hot part. A steep curve: only the core is white-yellow, the rest is orange to deep red
    core = np.clip(1 - np.abs(u - centre) / np.maximum(width, 0.05), 0, 1)
    heat = np.clip(dens ** 1.2 * (0.1 + 0.8 * core ** 0.9 * (1 - 0.7 * f ** 0.8)) * (0.6 + 0.8 * heatn), 0, 1)
    alpha = np.clip(dens ** 0.9 * 1.1, 0, 1)
    rgb = ramp(heat)
    return np.dstack([rgb, alpha])


def main(out, seed, preview):
    rng = np.random.default_rng(seed)
    PY, PZ = 4, 2
    noises = [Noise(rng, 128, PY * 2 ** o, PZ) for o in range(5)]
    sheet = np.zeros((GRID * CELL, GRID * CELL, 4))
    for k in range(FRAMES):
        r, c = divmod(k, GRID)
        sheet[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL] = frame(noises, k, CELL)
    # straight alpha: colour under alpha 0 is set to the dark red so that a lossy encoder bleeds nothing bright
    sheet[..., :3] = np.where(sheet[..., 3:4] > 0.003, sheet[..., :3], np.array([0.45, 0.02, 0.0]))
    img = Image.fromarray((sheet * 255 + 0.5).astype(np.uint8), "RGBA")
    if out.lower().endswith(".webp"):
        # the settings of `tools/assets/build-fx.ts` (quality 90, alpha lossless): the colour under a transparent pixel was set above, so nothing bright bleeds into it
        img.save(out, "WEBP", quality=90, alpha_quality=100, method=6)
    else:
        img.save(out)
    print("flame written", out, img.size)
    if preview:
        black = (sheet[..., :3] * sheet[..., 3:4]).clip(0, 1)
        Image.fromarray((black * 255 + 0.5).astype(np.uint8), "RGB").save(preview)
        print("preview", preview)


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 7, sys.argv[3] if len(sys.argv) > 3 else None)
