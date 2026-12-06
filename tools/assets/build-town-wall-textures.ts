/**
 * The flat blocks of Fantastic Islands' half-timbered town wall (1.3.10, the user's `.ignore/Town_Walls/flat`): one square picture per kind of block, the flat wall that stands behind the 3D pieces
 * (and that the "Flat" and "3D Floor/Ceiling" settings show alone), so that a block in the distance is the block it will be near. The window and the door of the user are cut-outs with a
 * transparent background: they are put on a plain block, as the 3D window and door stand on a plain block.
 *
 * Writes `tools/assets/sources-packs/fantastic/assets/tex/tw_<kind>.webp` (512) and `hd/tex/tw_<kind>.webp` (1024; "Textures: high").
 * Usage: tsx tools/assets/build-town-wall-textures.ts <folder `Town_Walls`>
 */
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = join(ROOT, "tools", "assets", "sources-packs", "fantastic", "assets");

/** The whole blocks (file of the user -> kind). */
const BLOCKS: [string, string][] = [
  ["standard.jpg", "standard"],
  ["cracked_1.jpg", "cracked_1"],
  ["cracked_2.jpg", "cracked_2"],
  ["cracked_3.jpg", "cracked_3"],
  ["2_windows.jpg", "windows2"],
];
const SIZE = 1024;
/**
 * The cut-outs on the plain block: the share of the block's width and height they take (the 3D door is 0.54 wide of a frame 0.87 wide and fills its height; the 3D window with its shutters 0.75) and where
 * the middle of the bottom edge lies (the share of the height).
 */
const DECALS: { file: string; kind: string; width: number; bottom: number; centre: number }[] = [
  { file: "door.png", kind: "door", width: 0.54, bottom: 0.975, centre: 0.5 },
  { file: "1_window.png", kind: "window", width: 0.7, bottom: 0.76, centre: 0.5 },
];

const src = process.argv[2];
if (!src) throw new Error("usage: tsx tools/assets/build-town-wall-textures.ts <folder Town_Walls>");
const write = async (picture: Buffer, kind: string): Promise<void> => {
  for (const [dir, size] of [["tex", 512], ["hd/tex", SIZE]] as const) {
    mkdirSync(join(OUT, dir), { recursive: true });
    await sharp(picture).resize(size, size).webp({ quality: 88 }).toFile(join(OUT, dir, `tw_${kind}.webp`));
  }
};

for (const [file, kind] of BLOCKS) await write(await sharp(join(src, "flat", file)).resize(SIZE, SIZE).toBuffer(), kind);
for (const d of DECALS) {
  const decal = sharp(join(src, "flat", d.file));
  const meta = await decal.metadata();
  const w = Math.round(SIZE * d.width);
  const h = Math.round((w * meta.height!) / meta.width!);
  const piece = await decal.resize(w, h).png().toBuffer();
  const base = await sharp(join(src, "flat", "standard.jpg")).resize(SIZE, SIZE).toBuffer();
  const left = Math.round(SIZE * d.centre - w / 2);
  const top = Math.round(SIZE * d.bottom - h);
  await write(await sharp(base).composite([{ input: piece, left, top: Math.max(0, top) }]).toBuffer(), d.kind);
}
console.log("done");
