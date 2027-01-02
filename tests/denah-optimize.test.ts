import test from "node:test";
import assert from "node:assert/strict";
import { Document, WebIO } from "@gltf-transform/core";
import sharp from "sharp";
import { optimizeModel, type ImageTools, type ShrinkImage } from "../src/lib/denah-optimize";
import { summarizePixels } from "../src/lib/denah-optimize-clean";
import { validateGlb } from "../src/lib/denah-glb";
import { ASSET_MAX_BYTES } from "../src/lib/denah-scene";

const shrink: ShrinkImage = async (image, _type, size) => ({ image: new Uint8Array(await sharp(image).resize(size, size, { fit: "inside", withoutEnlargement: true }).webp().toBuffer()), mimeType: "image/webp" });
const tools: ImageTools = { shrink, sample: async image => summarizePixels(await sharp(image).ensureAlpha().resize(16, 16, { fit: "fill" }).raw().toBuffer()) };

/** Dinding bergelombang yang rapat, bertekstur besar, dan jauh dari titik nol. */
async function heavy() {
  const doc = new Document(), buffer = doc.createBuffer(), n = 260, points: number[] = [], uv: number[] = [], indices: number[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { points.push(i / n * 12, j / n * 9, Math.sin(i / 9) * 0.05 + (i % 2) * 0.01); uv.push(i / n, j / n); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; indices.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); }
  const noise = await sharp({ create: { width: 2048, height: 2048, channels: 3, background: "#888", noise: { type: "gaussian", mean: 128, sigma: 20 } } }).png().toBuffer();
  const material = doc.createMaterial().setBaseColorTexture(doc.createTexture().setImage(new Uint8Array(noise)).setMimeType("image/png"));
  const primitive = doc.createPrimitive().setMaterial(material).setIndices(doc.createAccessor().setArray(new Uint32Array(indices)).setBuffer(buffer))
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(new Float32Array(points)).setBuffer(buffer)).setAttribute("TEXCOORD_0", doc.createAccessor().setType("VEC2").setArray(new Float32Array(uv)).setBuffer(buffer));
  doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(primitive)).setTranslation([500, 40, -300]).setScale([2, 2, 2]));
  return new WebIO().writeBinary(doc);
}

test("a heavy model becomes a small pair that the upload check accepts", async () => {
  const source = await heavy(); assert.ok(source.byteLength > ASSET_MAX_BYTES);
  const result = await optimizeModel(source, tools, { maxBytes: ASSET_MAX_BYTES });
  assert.ok(result.near.byteLength < source.byteLength / 10 && result.far.byteLength < 60_000);
  assert.ok(result.triangles.before > 130_000 && result.triangles.near <= 51_000 && result.triangles.far <= 3_000);
  assert.ok(Math.abs(result.size[0] - 24) < 0.1 && Math.abs(result.size[1] - 18) < 0.1);
  for (const model of [result.near, result.far]) assert.ok(validateGlb(model).vertices > 0);
});

test("turning a model swaps its measured sides, and broken files are explained", async () => {
  const source = await heavy(), turned = await optimizeModel(source, tools, { maxBytes: ASSET_MAX_BYTES, turn: 90 });
  assert.ok(Math.abs(turned.size[2] - 24) < 0.1);
  await assert.rejects(optimizeModel(new Uint8Array(50), tools, { maxBytes: ASSET_MAX_BYTES }), /bukan GLB/);
});

test("compressed GLBs cannot hide an oversized decompression", async () => {
  const { far } = await optimizeModel(await heavy(), tools, { maxBytes: ASSET_MAX_BYTES });
  const view = new DataView(far.buffer, far.byteOffset), length = view.getUint32(12, true);
  const text = new TextDecoder().decode(far.subarray(20, 20 + length));
  const json = JSON.parse(text) as { bufferViews: { extensions?: { EXT_meshopt_compression?: { count: number } } }[] };
  json.bufferViews.find(v => v.extensions?.EXT_meshopt_compression)!.extensions!.EXT_meshopt_compression!.count = 99_999_999;
  const body = new TextEncoder().encode(JSON.stringify(json)), padded = new Uint8Array(Math.ceil(body.length / 4) * 4).fill(32); padded.set(body);
  const out = new Uint8Array(20 + padded.length + far.length - 20 - length), o = new DataView(out.buffer);
  out.set(far.subarray(0, 20)); out.set(padded, 20); out.set(far.subarray(20 + length), 20 + padded.length);
  o.setUint32(8, out.length, true); o.setUint32(12, padded.length, true);
  assert.throws(() => validateGlb(out));
});

