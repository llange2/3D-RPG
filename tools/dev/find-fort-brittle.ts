/**
 * Lists the places of a seed whose walls are the fortress wall (castles, towers) and that hold a wall that can be broken, with the cell of the wall.
 * Usage: DUNGEONS=default npx tsx tools/dev/find-fort-brittle.ts [seed] [size]
 */
import { buildMapContent } from "../../src/actions";
import { generateInterior } from "../../src/interiors";
import type { WorldSize } from "../../src/world/types";
import { World } from "../../src/world/world";

const [seed = "cedar-peak-198", size = "default"] = process.argv.slice(2);
const world = new World(seed, size as WorldSize, (process.env.DUNGEONS ?? "default") as never);
for (const poi of world.allPois()) {
  if (poi.kind === "town" || poi.kind === "cave") continue;
  let map;
  try {
    map = generateInterior(world, poi);
  } catch {
    continue;
  }
  if (map.theme.wall !== "tex_fortress_wall") continue;
  const content = buildMapContent(world, poi, map);
  const walls = content.actions.filter((a) => a.kind === "breakable_wall");
  if (walls.length > 0) console.log(poi.id, poi.kind, poi.name, map.theme.id ?? "", walls.map((a) => `${a.x}/${a.y}`).join(" "));
}
