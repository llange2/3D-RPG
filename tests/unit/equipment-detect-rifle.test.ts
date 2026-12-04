import { describe, expect, it } from "vitest";
import { detectSocket, type Vec3 } from "../../src/data/equipment-detect";

/** A box of points: a thin barrel along y with a deeper stock (taller along z) at one end. */
function rifle(stockAtLow: boolean): Vec3[] {
  const pts: Vec3[] = [];
  for (let i = 0; i <= 40; i++) {
    const y = -1 + (2 * i) / 40;
    const stock = stockAtLow ? y < -0.5 : y > 0.5;
    const depth = stock ? 0.3 : 0.06;
    for (const x of [-0.05, 0.05]) for (const z of [-depth, depth]) pts.push([x, y, z]);
  }
  return pts;
}

describe("detectSocket: rifle", () => {
  it("points the tip to the thin muzzle end whichever way the file lies", () => {
    expect(detectSocket(rifle(true), "rifle").tip).toEqual([0, 1, 0]);
    expect(detectSocket(rifle(false), "rifle").tip).toEqual([0, -1, 0]);
  });

  it("carries the rifle at the middle of its length and takes the deeper axis as the width", () => {
    const s = detectSocket(rifle(true), "rifle");
    expect(s.grip[1]).toBeCloseTo(0, 5);
    expect(s.width).toEqual([0, 0, 1]);
  });
});
