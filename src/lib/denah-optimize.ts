import { type Document, Logger, type Material, WebIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, EXTTextureWebP, KHRMaterialsEmissiveStrength, KHRMaterialsPBRSpecularGlossiness, KHRMaterialsUnlit, KHRMeshQuantization, KHRTextureTransform } from "@gltf-transform/extensions";
import { cloneDocument, dedup, flatten, getBounds, join, meshopt, metalRough, prune, simplify, unpartition, unweld, weld, clearNodeTransform } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

/** Mengecilkan satu gambar; dipisah karena browser memakai canvas dan Node memakai sharp. */
export type ShrinkImage = (image: Uint8Array, mimeType: string, maxSize: number) => Promise<{ image: Uint8Array; mimeType: string }>;
export interface OptimizedModel {
  /** Model yang dilihat dari dekat. */
  near: Uint8Array;
  /** Bentuk ringan untuk dilihat dari jauh, dimuat lebih dulu. */
  far: Uint8Array;
  /** Lebar, tinggi, dan panjang asli; dipakai untuk menjaga proporsi. */
  size: [number, number, number];
  triangles: { before: number; near: number; far: number };
}
export interface OptimizeOptions {
  maxBytes: number;
  /** Putaran model (derajat) agar sisi depannya menghadap +z, seperti rumah lain di denah. */
  turn?: number;
  onProgress?: (step: string) => void;
}

/** Dicoba berurutan sampai berkasnya muat. */
const NEAR_LEVELS = [
  { triangles: 50_000, texture: 1024, error: 0.004 },
  { triangles: 35_000, texture: 1024, error: 0.01 },
  { triangles: 25_000, texture: 512, error: 0.02 },
  { triangles: 15_000, texture: 512, error: 0.05 },
];
const FAR_LEVEL = { triangles: 1_500, texture: 256, error: 0.08 };
const MAX_VERTICES = 100_000;

function reader() {
  return new WebIO()
    .registerExtensions([EXTMeshoptCompression, EXTTextureWebP, KHRMaterialsEmissiveStrength, KHRMaterialsPBRSpecularGlossiness, KHRMaterialsUnlit, KHRMeshQuantization, KHRTextureTransform])
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
}

function primitives(doc: Document) { return doc.getRoot().listMeshes().flatMap(mesh => mesh.listPrimitives()); }
function triangleCount(doc: Document) {
  return primitives(doc).reduce((sum, p) => sum + (p.getIndices()?.getCount() ?? p.getAttribute("POSITION")?.getCount() ?? 0) / 3, 0);
}
function vertexCount(doc: Document) { return primitives(doc).reduce((sum, p) => sum + (p.getAttribute("POSITION")?.getCount() ?? 0), 0); }

/** Bangunan dilihat di HP: warna dipertahankan, peta detail yang boros memori dilepas. */
function simplifyMaterial(material: Material, keepNormal: boolean) {
  if (material.getMetallicRoughnessTexture()) material.setMetallicRoughnessTexture(null).setMetallicFactor(0).setRoughnessFactor(0.9);
  // Logam tanpa pantulan lingkungan tampak hitam di denah.
  if (material.getMetallicFactor() > 0.3) material.setMetallicFactor(0.3);
  material.setOcclusionTexture(null);
  if (!keepNormal) material.setNormalTexture(null);
}

