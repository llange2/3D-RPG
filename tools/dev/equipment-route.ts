import { spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

/**
 * The grip editor's equipment route (dev server only, `grip-editor.html`): `POST /__equipment` uploads, replaces, renames and deletes the weapons and shields of Fantastic Islands' own list
 * (`src/data/pack-equipment.json`) and does what each of them needs: the source file in `tools/assets/sources-packs/fantastic/models`, the built model and its register entry, the pack
 * (`npm run assets:pack`), the standard axes (`npm run detect:sockets`) and the grips of `monster-grips.json` that name the item.
 *
 * - `?op=upload&name=wand1&kind=staff&length=1.9&rx=0&ry=0&rz=0[&replace=1]` with the .glb as body.
 * - `{ op: "rename", key, to }` and `{ op: "delete", key }` as JSON.
 *
 * The answer is `{ ok, items, affected }` (`affected`: the ids of the monsters whose grips were changed). Only the local machine may write, one job at a time. Nothing of this is in the build; this file must not
 * import `src/data/*` (a JSON file it pulls in would become a dependency of the config, and every save would restart the server).
 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ITEMS_FILE = join(ROOT, "src", "data", "pack-equipment.json");
const GEOMETRY_FILE = join(ROOT, "src", "data", "equipment-geometry.json");
const PACK_SRC = join(ROOT, "tools", "assets", "sources-packs", "fantastic");
const MODELS_DIR = join(PACK_SRC, "models");
const BUILT_DIR = join(PACK_SRC, "assets", "models-original");
const REGISTRY_FILE = join(PACK_SRC, "assets", "models.static.original.json");
const CACHE_DIR = join(ROOT, ".cache", "fantastic", "models-original");
const MONSTER_MODELS_FILE = join(ROOT, "src", "data", "monster-models.ts");
const TSX = join(ROOT, "node_modules", "tsx", "dist", "cli.mjs");

const KINDS = ["blade", "staff", "axe", "hammer", "scythe", "bow", "shield", "rifle"];
const MAX_BYTES = 80 * 1024 * 1024;

interface Item {
  source: string;
  kind: string;
  scale?: number;
  length?: number;
  rotateX?: number;
  rotateY?: number;
  rotateZ?: number;
}
interface ItemsFile {
  version: 1;
  items: Record<string, Item>;
}
type GripHands = Record<string, { item?: string } | null | undefined>;

class Refused extends Error {}

const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, "utf8")) as T;
export const itemsText = (f: ItemsFile): string => `${JSON.stringify(f, null, 2).replace(/\{\n\s+("source"[^}]*?)\n\s+\}/g, (_m, body: string) => `{ ${body.replace(/,\n\s+/g, ", ")} }`)}\n`;

/** Runs a script of the project with tsx and resolves when it exits cleanly; the output of a failure is the error. */
function run(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [TSX, ...args], { cwd: ROOT, windowsHide: true });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${args.join(" ")} failed (${code}): ${out.trim().split("\n").slice(-6).join(" | ")}`))));
  });
}

const rebuildPack = async (): Promise<void> => {
  await run(["tools/assets/build-pack.ts", "--pack", "fantastic"]);
  await run(["tools/dev/detect-sockets.ts", "--write"]);
};

/** The key of an item name the user typed (`Wand 1` is `wpn_wand_1`), or a refusal. */
export function keyOf(name: unknown): { id: string; key: string } {
  const id = String(name ?? "")
    .trim()
    .toLowerCase()
    .replace(/^wpn_/, "")
    .replace(/[\s-]+/g, "_");
  if (!/^[a-z][a-z0-9_]{0,30}$/.test(id)) throw new Refused("Name: Buchstaben, Ziffern und _ (am Anfang ein Buchstabe, höchstens 31 Zeichen)");
  return { id, key: `wpn_${id}` };
}

/** Anything that already carries the key or the file name: the old game's items, the pack's own, a monster file of the same name (Windows does not tell `Wand.glb` from `wand.glb`). */
function checkFree(key: string, id: string, items: ItemsFile): void {
  if (items.items[key]) throw new Refused(`„${id}“ gibt es schon in der Liste.`);
  if (existsSync(join(ROOT, "public", "assets", "models-original", `${key}.glb`)) || existsSync(join(BUILT_DIR, `${key}.glb`))) throw new Refused(`„${id}“ ist schon ein Item des Spiels.`);
  if (readdirSync(MODELS_DIR).some((f) => f.toLowerCase() === `${id}.glb`)) throw new Refused(`Die Datei ${id}.glb gibt es schon im Ordner der Modelle.`);
}

/** The monsters whose registry entry puts the item into the hand (`weapon: "wpn_x"` in `monster-models.ts`): those need a code change, the editor leaves them alone. */
function heldBy(key: string): string[] {
  return [...readFileSync(MONSTER_MODELS_FILE, "utf8").matchAll(new RegExp(`(\\d+): \\{[^\\n]*weapon: "${key}"`, "g"))].map((m) => m[1]!);
}

function dropBuilt(key: string): void {
  for (const f of [join(BUILT_DIR, `${key}.glb`), join(CACHE_DIR, `${key}.json`)]) if (existsSync(f)) unlinkSync(f);
  if (existsSync(REGISTRY_FILE)) {
    const reg = readJson<Record<string, unknown>>(REGISTRY_FILE);
    if (key in reg) {
      delete reg[key];
      writeFileSync(REGISTRY_FILE, JSON.stringify(reg, null, 1));
    }
  }
}

function readBody(req: NodeJS.ReadableStream): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > MAX_BYTES) reject(new Refused(`Die Datei ist größer als ${MAX_BYTES / 1048576} MB.`));
      else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

const num = (v: string | null | undefined, fallback: number, lo: number, hi: number, what: string): number => {
  if (v === null || v === undefined || v === "") return fallback;
  const n = Number(v);
  if (!Number.isFinite(n) || n < lo || n > hi) throw new Refused(`${what}: eine Zahl von ${lo} bis ${hi}`);
  return n;
};

export function equipmentRoute(options: { gripsFile: string; formatGrips: (f: { version: 1; monsters: Record<string, unknown> }) => string }): Plugin {
  let working = false;
  return {
    name: "equipment-route",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__equipment", (req, res) => {
        const reply = (status: number, body: object): void => {
          res.statusCode = status;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify(body));
        };
        const from = req.socket.remoteAddress ?? "";
        if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(from)) return reply(403, { ok: false, error: "local machine only" });
        // a page of another site must not write files either: its requests carry its own origin
        const origin = req.headers.origin;
        if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)) return reply(403, { ok: false, error: "local pages only" });
        if (req.method !== "POST") return reply(405, { ok: false, error: "POST only" });
        if (working) return reply(409, { ok: false, error: "Es läuft schon ein Auftrag." });
        working = true;
        void (async () => {
          try {
            const url = new URL(req.url ?? "/", "http://localhost");
            const body = await readBody(req);
            const items = readJson<ItemsFile>(ITEMS_FILE);
            const grips = readJson<{ version: 1; monsters: Record<string, GripHands> }>(options.gripsFile);
            const touched = new Set<string>();
            // changes the item of every grip that names `from` (`to` null: the hand goes back to what it always held)
            const regrip = (from: string, to: string | null): void => {
              for (const [id, hands] of Object.entries(grips.monsters)) {
                for (const hand of Object.keys(hands)) {
                  if (hands[hand]?.item !== from) continue;
                  if (to === null) delete hands[hand];
                  else hands[hand]!.item = to;
                  touched.add(id);
                }
                if (Object.keys(hands).length === 0) delete grips.monsters[id];
              }
            };
            const op = url.searchParams.get("op") ?? (JSON.parse(body.toString("utf8") || "{}") as { op?: string }).op;

            if (op === "upload") {
              const { id, key } = keyOf(url.searchParams.get("name"));
              const replace = url.searchParams.get("replace") === "1";
              const kind = url.searchParams.get("kind") ?? "";
              if (!KINDS.includes(kind)) throw new Refused(`Art: eine von ${KINDS.join(", ")}`);
              if (body.length < 12 || body.toString("latin1", 0, 4) !== "glTF") throw new Refused("Das ist keine .glb-Datei.");
              const item: Item = { source: `${id}.glb`, kind, length: num(url.searchParams.get("length"), 1.9, 0.2, 6, "Länge") };
              for (const axis of ["X", "Y", "Z"] as const) {
                const turn = num(url.searchParams.get(`r${axis.toLowerCase()}`), 0, -360, 360, `Drehung ${axis.toLowerCase()}`);
                if (turn !== 0) item[`rotate${axis}`] = turn;
              }
              if (replace) {
                const old = items.items[key];
                if (!old) throw new Refused(`„${id}“ gibt es nicht in der Liste und kann nicht ersetzt werden.`);
                item.source = old.source;
              } else checkFree(key, id, items);
              writeFileSync(join(MODELS_DIR, item.source), body);
              items.items[key] = item;
              writeFileSync(ITEMS_FILE, itemsText(items));
              dropBuilt(key);
              await run(["tools/assets/build-models.ts", "--pack=fantastic", `--only=${key}`]);
              await rebuildPack();
            } else if (op === "delete") {
              const { key } = keyOf((JSON.parse(body.toString("utf8")) as { key?: string }).key);
              const item = items.items[key];
              if (!item) throw new Refused("Dieses Item steht nicht in der Liste der eigenen Items und bleibt.");
              const users = heldBy(key);
              if (users.length) throw new Refused(`Monster ${users.join(", ")} halten es laut monster-models.ts; erst dort ein anderes Item eintragen.`);
              delete items.items[key];
              writeFileSync(ITEMS_FILE, itemsText(items));
              if (!Object.values(items.items).some((o) => o.source === item.source) && existsSync(join(MODELS_DIR, item.source))) unlinkSync(join(MODELS_DIR, item.source));
              dropBuilt(key);
              regrip(key, null);
              await rebuildPack();
            } else if (op === "rename") {
              const { key } = keyOf((JSON.parse(body.toString("utf8")) as { key?: string }).key);
              const { id, key: to } = keyOf((JSON.parse(body.toString("utf8")) as { to?: string }).to);
              const item = items.items[key];
              if (!item) throw new Refused("Dieses Item steht nicht in der Liste der eigenen Items und bleibt.");
              if (to === key) throw new Refused("Der Name ist schon so.");
              const users = heldBy(key);
              if (users.length) throw new Refused(`Monster ${users.join(", ")} halten es laut monster-models.ts; der Name steht dort im Code.`);
              // (the old file name may be the new one in another case: `Wand.glb` to `wand.glb` is the same file to Windows)
              const sourceHolds = item.source.toLowerCase() === `${id}.glb`;
              checkFreeForRename(to, id, items, sourceHolds);
              const renamed: Record<string, Item> = {};
              for (const [k, v] of Object.entries(items.items)) renamed[k === key ? to : k] = k === key ? { ...v, source: `${id}.glb` } : v;
              if (item.source !== `${id}.glb`) renameSync(join(MODELS_DIR, item.source), join(MODELS_DIR, `${id}.glb`));
              items.items = renamed;
              writeFileSync(ITEMS_FILE, itemsText(items));
              dropBuilt(key);
              regrip(key, to);
              await run(["tools/assets/build-models.ts", "--pack=fantastic", `--only=${to}`]);
              await rebuildPack();
            } else throw new Refused("unbekannter Auftrag");

            if (touched.size > 0) writeFileSync(options.gripsFile, options.formatGrips(grips));
            // a server that does not watch (VITE_FROZEN) would serve the old files to the next page load
            // (the module graph keys its files with forward slashes)
            for (const file of [ITEMS_FILE, GEOMETRY_FILE, options.gripsFile]) for (const m of server.moduleGraph.getModulesByFile(file.replace(/\\/g, "/")) ?? []) server.moduleGraph.invalidateModule(m);
            reply(200, { ok: true, items: readJson<ItemsFile>(ITEMS_FILE).items, affected: [...touched].map(Number).sort((a, b) => a - b) });
          } catch (e) {
            reply(e instanceof Refused ? 400 : 500, { ok: false, error: (e as Error).message });
          } finally {
            working = false;
          }
        })();
      });
    },
    // the editor reloads itself when a job is done: a page that reloads on every file the job writes would come back to a half-built pack
    hotUpdate({ file }) {
      const f = file.replace(/\\/g, "/");
      if (f.endsWith("/src/data/pack-equipment.json") || f.endsWith("/src/data/equipment-geometry.json")) return [];
    },
  };
}

/** Like `checkFree`, but the item's own source file may carry the new name already. */
function checkFreeForRename(key: string, id: string, items: ItemsFile, sourceHolds: boolean): void {
  if (items.items[key]) throw new Refused(`„${id}“ gibt es schon in der Liste.`);
  if (existsSync(join(ROOT, "public", "assets", "models-original", `${key}.glb`)) || existsSync(join(BUILT_DIR, `${key}.glb`))) throw new Refused(`„${id}“ ist schon ein Item des Spiels.`);
  if (!sourceHolds && readdirSync(MODELS_DIR).some((f) => f.toLowerCase() === `${id}.glb`)) throw new Refused(`Die Datei ${id}.glb gibt es schon im Ordner der Modelle.`);
}
