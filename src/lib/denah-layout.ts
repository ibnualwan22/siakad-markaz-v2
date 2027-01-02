import { closestOnSegment, isInside, makeObstacle, type ExploreArea, type PointXZ } from "./markaz-explore";
import { housePlacement, segmentDistanceSquared, type HousePlacement } from "./denah-houses";

/** Every house front stands this far from the road edge (the shoulder is 0.5 m). */
export const HOUSE_SETBACK = 1;
/** No house may come closer to any road edge than this, side streets included. */
export const ROAD_CLEARANCE = 0.6;
/** A house facing an open road is pulled forward when its gap is at most this. */
export const HOUSE_MAX_PULL = 25;
/** Houses this close to a road are drawn with full detail. */
const ROADSIDE = 4;
const SNAP_LIMIT = Math.PI / 6;

/** Oriented box; its front is local +z, i.e. world (sin rotation, cos rotation). */
export interface Rect extends PointXZ { width: number; depth: number; rotation: number }
interface Segment { a: PointXZ; b: PointXZ; half: number }

export function toWorld(r: Rect, x: number, z: number): PointXZ {
  const c = Math.cos(r.rotation), s = Math.sin(r.rotation);
  return { x: r.x + x * c + z * s, z: r.z - x * s + z * c };
}
export function rectPoints(r: Rect): PointXZ[] {
  const x = r.width / 2, z = r.depth / 2;
  return [toWorld(r, -x, -z), toWorld(r, x, -z), toWorld(r, x, z), toWorld(r, -x, z)];
}

/** Separating axis test; boxes may intrude by `slack` metres before they count as overlapping. */
export function rectsOverlap(a: Rect, b: Rect, slack = 0.05) {
  const dx = b.x - a.x, dz = b.z - a.z;
  if (Math.hypot(dx, dz) > (Math.hypot(a.width, a.depth) + Math.hypot(b.width, b.depth)) / 2) return false;
  const axes = [a.rotation, a.rotation + Math.PI / 2, b.rotation, b.rotation + Math.PI / 2];
  return axes.every(angle => {
    const x = Math.cos(angle), z = -Math.sin(angle);
    const reach = (r: Rect) => Math.abs(Math.cos(angle - r.rotation)) * r.width / 2 + Math.abs(Math.sin(angle - r.rotation)) * r.depth / 2;
    return Math.abs(dx * x + dz * z) < reach(a) + reach(b) - slack;
  });
}

function roadSegments(area: ExploreArea): Segment[] {
  return area.roads.flatMap(road => road.points.slice(1).map((b, i) => ({ a: road.points[i], b, half: road.width / 2 })));
}

/** Smallest distance from a box to any road edge; negative when it stands on the road. */
function clearance(r: Rect, segments: Segment[], limit = Infinity) {
  const points = rectPoints(r), radius = Math.hypot(r.width, r.depth) / 2;
  let best = limit;
  for (const { a, b, half } of segments) {
    const near = closestOnSegment(r, a, b);
    if (Math.hypot(near.x - r.x, near.z - r.z) - radius - half >= best) continue;
    if (isInside(a, points)) return -half;
    for (let i = 0; i < 4; i++) best = Math.min(best, Math.sqrt(segmentDistanceSquared(points[i], points[(i + 1) % 4], a, b)) - half);
  }
  return best;
}
/** Exact distance from a box to the nearest road edge. */
export function roadClearance(area: ExploreArea, r: Rect) { return clearance(r, roadSegments(area)); }

/** Road point closest to a position, measured from the road edge. */
function closestRoad(p: PointXZ, segments: Segment[]) {
  let gap = Infinity, point = p, along = 0;
  for (const { a, b, half } of segments) {
    const q = closestOnSegment(p, a, b), d = Math.hypot(q.x - p.x, q.z - p.z) - half;
    if (d < gap) { gap = d; point = q; along = Math.atan2(b.x - a.x, b.z - a.z); }
  }
  return { gap, point, along };
}

/** Putaran (radian) agar sisi depan di titik ini tepat menghadap jalan terdekat. */
export function angleToRoad(p: PointXZ, area: ExploreArea) {
  const { point, along } = closestRoad(p, roadSegments(area)), x = point.x - p.x, z = point.z - p.z;
  return Math.hypot(x, z) < 0.5 ? along + Math.PI / 2 : Math.atan2(x, z);
}

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Turn the box so that its front is the side nearest to a road. */
export function faceRoad<T extends Rect>(r: T, area: ExploreArea): T { return face(r, roadSegments(area)).rect; }
function face<T extends Rect>(r: T, segments: Segment[]) {
  let turn = 0, road = { gap: Infinity, point: r as PointXZ, along: 0 };
  for (let k = 0; k < 4; k++) {
    const angle = r.rotation + k * Math.PI / 2, reach = (k % 2 ? r.width : r.depth) / 2;
    const found = closestRoad({ x: r.x + Math.sin(angle) * reach, z: r.z + Math.cos(angle) * reach }, segments);
    if (found.gap < road.gap - 0.2) { road = found; turn = k; }
  }
  const rect = { ...r, rotation: r.rotation + turn * Math.PI / 2, ...(turn % 2 ? { width: r.depth, depth: r.width } : {}) };
  return { rect, road };
}

