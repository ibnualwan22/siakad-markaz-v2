import test from "node:test";
import assert from "node:assert/strict";
import area from "../public/maps/markaz-area.json";
import { HOUSE_SETBACK, ROAD_CLEARANCE, rectsOverlap, roadClearance, tidyHouses, toWorld, visibleHouses } from "../src/lib/denah-layout";
import { BANNER_WIDTH, landmarkKind, planLandmarks, type LandmarkSource } from "../src/lib/denah-landmarks";
import { planTrees } from "../src/lib/denah-trees";
import { EMPTY_SCENE, newSceneObject, sceneHouses, sceneSpawn, type SceneDocument } from "../src/lib/denah-scene";
import { MARKAZ_ORIGIN, isWalkable, type ExploreArea, type PointXZ } from "../src/lib/markaz-explore";

const box = (id: number, x: number, z: number, width: number, depth: number) => ({ id, height: 3.2, points: [{ x, z }, { x: x + width, z }, { x: x + width, z: z + depth }, { x, z: z + depth }] });
const street = (buildings: ExploreArea["buildings"]): ExploreArea => ({ source: "test", capturedAt: "test", buildings, roads: [{ id: 1, name: "Jalan", width: 6, points: [{ x: -100, z: 0 }, { x: 100, z: 0 }] }] });
const pin = (id: string, point: PointXZ, extra: Partial<LandmarkSource> = {}): LandmarkSource => ({
  id, nama: id, ...extra,
  latitude: MARKAZ_ORIGIN.latitude - point.z / 110540,
  longitude: MARKAZ_ORIGIN.longitude + point.x / (111320 * Math.cos(MARKAZ_ORIGIN.latitude * Math.PI / 180)),
});

test("houses on the road, too far from it, or turned away all end up on one building line", () => {
  const sample = street([box(1, -40, 1, 10, 8), box(2, 0, 18, 8, 8), box(3, 40, -9, 6, 12)]);
  const { houses, dropped } = tidyHouses(sample);
  assert.equal(houses.length, 3); assert.equal(dropped.length, 0);
  for (const house of houses) {
    assert.ok(Math.abs(roadClearance(sample, house) - HOUSE_SETBACK) < 0.05);
    const front = toWorld(house, 0, house.depth / 2);
    assert.ok(Math.abs(front.z) < Math.abs(house.z), "front faces the road");
  }
});

test("a house behind another one, or far out in a field, keeps its place", () => {
  const { byId } = tidyHouses(street([box(1, 0, 6, 10, 8), box(2, 0, 17, 10, 8), box(3, 50, 60, 10, 8)]));
  assert.ok(Math.abs(byId.get(2)!.z - 21) < 0.01);
  assert.ok(Math.abs(byId.get(3)!.z - 64) < 0.01);
  assert.equal(byId.get(1)!.roadside, true); assert.equal(byId.get(2)!.roadside, false);
});

test("the real map has no house on a road and no overlapping houses", () => {
  const { houses, dropped } = tidyHouses(area);
  assert.ok(dropped.length <= 1, "only the duplicate footprint inside another building is dropped");
  for (const house of houses) assert.ok(roadClearance(area, house) >= ROAD_CLEARANCE - 1e-6, `house ${house.id}`);
  for (let i = 0; i < houses.length; i++) for (let j = 0; j < i; j++) assert.equal(rectsOverlap(houses[i], houses[j], 0.06), false, `${houses[i].id} and ${houses[j].id}`);
});

test("tidied houses never cover the admin's own buildings or chosen spawn", () => {
  const house = tidyHouses(area).houses.find(h => h.roadside)!;
  const object = { ...newSceneObject("building", { x: house.x, z: house.z }), rotation: house.rotation * 180 / Math.PI };
  const doc: SceneDocument = { ...EMPTY_SCENE, objects: [object] };
  assert.ok(sceneHouses(area, doc).every(h => !rectsOverlap(h, { ...object, rotation: house.rotation }, 0.3)));
  assert.equal(visibleHouses(area, new Set([house.id]), []).some(h => h.id === house.id), false);
  const moved = tidyHouses(area).houses.find(h => Math.hypot(h.x, h.z) < 200 && h.roadside)!;
  assert.ok(sceneSpawn(area, { ...EMPTY_SCENE, spawn: { x: moved.x, z: moved.z, heading: 0 } }), "a published spawn stays usable");
});

test("only sakan, maktab and qoah pins become landmarks", () => {
  assert.equal(landmarkKind({ nama: "Al-Hadad", sakan: "Al-Hadad" }), "sakan");
  assert.equal(landmarkKind({ nama: "Al-Hadad", sakan: null }), null);
  assert.equal(landmarkKind({ nama: "Maktab Pusat" }), "maktab");
  for (const nama of ["Qoah Baharun", "Qo'ah 1", "Qa’ah Kubro"]) assert.equal(landmarkKind({ nama }), "qoah");
  for (const nama of ["Warung", "Quran Center", "Kuah Bakso"]) assert.equal(landmarkKind({ nama }), null);
});

