import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { createObjectLayer } from "../src/components/santri/denah-objects";
import { newSceneObject, type SceneAsset } from "../src/lib/denah-scene";

// GLTFExporter memakai FileReader milik browser.
class Reader { result: unknown = null; onloadend: (() => void) | null = null; readAsArrayBuffer(blob: Blob) { void blob.arrayBuffer().then(b => { this.result = b; this.onloadend?.(); }); } }
Object.assign(globalThis, { FileReader: Reader, self: globalThis });
async function glb(width: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, 2, 3), new THREE.MeshStandardMaterial());
  return await new GLTFExporter().parseAsync(mesh, { binary: true }) as ArrayBuffer;
}
const asset = (id: string, far = true): SceneAsset => ({ id, name: id, url: `https://x.test/${id}.glb`, bytes: 2_000_000, vertices: 24, size: [4, 2, 3], ...(far ? { far: `https://x.test/${id}.far.glb` } : {}) });
const settle = () => new Promise(resolve => setTimeout(resolve, 25));

async function withFetch(run: (requests: string[]) => Promise<void>, fail: (url: string) => boolean = () => false) {
  const data = await glb(4), original = globalThis.fetch, requests: string[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    requests.push(url); await new Promise(resolve => setTimeout(resolve, 2)); init?.signal?.throwIfAborted();
    return fail(url) ? new Response(null, { status: 404 }) : new Response(data.slice(0));
  }) as typeof fetch;
  try { await run(requests); } finally { globalThis.fetch = original; }
}
const placed = (id: string, x: number, assetId = id) => ({ ...newSceneObject("model", { x, z: 0 }, assetId), id, width: 12, height: 6, depth: 9 });

test("explorer loads light shapes first and full models only nearby, then frees them", async () => withFetch(async requests => {
  const layer = createObjectLayer(() => {}, () => {}, "building");
  layer.viewFrom({ x: 0, z: 0 });
  layer.sync([placed("dekat", 20), placed("jauh", 250)], [asset("dekat"), asset("jauh")]);
  await settle();
  assert.deepEqual(requests.map(u => u.slice(15)).sort(), ["dekat.far.glb", "dekat.glb", "jauh.far.glb"]);
  layer.viewFrom({ x: 240, z: 0 }); await settle();
  assert.ok(requests.includes("https://x.test/jauh.glb"));
  // Kembali lagi harus mengunduh ulang, tanda model penuhnya memang sudah dilepas.
  layer.viewFrom({ x: 0, z: 0 }); await settle();
  assert.equal(requests.filter(u => u.endsWith("/dekat.glb")).length, 2);
  assert.equal(requests.filter(u => u.endsWith("/dekat.far.glb")).length, 1);
  layer.dispose(); assert.equal(layer.group.children.length, 0);
}));

test("leaving and returning mid-download never strands or duplicates a model", async () => withFetch(async requests => {
  const errors: string[] = [], layer = createObjectLayer(() => {}, n => errors.push(n), "building");
  layer.viewFrom({ x: 0, z: 0 }); layer.sync([placed("a", 20)], [asset("a")]);
  layer.viewFrom({ x: 300, z: 0 }); layer.viewFrom({ x: 0, z: 0 }); await settle();
  assert.equal(requests.filter(u => u.endsWith("/a.glb")).length, 2);
  assert.equal(layer.get("a")!.children.length, 2); // kotak pemilih + satu model
  assert.deepEqual(errors, []); layer.dispose();
}));

test("at most six full models are alive at once", async () => withFetch(async requests => {
  const ids = Array.from({ length: 10 }, (_, i) => `m${i}`), layer = createObjectLayer(() => {}, () => {}, "building");
  layer.viewFrom({ x: 0, z: 0 }); layer.sync(ids.map((id, i) => placed(id, i * 4)), ids.map(id => asset(id)));
  await new Promise(resolve => setTimeout(resolve, 120));
  assert.deepEqual(requests.filter(u => !u.includes(".far")).map(u => u.slice(15, 17)).sort(), ids.slice(0, 6)); layer.dispose();
}));

test("editor loads everything, and moving an object keeps its model in place", async () => withFetch(async requests => {
  const layer = createObjectLayer(() => {}, () => {}), object = placed("a", 250);
  layer.sync([object], [asset("a")]); await settle();
  const root = layer.get("a")!, content = root.children[1];
  layer.sync([{ ...object, x: 10, rotation: 90, width: 24 }], [asset("a")]);
  assert.equal(layer.get("a"), root); assert.equal(root.children[1], content); assert.equal(root.position.x, 10);
  const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  assert.ok(Math.abs(size.z - 24) < 0.01 && Math.abs(size.y - 6) < 0.01);
  assert.equal(requests.filter(u => u.endsWith("/a.glb")).length, 1); layer.dispose();
}));

test("a failed full model keeps the light shape quietly; a fully missing one is reported", async () => {
  await withFetch(async () => {
    const errors: string[] = [], layer = createObjectLayer(() => {}, n => errors.push(n), "building");
    layer.viewFrom({ x: 0, z: 0 }); layer.sync([placed("a", 20), placed("b", 30)], [asset("a"), asset("b", false)]); await settle();
    assert.deepEqual(errors, ["Model sendiri"]); layer.dispose();
  }, url => !url.includes(".far"));
});

test("sizes missing from old uploads are measured once from the model", async () => withFetch(async () => {
  const layer = createObjectLayer(() => {}, () => {});
  const size = await layer.measure({ ...asset("lama", false), size: undefined });
  assert.deepEqual(size.map(v => Math.round(v)), [4, 2, 3]); layer.dispose();
}));