/** Uniform hash grid so ~1,400 houses do not need to be compared pairwise. */
function createIndex<T extends Rect>(size = 30) {
  const cells = new Map<string, T[]>();
  const keys = (r: Rect) => {
    const radius = Math.hypot(r.width, r.depth) / 2, out: string[] = [];
    for (let x = Math.floor((r.x - radius) / size); x <= Math.floor((r.x + radius) / size); x++)
      for (let z = Math.floor((r.z - radius) / size); z <= Math.floor((r.z + radius) / size); z++) out.push(`${x}:${z}`);
    return out;
  };
  return {
    add(r: T) { for (const key of keys(r)) { const cell = cells.get(key); if (cell) cell.push(r); else cells.set(key, [r]); } },
    hits(r: Rect, slack?: number) { return keys(r).some(key => cells.get(key)?.some(other => rectsOverlap(r, other, slack))); },
    hitsOther(r: Rect, skip: (other: T) => boolean, slack?: number) { return keys(r).some(key => cells.get(key)?.some(other => !skip(other) && rectsOverlap(r, other, slack))); },
  };
}

/** Is there room for something `size` metres wide, `gap` metres away from every road? */
export function createFreeSpace(area: ExploreArea, taken: Rect[]) {
  const segments = roadSegments(area), index = createIndex<Rect>();
  taken.forEach(r => index.add(r));
  return (p: PointXZ, size: number, gap: number) => {
    const spot = { x: p.x, z: p.z, width: size, depth: size, rotation: 0 };
    return !index.hits(spot) && clearance(spot, segments, gap) >= gap;
  };
}

export interface HouseSlot extends HousePlacement { roadside: boolean; floors: number }
/** `dropped` holds duplicate footprints drawn inside a larger building. */
interface Layout { houses: HouseSlot[]; byId: Map<number, HouseSlot>; dropped: number[] }
const layouts = new WeakMap<ExploreArea, Layout>();

/** Tidy the raw footprints once per map: fronts face and line up along the nearest road,
 * nothing stands on a road, and no two houses overlap. Rows behind other houses stay put.
 */
export function tidyHouses(area: ExploreArea): Layout {
  const cached = layouts.get(area);
  if (cached) return cached;
  const segments = roadSegments(area);
  const raw = area.buildings.map(housePlacement), original = createIndex<HousePlacement>();
  raw.forEach(p => original.add(p));

  const jobs = raw.map(p => {
    // Only roads this house could reach or run into matter; most of the map does not.
    const reach = Math.hypot(p.width, p.depth) * 1.5 + HOUSE_MAX_PULL + 10;
    const local = segments.filter(({ a, b }) => { const q = closestOnSegment(p, a, b); return Math.hypot(q.x - p.x, q.z - p.z) < reach; });
    const { rect, road } = face(p, local.length ? local : segments);
    const front = toWorld(rect, 0, rect.depth / 2);
    // A thin corridor from the front to the road finds houses that already block the way.
    const dx = road.point.x - front.x, dz = road.point.z - front.z, length = Math.hypot(dx, dz);
    const corridor = { x: (front.x + road.point.x) / 2, z: (front.z + road.point.z) / 2, width: 0.6, depth: length, rotation: Math.atan2(dx, dz) };
    const firstRow = road.gap <= HOUSE_MAX_PULL && (road.gap <= HOUSE_SETBACK || !original.hitsOther(corridor, other => other.id === p.id));
    if (!firstRow) return { rect, gap: road.gap, firstRow, local };
    // Turn parallel to the road unless the footprint clearly follows another direction.
    const centre = closestRoad(rect, local);
    const across = Math.atan2(centre.point.x - rect.x, centre.point.z - rect.z);
    const normal = [centre.along + Math.PI / 2, centre.along - Math.PI / 2].sort((a, b) => Math.abs(wrap(a - across)) - Math.abs(wrap(b - across)))[0];
    const turn = wrap(normal - rect.rotation);
    return { rect: Math.abs(turn) <= SNAP_LIMIT ? { ...rect, rotation: rect.rotation + turn } : rect, gap: road.gap, firstRow, local };
  });
  jobs.sort((a, b) => Number(b.firstRow) - Number(a.firstRow) || a.gap - b.gap || a.rect.id - b.rect.id);

  const placed = createIndex<HouseSlot>(), byId = new Map<number, HouseSlot>(), dropped: number[] = [];
  for (const { rect, firstRow, local } of jobs) {
    const free = (r: Rect) => clearance(r, local, ROAD_CLEARANCE) >= ROAD_CLEARANCE && !placed.hits(r);
    const found = (firstRow ? alongRoad(rect, local, free) : null) ?? nearby(rect, free);
    if (!found) { dropped.push(rect.id); continue; }
    const roadside = clearance(found, local, ROADSIDE + 1) <= ROADSIDE;
    const slot = { ...rect, ...found, obstacle: makeObstacle(rectPoints(found)), roadside, floors: houseFloors({ ...rect, ...found }, roadside) };
    placed.add(slot); byId.set(slot.id, slot);
  }
  const layout = { byId, dropped, houses: area.buildings.flatMap(b => byId.get(b.id) ?? []) };
  layouts.set(area, layout);
  return layout;
}

