import { closestOnSegment, isInside, makeObstacle, toLocal, EXPLORE_RADIUS, type ExploreArea, type Obstacle, type PointXZ } from "./markaz-explore";
import { faceRoad, rectPoints, rectsOverlap, roadClearance, toWorld, type HouseSlot, type Rect } from "./denah-layout";
import { objectRect, placedBuildings, sceneHouses, type SceneDocument } from "./denah-scene";

export type LandmarkKind = "sakan" | "maktab" | "qoah";
export interface LandmarkSource { id: string; nama: string; latitude: number; longitude: number; sakan?: string | null; lantai?: number }
export interface Landmark {
  id: string; name: string; kind: LandmarkKind; floors: number;
  /** Map building this location replaces, or null when the admin's own object stands here. */
  buildingId: number | null;
  /** The admin's own object standing here instead, if any. */
  objectId: string | null;
  /** Walls only. Null means that the building itself is already drawn as a scene object. */
  body: Rect | null;
  /** Depth of the sakan's terrace and yard in front of the walls. */
  yard: number;
  /** `shift` slides the board towards the road so that it never cuts into the walls. */
  banner: { x: number; z: number; rotation: number; shift: number } | null;
  obstacles: Obstacle[];
}

/** Pins sit on or in front of their building; further away the match would be a guess. */
const MATCH_DISTANCE = 25;
export const GATE_WIDTH = 2.6;
export const FENCE_MIN_WIDTH = 7;
export const BANNER_WIDTH = 4.4;

/** Linked sakan first; other places are recognised by the name the admin gave them. */
export function landmarkKind(place: Pick<LandmarkSource, "nama" | "sakan">): LandmarkKind | null {
  if (place.sakan?.trim()) return "sakan";
  const name = place.nama.toLowerCase().replace(/['’‘`ʿʾ-]/g, "");
  if (/\bmaktab/.test(name)) return "maktab";
  if (/\bq[aou]+h?ah?\b/.test(name)) return "qoah";
  if (/\bsakan\b/.test(name)) return "sakan";
  return null;
}

function distanceTo(p: PointXZ, points: PointXZ[]) {
  if (isInside(p, points)) return 0;
  return Math.min(...points.map((a, i) => { const q = closestOnSegment(p, a, points[(i + 1) % points.length]); return Math.hypot(q.x - p.x, q.z - p.z); }));
}

/** Pole on the building line, at the front corner that is clear of roads and neighbours. */
function bannerSpot(area: ExploreArea, front: Rect, taken: Rect[]) {
  for (const out of [0.45, 0.2, -0.3, -0.8]) for (const side of [1, -1, 0]) {
    const spot = toWorld(front, side * (front.width / 2 - 0.35), front.depth / 2 + out);
    const pole = { ...spot, width: 0.4, depth: 0.4, rotation: front.rotation };
    if (roadClearance(area, pole) >= 0.15 && !taken.some(r => rectsOverlap(r, pole))) return { ...spot, rotation: front.rotation };
  }
  return null;
}

function yardObstacles(slot: Rect, yard: number): Obstacle[] {
  if (slot.width < FENCE_MIN_WIDTH) return [];
  const box = (x: number, z: number, width: number, depth: number) => makeObstacle(rectPoints({ ...toWorld(slot, x, z), width, depth, rotation: slot.rotation }));
  const front = slot.depth / 2 - 0.06, wing = (slot.width - GATE_WIDTH) / 2;
  return [
    ...[-1, 1].map(side => box(side * (slot.width / 2 - 0.06), slot.depth / 2 - yard / 2, 0.12, yard)),
    ...[-1, 1].map(side => box(side * (GATE_WIDTH + wing) / 2, front, wing, 0.12)),
  ];
}

/** Turn the web's sakan, maktab and qoah pins into recognisable buildings.
 * All other houses, and everything the admin placed by hand, are left as they are.
 */
export function planLandmarks(area: ExploreArea, doc: SceneDocument, places: LandmarkSource[]) {
  const houses = sceneHouses(area, doc), byId = new Map(houses.map(h => [h.id, h]));
  const objects = placedBuildings(doc);
  const pins = places.flatMap(place => {
    const kind = landmarkKind(place), point = toLocal(place.latitude, place.longitude);
    if (!kind || !Number.isFinite(point.x) || !Number.isFinite(point.z) || Math.hypot(point.x, point.z) >= EXPLORE_RADIUS) return [];
    // Match on the real footprint: pins were placed on the actual map, not on the tidied one.
    const near = area.buildings.filter(b => byId.has(b.id)).map(b => ({ id: b.id, distance: distanceTo(point, b.points) })).filter(b => b.distance <= MATCH_DISTANCE).sort((a, b) => a.distance - b.distance || a.id - b.id);
    const own = objects.map(o => ({ o, distance: distanceTo(point, rectPoints(objectRect(o))) })).filter(o => o.distance <= MATCH_DISTANCE).sort((a, b) => a.distance - b.distance)[0];
    return [{ place, kind, near, own: own && own.distance <= (near[0]?.distance ?? Infinity) + 1 ? own.o : null }];
  });
  pins.sort((a, b) => (a.near[0]?.distance ?? 99) - (b.near[0]?.distance ?? 99) || a.place.id.localeCompare(b.place.id));

  const used = new Set<number>(), matches = pins.map(pin => {
    // Two pins never share one building: the closest keeps it, the other takes its neighbour.
    const id = pin.own ? null : pin.near.find(b => !used.has(b.id))?.id ?? null;
    if (id !== null) used.add(id);
    return { ...pin, slot: id === null ? null : byId.get(id)! };
  });
  const rest = houses.filter(h => !used.has(h.id));
  const landmarks: Landmark[] = matches.flatMap(({ place, kind, own, slot }): Landmark[] => {
    const rect: Rect | null = slot ?? (own ? faceRoad(objectRect(own), area) : null);
    if (!rect) return [];
    const near = (h: Rect) => Math.hypot(h.x - rect.x, h.z - rect.z) < 60;
    const taken: Rect[] = [...houses.filter(h => h !== slot && near(h)), ...objects.map(objectRect).filter(near)];
    const yard = kind === "sakan" && slot ? Math.min(3.6, Math.max(1.4, slot.depth * 0.34)) : 0;
    const spot = kind === "sakan" ? bannerSpot(area, rect, taken) : null;
    const banner = spot && { ...spot, shift: Math.max(0, BANNER_WIDTH / 2 - yard - 0.2) };
    const pole = banner ? [makeObstacle(rectPoints({ ...banner, width: 0.36, depth: 0.36 }))] : [];
    const base = { id: place.id, kind, floors: Math.max(1, Math.min(8, Math.floor(place.lantai ?? 1) || 1)), name: (kind === "sakan" && place.sakan?.trim()) || place.nama, banner };
    if (!slot) return [{ ...base, buildingId: null, objectId: own!.id, body: null, yard: 0, obstacles: pole }];
    // The yard is carved out of the plot, so it can never reach the road or a neighbour.
    const body: Rect = { ...toWorld(slot, 0, -yard / 2), width: slot.width, depth: slot.depth - yard, rotation: slot.rotation };
    return [{ ...base, buildingId: slot.id, objectId: null, body, yard, obstacles: [makeObstacle(rectPoints(body)), ...(yard ? yardObstacles(slot, yard) : []), ...pole] }];
  });
  return { landmarks, houses: rest as HouseSlot[] };
}
