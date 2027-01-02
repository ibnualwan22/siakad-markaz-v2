import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateGlb } from "../src/lib/denah-glb";
import { BUILTIN_ASSETS, withBuiltinAssets } from "../src/lib/denah-builtin-assets";
import { housePlacement } from "../src/lib/denah-houses";
import { EMPTY_SCENE, newSceneObject, parseScene, sceneObstacles, sceneSpawn, validateSceneReferences } from "../src/lib/denah-scene";
import { isWalkable, makeObstacle } from "../src/lib/markaz-explore";
import area from "../public/maps/markaz-area.json";

test("bundled models are self-contained valid GLBs and their metadata matches", () => {
  for (const asset of BUILTIN_ASSETS) {
    const data = readFileSync(`public${asset.url}`);
    assert.equal(data.length, asset.bytes);
    assert.equal(validateGlb(data).vertices, asset.vertices);
    if (asset.far) assert.ok(validateGlb(readFileSync(`public${asset.far}`)).vertices < asset.vertices / 2);
    if (asset.thumb) assert.equal(readFileSync(`public${asset.thumb}`).toString("latin1", 1, 4), "PNG");
  }
});

test("built-in IDs can be saved and published, and uploaded models remain available", () => {
  const upload = { id: "upload", name: "Warung", url: "https://example.com/test.glb", bytes: 100, vertices: 30 };
  const assets = withBuiltinAssets([upload, { ...BUILTIN_ASSETS[0], url: "https://wrong.example" }]);
  assert.equal(assets.length, BUILTIN_ASSETS.length + 1);
  assert.equal(assets[0].url, BUILTIN_ASSETS[0].url);
  const doc = parseScene({ ...EMPTY_SCENE, objects: [newSceneObject("model", { x: 20, z: 20 }, "builtin-hall")] });
  validateSceneReferences(doc, area, assets, true);
});

test("rotated houses use matching placement and collision, respecting hidden replacements", () => {
  const building = { id: 3, height: 4, points: [{ x: -3, z: 1 }, { x: 1, z: -3 }, { x: 3, z: -1 }, { x: -1, z: 3 }] };
  const p = housePlacement(building);
  assert.ok(Math.abs(p.rotation - Math.PI / 4) < 1e-8);
  assert.equal(isWalkable({ x: p.x, z: p.z }, [p.obstacle]), false);
  const sample = { ...area, roads: [], buildings: [building] };
  const [obstacle, ...others] = sceneObstacles(sample, EMPTY_SCENE);
  assert.equal(others.length, 0);
  for (const key of ["minX", "maxX", "minZ", "maxZ"] as const) assert.ok(Math.abs(obstacle[key] - p.obstacle[key]) < 1e-9);
  assert.equal(sceneObstacles(sample, { ...EMPTY_SCENE, hiddenBuildingIds: [3] }).length, 0);
});

test("all real footprints have finite house transforms and a safe spawn", () => {
  for (const building of area.buildings) {
    const p = housePlacement(building);
    assert.ok([p.x, p.z, p.width, p.depth, p.height, p.rotation].every(Number.isFinite));
    assert.ok(p.width > 0 && p.height > 0 && p.depth > 0);
  }
  const spawn = sceneSpawn(area, EMPTY_SCENE);
  assert.ok(spawn);
  assert.equal(isWalkable(spawn.point, sceneObstacles(area, EMPTY_SCENE)), true);
});

test("replacement houses preserve previously walkable road centres across Markaz", () => {
  const original = area.buildings.map(building => makeObstacle(building.points));
  const houses = sceneObstacles(area, EMPTY_SCENE);
  for (const road of area.roads) for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1], b = road.points[i];
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)));
    for (let j = 0; j <= steps; j++) {
      const t = j / steps, point = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
      if (isWalkable(point, original)) {
        assert.equal(isWalkable(point, houses), true, `${road.name}: ${point.x}, ${point.z}`);
      }
    }
  }
});