/** Keep the front on the building line; give up width or depth before leaving it. */
function alongRoad(r: Rect, segments: Segment[], free: (r: Rect) => boolean): Rect | null {
  const front = { x: Math.sin(r.rotation), z: Math.cos(r.rotation) };
  for (const scale of [1, 0.9, 0.8, 0.7, 0.6]) for (const shift of [0, 0.75, -0.75, 1.5, -1.5, 3, -3]) for (const deep of [1, 0.85, 0.7, 0.55]) {
    const box = { x: r.x, z: r.z, rotation: r.rotation, width: r.width * scale, depth: r.depth * deep };
    if (Math.min(box.width, box.depth) < 2.5 && (scale < 1 || deep < 1)) continue;
    Object.assign(box, toWorld(r, shift, 0));
    // The box may touch a bend first, so settle on the measured clearance in a few steps.
    for (let i = 0; i < 6; i++) {
      const face = toWorld(box, 0, box.depth / 2);
      const gap = clearance(box, segments), onRoad = gap < 0;
      const move = onRoad ? Math.min(-0.5, closestRoad(face, segments).gap - HOUSE_SETBACK) : gap - HOUSE_SETBACK;
      if (Math.abs(move) < 0.02) break;
      box.x += front.x * move; box.z += front.z * move;
    }
    // Beside a dead end the front can slide past the road without ever reaching it.
    if (free(box) && clearance(box, segments) <= HOUSE_SETBACK + 0.5) return box;
  }
  return null;
}

/** Smallest nudge, then smallest shrink, that frees a house without a direct road front. */
function nearby(r: Rect, free: (r: Rect) => boolean): Rect | null {
  for (const scale of [1, 0.9, 0.8, 0.7, 0.6, 0.5]) for (const distance of [0, 0.5, 1, 2, 3, 4, 6, 8]) for (let k = 0; k < (distance ? 8 : 1); k++) {
    const angle = k * Math.PI / 4;
    const box = { ...toWorld(r, Math.sin(angle) * distance, Math.cos(angle) * distance), rotation: r.rotation, width: r.width * scale, depth: r.depth * scale };
    if (free(box)) return box;
  }
  return null;
}

/** Floors are missing from the map, so a few larger roadside homes get a second one. */
function houseFloors(p: Rect & { id: number; height: number }, roadside: boolean) {
  return Math.max(Math.round(p.height / 3.2), roadside && p.width * p.depth > 65 && p.id % 5 === 0 ? 2 : 1);
}

const originals = new WeakMap<HouseSlot, HouseSlot>();

/** Tidied houses that remain after the admin's own scene. A house that would run into a
 * hand-placed building falls back to its original spot, or is left out if that is taken too.
 */
export function visibleHouses(area: ExploreArea, hidden: Set<number>, blockers: Rect[]): HouseSlot[] {
  const blocked = (r: Rect) => blockers.some(b => rectsOverlap(r, b, 0.3));
  const shown = tidyHouses(area).houses.filter(h => !hidden.has(h.id));
  const kept = shown.filter(h => !blocked(h));
  if (kept.length === shown.length) return kept;
  const segments = roadSegments(area), sources = new Map(area.buildings.map(b => [b.id, b]));
  for (const house of shown) if (blocked(house)) {
    let original = originals.get(house);
    if (!original) {
      original = { ...face(housePlacement(sources.get(house.id)!), segments).rect, roadside: house.roadside, floors: house.floors };
      originals.set(house, original);
    }
    if (!blocked(original) && clearance(original, segments, ROAD_CLEARANCE) >= ROAD_CLEARANCE && !kept.some(h => rectsOverlap(h, original))) kept.push(original);
  }
  return kept;
}