async function reduce(source: Document, level: { triangles: number; texture: number; error: number }, shrink: ShrinkImage, far: boolean) {
  const doc = cloneDocument(source).setLogger(source.getLogger());
  for (const material of doc.getRoot().listMaterials()) simplifyMaterial(material, !far);
  await doc.transform(prune());
  const before = triangleCount(doc);
  if (before > level.triangles) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: level.triangles / before, error: level.error, lockBorder: false }));
  // Model dari banyak potongan kecil tidak bisa disederhanakan dengan rapi.
  // Dari jauh potongan itu tidak terlihat, jadi bentuk kasar sudah cukup.
  if (far && triangleCount(doc) > level.triangles * 2) await sloppy(doc, level.triangles);
  const textures = doc.getRoot().listTextures();
  for (const texture of textures) {
    const image = texture.getImage();
    if (!image) continue;
    const isNormal = doc.getRoot().listMaterials().some(m => m.getNormalTexture() === texture);
    const small = await shrink(image, texture.getMimeType(), isNormal ? Math.min(512, level.texture) : level.texture);
    texture.setImage(small.image).setMimeType(small.mimeType).setURI("");
  }
  if (textures.some(t => t.getMimeType() === "image/webp")) doc.createExtension(EXTTextureWebP).setRequired(true);
  await doc.transform(prune(), dedup(), unpartition(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  return { bytes: await reader().writeBinary(doc), triangles: triangleCount(doc), vertices: vertexCount(doc) };
}

async function sloppy(doc: Document, target: number) {
  const ratio = target / triangleCount(doc);
  for (const primitive of primitives(doc)) {
    const indices = primitive.getIndices(), position = primitive.getAttribute("POSITION");
    if (!indices || !position) continue;
    const points = new Float32Array(position.getCount() * 3), point = [0, 0, 0];
    for (let i = 0; i < position.getCount(); i++) points.set(position.getElement(i, point), i * 3);
    const count = Math.max(3, Math.floor(indices.getCount() * ratio / 3) * 3);
    const [result] = MeshoptSimplifier.simplifySloppy(new Uint32Array(indices.getArray()!), points, 3, null, count, 1);
    if (result.length) indices.setArray(new Uint32Array(result));
  }
  await doc.transform(unweld(), weld());
}

/** Kecilkan GLB besar menjadi sepasang model ringan, di browser admin maupun di Node. */
export async function optimizeModel(input: Uint8Array, shrink: ShrinkImage, { maxBytes, turn = 0, onProgress = () => {} }: OptimizeOptions): Promise<OptimizedModel> {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  onProgress("Membaca model");
  let doc: Document;
  try { doc = await reader().readBinary(input); } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    if (/draco|basisu|extension/i.test(reason)) throw new Error("Model memakai kompresi yang belum didukung. Ekspor ulang sebagai GLB tanpa kompresi Draco atau KTX2.");
    throw new Error("Berkas bukan GLB yang valid.");
  }
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  const root = doc.getRoot();
  root.listAnimations().forEach(a => a.dispose()); root.listCameras().forEach(c => c.dispose());
  root.listSkins().forEach(s => s.dispose());
  for (const p of primitives(doc)) for (const name of p.listSemantics()) {
    if (/^(JOINTS|WEIGHTS|TANGENT)/.test(name) || (name.startsWith("TEXCOORD_") && Number(name.slice(9)) > 1)) p.setAttribute(name, null);
  }
  for (const p of primitives(doc)) p.listTargets().forEach(t => { p.removeTarget(t); t.dispose(); });
  await doc.transform(metalRough(), dedup(), flatten(), prune());
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  if (!scene || !triangleCount(doc)) throw new Error("Model kosong.");
  // Transformasi dipanggang ke titik, lalu model ditaruh di tanah dan dipusatkan.
  if (turn) {
    const half = turn * Math.PI / 360;
    for (const node of scene.listChildren()) {
      const pivot = doc.createNode().setRotation([0, Math.sin(half), 0, Math.cos(half)]);
      scene.removeChild(node); pivot.addChild(node); scene.addChild(pivot);
    }
  }
  const { min, max } = getBounds(scene);
  const size = max.map((v, i) => v - min[i]) as [number, number, number];
  if (!size.every(v => Number.isFinite(v)) || Math.max(...size) <= 0) throw new Error("Ukuran model tidak terbaca.");
  for (const node of scene.listChildren()) {
    const pivot = doc.createNode().setTranslation([-(min[0] + max[0]) / 2, -min[1], -(min[2] + max[2]) / 2]);
    scene.removeChild(node); pivot.addChild(node); scene.addChild(pivot);
  }
  await doc.transform(flatten());
  for (const node of scene.listChildren()) clearNodeTransform(node);
  onProgress("Menyederhanakan bentuk");
  await doc.transform(join({ keepMeshes: false, keepNamed: false }), weld(), prune());
  const before = triangleCount(doc);
  let near = await reduce(doc, NEAR_LEVELS[0], shrink, false);
  for (const level of NEAR_LEVELS.slice(1)) {
    if (near.bytes.byteLength <= maxBytes && near.vertices <= MAX_VERTICES) break;
    onProgress("Mengecilkan lagi agar muat");
    near = await reduce(doc, level, shrink, false);
  }
  if (near.bytes.byteLength > maxBytes || near.vertices > MAX_VERTICES) throw new Error("Model ini terlalu rumit untuk dikecilkan otomatis. Gabungkan bagian-bagiannya di aplikasi 3D, lalu coba lagi.");
  onProgress("Membuat versi jarak jauh");
  const far = await reduce(doc, FAR_LEVEL, shrink, true);
  return { near: near.bytes, far: far.bytes, size, triangles: { before: Math.round(before), near: Math.round(near.triangles), far: Math.round(far.triangles) } };
}
