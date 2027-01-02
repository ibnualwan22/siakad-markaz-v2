import test from "node:test";
import assert from "node:assert/strict";
import { Document, WebIO } from "@gltf-transform/core";
import sharp from "sharp";
import { optimizeModel, type ShrinkImage } from "../src/lib/denah-optimize";
import { validateGlb } from "../src/lib/denah-glb";
import { ASSET_MAX_BYTES } from "../src/lib/denah-scene";

const shrink: ShrinkImage = async (image, _type, size) => ({ image: new Uint8Array(await sharp(image).resize(size, size, { fit: "inside", withoutEnlargement: true }).webp().toBuffer()), mimeType: "image/webp" });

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
  const result = await optimizeModel(source, shrink, { maxBytes: ASSET_MAX_BYTES });
  assert.ok(result.near.byteLength < source.byteLength / 10 && result.far.byteLength < 60_000);
  assert.ok(result.triangles.before > 130_000 && result.triangles.near <= 51_000 && result.triangles.far <= 3_000);
  assert.ok(Math.abs(result.size[0] - 24) < 0.1 && Math.abs(result.size[1] - 18) < 0.1);
  for (const model of [result.near, result.far]) assert.ok(validateGlb(model).vertices > 0);
});

test("turning a model swaps its measured sides, and broken files are explained", async () => {
  const source = await heavy(), turned = await optimizeModel(source, shrink, { maxBytes: ASSET_MAX_BYTES, turn: 90 });
  assert.ok(Math.abs(turned.size[2] - 24) < 0.1);
  await assert.rejects(optimizeModel(new Uint8Array(50), shrink, { maxBytes: ASSET_MAX_BYTES }), /bukan GLB/);
});

test("compressed GLBs cannot hide an oversized decompression", async () => {
  const { far } = await optimizeModel(await heavy(), shrink, { maxBytes: ASSET_MAX_BYTES });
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
