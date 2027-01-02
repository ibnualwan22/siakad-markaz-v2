import test from "node:test";
import assert from "node:assert/strict";
import { EMPTY_SCENE, fitSize, freeSpot, newSceneObject, objectRect, removeFromScene, scaleObject, wrapDegrees, type SceneDocument } from "../src/lib/denah-scene";
import { angleToRoad, rectsOverlap } from "../src/lib/denah-layout";
import { QOAH_ASSET, withRealBuildings } from "../src/lib/denah-real-buildings";
import { trueSize } from "../src/lib/denah-scene";
import { uploadedModelId, withUploadedExtras } from "../src/lib/denah-uploaded-assets";
import type { ExploreArea } from "../src/lib/markaz-explore";

const building = { ...newSceneObject("building", { x: 10, z: 10 }), id: "a", width: 12, depth: 8, height: 6 };
const doc: SceneDocument = { ...EMPTY_SCENE, objects: [building] };

test("a free spot is only a position, so copies never inherit another object's ID", () => {
  const spot = freeSpot(doc, building, building);
  assert.deepEqual(Object.keys(spot).sort(), ["x", "z"]);
  assert.equal(rectsOverlap(objectRect(building), objectRect({ ...building, ...spot })), false);
  assert.deepEqual(freeSpot(EMPTY_SCENE, building, { x: 5, z: 6 }), { x: 5, z: 6 });
});

test("deleting a replacement also removes the house it replaced, instead of bringing it back", () => {
  const replaced = { ...doc, objects: [{ ...building, replacesBuildingId: 9 }] };
  assert.deepEqual(removeFromScene(replaced, { type: "object", id: "a" }), { ...EMPTY_SCENE, hiddenBuildingIds: [9] });
  assert.deepEqual(removeFromScene(doc, { type: "object", id: "a" }).hiddenBuildingIds, []);
  const hidden = removeFromScene(doc, { type: "building", id: 4 });
  assert.deepEqual(removeFromScene(hidden, { type: "building", id: 4 }).hiddenBuildingIds, [4]);
});

test("sizes keep the model's proportions and stay within the map's limits", () => {
  const size = fitSize([26, 24, 18], 13, 20);
  assert.deepEqual(size, { width: 13, height: 12, depth: 9 });
  assert.deepEqual(scaleObject(size, 2), { width: 26, height: 24, depth: 18 });
  const biggest = scaleObject(size, 100);
  assert.ok(Math.abs(biggest.height - 40) < 1e-9 && Math.abs(biggest.width / biggest.depth - 13 / 9) < 1e-9);
  const smallest = scaleObject(size, 0); assert.ok(Math.min(...Object.values(smallest)) >= 0.1 - 1e-9);
  assert.deepEqual([190, -190, 180, 540].map(wrapDegrees), [-170, 170, -180, -180]);
});

test("facing the road points the front straight at the nearest one", () => {
  const area: ExploreArea = { source: "t", capturedAt: "t", buildings: [], roads: [{ id: 1, name: "Jalan", width: 3, points: [{ x: -50, z: 0 }, { x: 50, z: 0 }] }] };
  assert.ok(Math.abs(angleToRoad({ x: 0, z: -10 }, area)) < 1e-9); // depan = +z
  assert.ok(Math.abs(Math.abs(angleToRoad({ x: 0, z: 10 }, area)) - Math.PI) < 1e-9);
});

test("uploaded models carry their size, far shape and picture without extra database columns", () => {
  const id = uploadedModelId("0f8b2c1e-1111-4222-8333-944445555666", [26, 24, 18]);
  const asset = { id: "u", name: "Sakan", url: `https://res.cloudinary.com/x/raw/upload/v12345/${id}.glb`, bytes: 1, vertices: 3 };
  const full = withUploadedExtras(asset);
  assert.deepEqual(full.size, [26, 24, 18]);
  assert.equal(full.far, `https://res.cloudinary.com/x/raw/upload/${id}.far.glb`);
  assert.equal(full.thumb, `https://res.cloudinary.com/x/raw/upload/${id}.png`);
  const old = { ...asset, url: "https://res.cloudinary.com/x/raw/upload/v1/denah-models/abc.glb" };
  assert.equal(withUploadedExtras(old), old);
});

test("the old hall becomes the real Qoah without growing its footprint", () => {
  const hall = { ...newSceneObject("model", { x: 3, z: 4 }, "builtin-hall"), name: "Gedung aula", width: 18, height: 7, depth: 14, rotation: 30 };
  const [qoah] = withRealBuildings({ ...EMPTY_SCENE, objects: [hall] }).objects;
  assert.equal(qoah.assetId, QOAH_ASSET.id);
  assert.deepEqual([qoah.id, qoah.x, qoah.z, qoah.rotation], [hall.id, 3, 4, 30]);
  assert.ok(qoah.width <= 18 && qoah.depth <= 14 + 1e-9);
  assert.ok(Math.abs(qoah.width / qoah.depth - QOAH_ASSET.size![0] / QOAH_ASSET.size![2]) < 1e-6);
  const other = { ...EMPTY_SCENE, objects: [{ ...hall, name: "Masjid" }] };
  assert.equal(withRealBuildings(other), other);
});

test("only plausible building sizes are taken as real metres", () => {
  assert.deepEqual(trueSize([14, 5.3, 23.7]), { width: 14, height: 5.3, depth: 23.7 });
  for (const size of [[0.2, 0.1, 0.3], [1400, 530, 2370], [10, 60, 10]] as [number, number, number][]) assert.equal(trueSize(size), null);
});