/** Tiruan ekspor editor arsitektur web: alas 30×30, rangka utilitas, tekstur kosong, pintu kembar, dan isi ruangan. */
async function architectural() {
  const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene(), site = doc.createNode("site_abc"), building = doc.createNode("building_abc");
  scene.addChild(doc.createNode("scene-renderer").addChild(site)); site.addChild(building);
  const blank = doc.createTexture().setImage(new Uint8Array(await sharp({ create: { width: 64, height: 64, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer())).setMimeType("image/png");
  const empty = doc.createMaterial("kosong").setBaseColorTexture(blank), red = doc.createMaterial("merah").setBaseColorFactor([1, 0, 0, 1]);
  const box = (w: number, h: number, d: number, material = red) => {
    const g = [[-1, 0, -1], [1, 0, -1], [1, 1, -1], [-1, 1, -1], [-1, 0, 1], [1, 0, 1], [1, 1, 1], [-1, 1, 1]].flatMap(([x, y, z]) => [x * w / 2, y * h, z * d / 2]);
    const faces = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5, 3, 7, 6, 3, 6, 2, 0, 1, 5, 0, 5, 4];
    return doc.createMesh().addPrimitive(doc.createPrimitive().setMaterial(material).setIndices(doc.createAccessor().setArray(new Uint16Array(faces)).setBuffer(buffer))
      .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(new Float32Array(g)).setBuffer(buffer)).setAttribute("TEXCOORD_0", doc.createAccessor().setType("VEC2").setArray(new Float32Array(16)).setBuffer(buffer)));
  };
  const put = (parent: ReturnType<Document["createNode"]>, name: string, mesh: ReturnType<typeof box>, at: [number, number, number]) => parent.addChild(doc.createNode(name).setMesh(mesh).setTranslation(at));
  put(site, "", box(30, 0.01, 30), [0, -0.05, 0]);
  put(building, "wall_a", box(10, 4, 8, empty), [0, -0.5, 0]);
  put(building, "slab_jalan", box(24, 0.05, 6), [0, 0, 12]);
  put(building, "slab_teras", box(4, 0.05, 2), [0, 0, 3]);
  put(building, "sofa", box(2, 1, 2), [0, 0.5, 0]);
  put(building, "bonesframing_x", box(0.3, 10, 0.3), [12, -1.8, 0]);
  const door = box(1, 2, 0.1);
  put(building, "door_1", door, [-3, 0, 4.06]); put(building, "door_2", door, [3, 0, 4.06]);
  return new WebIO().writeBinary(doc);
}

test("an architectural export keeps only the building, standing on the ground, with sensible colours", async () => {
  const { near, size, triangles } = await optimizeModel(await architectural(), tools, { maxBytes: ASSET_MAX_BYTES, trimPaving: true });
  // Tanpa alas dan tiang: lebar dinding 10, tinggi di atas tanah 3,5, panjang 8 ditambah pintu.
  assert.ok(Math.abs(size[0] - 10) < 0.01 && Math.abs(size[1] - 3.5) < 0.03 && Math.abs(size[2] - 8.11) < 0.02, size.join(" × "));
  const whole = await optimizeModel(await architectural(), tools, { maxBytes: ASSET_MAX_BYTES });
  assert.ok(whole.size[0] > 23.9, "tanpa permintaan, jalan tetap dipertahankan");
  assert.ok(triangles.near < triangles.before, "isi ruangan tidak ikut");
  const json = JSON.parse(new TextDecoder().decode(near.subarray(20, 20 + new DataView(near.buffer, near.byteOffset).getUint32(12, true)))) as { materials: unknown[]; meshes: { primitives: { attributes: { POSITION: number } }[] }[] };
  assert.equal(json.materials.length, 1);
  assert.equal(json.meshes.reduce((n, m) => n + m.primitives.length, 0), 1);
});
