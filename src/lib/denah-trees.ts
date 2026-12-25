import { EXPLORE_RADIUS, type ExploreArea, type PointXZ } from "./markaz-explore";
import { createFreeSpace, toWorld, type HouseSlot, type Rect } from "./denah-layout";
import type { Landmark } from "./denah-landmarks";

export interface Tree extends PointXZ { kind: "shade" | "palm"; size: number; turn: number }
export const TRUNK_WIDTH = 0.4;

/** Repeatable pseudo-random value in 0..1. */
function chance(seed: number) { const x = Math.sin(seed * 78.233) * 43758.5453; return x - Math.floor(x); }

/** Trees in the gaps along the roads and in open ground. Illustrative, not surveyed.
 * The view of every sakan, maktab, qoah and banner is kept open.
 */
export function planTrees(area: ExploreArea, houses: HouseSlot[], landmarks: Landmark[], taken: Rect[]): Tree[] {
  const open: Rect[] = landmarks.flatMap(({ body, yard, banner }) => [
    ...(body ? [{ ...toWorld(body, 0, 5), width: body.width + 5, depth: body.depth + 10 + yard, rotation: body.rotation }] : []),
    ...(banner ? [{ ...banner, width: 14, depth: 10 }] : []),
  ]);
  const free = createFreeSpace(area, [...houses, ...taken, ...open]), trees: Tree[] = [];
  const spaced = (p: PointXZ, gap: number) => !trees.some(t => Math.abs(t.x - p.x) < gap && Math.abs(t.z - p.z) < gap && Math.hypot(t.x - p.x, t.z - p.z) < gap);
  function plant(p: PointXZ, seed: number, gap: number) {
    if (Math.hypot(p.x, p.z) > EXPLORE_RADIUS + 30 || !free(p, 1.7, 1.5) || !spaced(p, gap)) return;
    trees.push({ ...p, kind: chance(seed + 0.5) < 0.2 ? "palm" : "shade", size: 0.8 + chance(seed + 0.25) * 0.5, turn: chance(seed + 0.75) * Math.PI * 2 });
  }
  let seed = 0;
  for (const road of area.roads) for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1], b = road.points[i], length = Math.hypot(b.x - a.x, b.z - a.z);
    for (let at = 3; at < length; at += 7) for (const side of [-1, 1]) {
      seed++;
      const out = side * (road.width / 2 + 2.6 + chance(seed) * 1.6);
      plant({ x: a.x + ((b.x - a.x) * at + (b.z - a.z) * out) / length, z: a.z + ((b.z - a.z) * at - (b.x - a.x) * out) / length }, seed, 8);
    }
  }
  for (let x = -330; x <= 330; x += 15) for (let z = -330; z <= 330; z += 15) {
    seed++;
    if (chance(seed + 0.1) < 0.6) plant({ x: x + (chance(seed) - 0.5) * 12, z: z + (chance(seed + 0.4) - 0.5) * 12 }, seed, 9);
  }
  return trees;
}
