import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { buildMapContent } from "../../src/actions";
import { generateInterior } from "../../src/interiors";
import type { InteriorMap } from "../../src/interiors/types";
import { resetPack, setPackManifest } from "../../src/assets/pack";
import { cellsReachedWithout, doorModelKeys, streetSide } from "../../src/render/interiorDoors";
import { World } from "../../src/world/world";

/** The first town of `world` that has a gate (the cages of the town rules), with its content. */
function townWithGate(world: World): { map: InteriorMap; keys: string[] } {
  for (const poi of world.allPois().filter((p) => p.kind === "town")) {
    const map = generateInterior(world, poi);
    const content = buildMapContent(world, poi, map);
    if (content.actions.some((a) => a.kind === "door")) return { map, keys: doorModelKeys(map, content) };
  }
  throw new Error("no town with a gate");
}

/** 11. 12. 2026 (release 1.4.2): the gates of Fantastic Islands' towns stand in the user's door frame (`Fantastic_Islands_Door_Frame.glb`) instead of the marble frame. */
describe("release 1.4.2", () => {
  afterEach(() => resetPack());

  it("builds the gate of a town of Fantastic Islands in the log frame and the door frame of the shops, not the marble frame", () => {
    setPackManifest({ id: "fantastic", files: ["tex/tw_standard.webp"], names: {} });
    const { keys } = townWithGate(new World("birch-reach-493", "small", "default", "fantastic"));
    expect(keys).toContain("tw_frame");
    expect(keys).toContain("tw_doorframe");
    expect(keys).toContain("ci_80");
    expect(keys).not.toContain("frame_city");
  });

  it("leaves the marble frame to Classic's towns", () => {
    const { keys } = townWithGate(new World("birch-reach-493", "small", "default"));
    expect(keys).toContain("frame_city");
    expect(keys).not.toContain("tw_doorframe");
  });

  it("puts the gate's frame on the edge of its cell towards the street, never towards the pocket behind it", () => {
    const world = new World("birch-reach-493", "small", "default", "fantastic");
    let gates = 0;
    for (const poi of world.allPois().filter((p) => p.kind === "town")) {
      const map = generateInterior(world, poi);
      const reached = (x: number, y: number, cx: number, cy: number) => cellsReachedWithout(map, cx, cy)?.has(y * map.width + x) ?? false;
      for (const a of buildMapContent(world, poi, map).actions.filter((o) => o.kind === "door")) {
        const side = streetSide(map, a.x, a.y, a.params.axis === "x");
        // (the world's z runs against the grid's y)
        expect(reached(a.x + side.sx, a.y - side.sz, a.x, a.y), `${poi.name} ${a.x},${a.y}`).toBe(true);
        gates++;
      }
    }
    expect(gates).toBeGreaterThan(0);
  });

  it("is the 1.4.2 of the installer", () => {
    const pkg = JSON.parse(readFileSync(new URL("../../installer/package.json", import.meta.url), "utf8")) as { version: string };
    expect(pkg.version).toBe("1.4.2");
  });
});