test("a sakan replaces its house, gets a banner off the road, and leaves its gate open", () => {
  const sample = street([box(1, 0, 8, 12, 10), box(2, 30, 8, 12, 10), box(3, 60, 8, 12, 10)]);
  const plan = planLandmarks(sample, EMPTY_SCENE, [pin("a", { x: 6, z: 12 }, { sakan: "Al-Hadad", lantai: 2 }), pin("Maktab", { x: 36, z: 5 }), pin("Warung", { x: 66, z: 12 })]);
  assert.deepEqual(plan.houses.map(h => h.id), [3]);
  const [sakan, maktab] = ["a", "Maktab"].map(id => plan.landmarks.find(l => l.id === id)!);
  assert.equal(sakan.name, "Al-Hadad"); assert.equal(sakan.floors, 2); assert.equal(sakan.buildingId, 1);
  assert.ok(sakan.yard > 1); assert.ok(sakan.banner);
  assert.ok(roadClearance(sample, { ...sakan.banner!, width: 0.4, depth: 0.4 }) > 0);
  assert.ok(BANNER_WIDTH / 2 - sakan.banner!.shift <= sakan.yard, "the board stays in front of the walls");
  assert.equal(maktab.banner, null); assert.equal(maktab.yard, 0);
  const plot = { ...sakan.body!, ...toWorld(sakan.body!, 0, sakan.yard / 2), depth: sakan.body!.depth + sakan.yard };
  assert.equal(isWalkable(toWorld(plot, 0, plot.depth / 2), sakan.obstacles), true);
  assert.equal(isWalkable(toWorld(plot, 3.5, plot.depth / 2), sakan.obstacles), false);
});

test("two pins in one building use neighbours, and hand-placed buildings only gain a banner", () => {
  const sample = street([box(1, 0, 8, 12, 10), box(2, 14, 8, 12, 10)]);
  const both = planLandmarks(sample, EMPTY_SCENE, [pin("a", { x: 5, z: 12 }, { sakan: "A" }), pin("b", { x: 6, z: 12 }, { sakan: "B" })]);
  assert.deepEqual(both.landmarks.map(l => l.buildingId).sort(), [1, 2]);
  const object = { ...newSceneObject("building", { x: 6, z: 12 }), replacesBuildingId: 1 };
  const [own] = planLandmarks(sample, { ...EMPTY_SCENE, objects: [object] }, [pin("a", { x: 5, z: 12 }, { sakan: "A" })]).landmarks;
  assert.equal(own.body, null); assert.equal(own.buildingId, null); assert.ok(own.banner);
  assert.deepEqual(planLandmarks(sample, EMPTY_SCENE, [pin("far", { x: 80, z: 80 }, { sakan: "Far" })]).landmarks, []);
});

test("landmarks across the real map keep every banner and wall off the roads", () => {
  const places = tidyHouses(area).houses.filter((h, i) => i % 25 === 0 && Math.hypot(h.x, h.z) < 280).map(h => pin(String(h.id), h, { sakan: `S${h.id}`, lantai: 2 }));
  const { landmarks } = planLandmarks(area, EMPTY_SCENE, places);
  assert.equal(landmarks.length, places.length);
  assert.ok(landmarks.filter(l => l.banner).length >= landmarks.length * 0.95);
  for (const l of landmarks) {
    assert.ok(roadClearance(area, l.body!) >= ROAD_CLEARANCE - 1e-6);
    if (l.banner) assert.ok(roadClearance(area, { ...l.banner, width: 0.4, depth: 0.4 }) > 0);
  }
});

test("trees stay off roads, houses, banners and the view of every sakan", () => {
  const places = tidyHouses(area).houses.filter(h => h.roadside && Math.hypot(h.x, h.z) < 120).slice(0, 8).map(h => pin(String(h.id), h, { sakan: `S${h.id}` }));
  const plan = planLandmarks(area, EMPTY_SCENE, places), trees = planTrees(area, plan.houses, plan.landmarks, []);
  assert.ok(trees.length > 150 && trees.length < 900, `${trees.length} trees`);
  assert.deepEqual(trees, planTrees(area, plan.houses, plan.landmarks, []), "every visitor sees the same trees");
  for (const tree of trees) {
    const trunk = { x: tree.x, z: tree.z, width: 0.4, depth: 0.4, rotation: 0 };
    assert.ok(roadClearance(area, trunk) > 1.4);
    assert.ok(!plan.houses.some(h => rectsOverlap(h, trunk)));
    for (const l of plan.landmarks) {
      assert.ok(!rectsOverlap({ ...l.body!, ...toWorld(l.body!, 0, 3), depth: l.body!.depth + 6 }, trunk));
      if (l.banner) assert.ok(Math.hypot(l.banner.x - tree.x, l.banner.z - tree.z) > 4.5);
    }
  }
});
