import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { equipmentRoute } from "./tools/dev/equipment-route.ts";

// this folder with forward slashes and a trailing one, as the watcher's glob wants it
const projectDir = fileURLToPath(new URL(".", import.meta.url)).replace(/\\/g, "/");

// VITE_FROZEN=1 serves the sources as they are when a page is first loaded and never hot-reloads: a browser check that runs while
// someone else keeps saving files would otherwise reload in the middle of the run. Restart the server to see new edits.
const frozen = process.env.VITE_FROZEN === "1";

const GRIPS_FILE = fileURLToPath(new URL("./src/data/monster-grips.json", import.meta.url));

// (the config must not import `src/data/monster-grips.ts`: it pulls the JSON file into the config's own dependencies, and a save would restart the server)
type GripFile = { version: 1; monsters: Record<string, unknown> };

/** The file's text, the same as `formatGripFile` of `src/data/monster-grips.ts` (a test compares the file with that one): ids ascending, number lists on one line. */
function formatGrips(f: GripFile): string {
  const sorted = { version: 1, monsters: Object.fromEntries(Object.entries(f.monsters).sort((a, b) => Number(a[0]) - Number(b[0]))) };
  return JSON.stringify(sorted, null, 2).replace(/\[\s+(-?[\d.e+-]+(?:,\s+-?[\d.e+-]+)*)\s+\]/g, (_m, list: string) => `[${list.replace(/,\s+/g, ", ")}]`) + "\n";
}

const finite = (v: unknown, n: number): boolean => Array.isArray(v) && v.length === n && v.every((x) => typeof x === "number" && Number.isFinite(x));

/** A hand of the grip editor's file: null (empty) or a slot with a unit-length turn, a place, a size and an optional item key. */
function validHand(v: unknown): boolean {
  if (v === null) return true;
  const s = v as Record<string, unknown>;
  if (typeof s !== "object" || !finite(s.rotation, 4) || !finite(s.position, 3) || typeof s.size !== "number" || !(s.size > 0)) return false;
  const q = s.rotation as number[];
  if (Math.abs(Math.hypot(...q) - 1) > 0.01) return false;
  return (s.item === undefined || (typeof s.item === "string" && /^wpn_[a-z0-9_]+$/.test(s.item))) && (s.reference === undefined || typeof s.reference === "boolean");
}

/**
 * The grip editor's save route (dev server only, `grip-editor.html`): `POST /__grips` with `{ id, entry }` puts the entry of one monster into `src/data/monster-grips.json` (`entry` null removes it)
 * and answers with the whole file. Only the local machine may write; nothing of this is in the build.
 */
function gripSave(): Plugin {
  return {
    name: "grip-save",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__grips", (req, res) => {
        const reply = (status: number, body: object): void => {
          res.statusCode = status;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify(body));
        };
        const from = req.socket.remoteAddress ?? "";
        if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(from)) return reply(403, { ok: false, error: "local machine only" });
        if (req.method !== "POST") return reply(405, { ok: false, error: "POST only" });
        let text = "";
        req.on("data", (chunk) => (text += chunk));
        req.on("end", () => {
          try {
            const { id, entry } = JSON.parse(text) as { id: unknown; entry: Record<string, unknown> | null };
            if (typeof id !== "number" || !Number.isInteger(id) || id < 1 || id > 999) throw new Error("bad id");
            // (`scale`, 1.3.7: the size the monster is drawn at; the hands are checked one by one)
            const validScale = (v: unknown): boolean => typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 20;
            // (`turn`, 1.3.17: degrees about the vertical axis)
            const validTurn = (v: unknown): boolean => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 360;
            const validLift = (v: unknown): boolean => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 20;
            if (entry !== null && !(typeof entry === "object" && Object.keys(entry).every((k) => k === "right" || k === "left" || k === "scale" || k === "lift" || k === "back" || k === "turn") && Object.entries(entry).every(([k, v]) => (k === "scale" ? validScale(v) : k === "lift" || k === "back" ? validLift(v) : k === "turn" ? validTurn(v) : validHand(v))))) throw new Error("bad entry");
            const file = JSON.parse(readFileSync(GRIPS_FILE, "utf8")) as GripFile;
            if (entry === null) delete file.monsters[String(id)];
            else file.monsters[String(id)] = entry;
            const tmp = `${GRIPS_FILE}.tmp`;
            writeFileSync(tmp, formatGrips(file));
            renameSync(tmp, GRIPS_FILE);
            // a server that does not watch (VITE_FROZEN) would keep serving the old file to the next page load
            // (the module graph keys its files with forward slashes; with the backslashes of a Windows path it finds nothing)
            for (const m of server.moduleGraph.getModulesByFile(GRIPS_FILE.replace(/\\/g, "/")) ?? []) server.moduleGraph.invalidateModule(m);
            reply(200, { ok: true, file });
          } catch (e) {
            reply(400, { ok: false, error: (e as Error).message });
          }
        });
      });
    },
    // the editor keeps its own copy while it works: a page that reloads on every save would lose the camera and the clip
    hotUpdate({ file }) {
      if (file.replace(/\\/g, "/").endsWith("/src/data/monster-grips.json")) return [];
    },
  };
}

export default defineConfig({
  plugins: [gripSave(), equipmentRoute({ gripsFile: GRIPS_FILE, formatGrips })],
  server: {
    port: Number(process.env.VITE_PORT ?? 5173),
    // the first visit would otherwise wait for the server to transform every module of the game one request at a time
    warmup: { clientFiles: ["./src/game/main.ts"] },
    // `.claude/worktrees/*` holds a full copy of the project per job (hundreds of thousands of files once they pile up): watched, the server
    // spent minutes at start-up and answered the first request only after 10 s or more ("Waiting for localhost…").
    // Anchored at this project folder: a server started inside a worktree sits below a `.claude` itself and must still watch its own files.
    watch: { ignored: [`${projectDir}.claude/**`] },
    ...(frozen ? { hmr: false, watch: null } : {}),
  },
  // the dependency scan would otherwise read every index.html below the project folder, one per worktree
  optimizeDeps: { entries: ["index.html"] },
  build: { target: "es2022" },
});
