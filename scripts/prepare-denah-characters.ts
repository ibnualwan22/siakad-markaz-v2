/**
 * Ringankan karakter Jelajah 3D tanpa mengubah sendi dan animasinya.
 *   npx tsx scripts/prepare-denah-characters.ts <masukan.glb> <keluaran.glb> <segitiga> <animasi,...> [galat]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Logger, WebIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, EXTTextureWebP, KHRMaterialsEmissiveStrength, KHRMeshQuantization, KHRTextureTransform } from "@gltf-transform/extensions";
import { dedup, join, meshopt, palette, prune, resample, unpartition, unweld, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import { removeSurroundings, repairMaterials, summarizePixels } from "../src/lib/denah-optimize-clean";

async function main() {
  const [input, output, budget, clips, error = "0.0015"] = process.argv.slice(2);
  if (!clips) throw new Error("Pakai: npx tsx scripts/prepare-denah-characters.ts <masukan.glb> <keluaran.glb> <segitiga> <animasi,...> [galat]");
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const io = new WebIO().setLogger(new Logger(Logger.Verbosity.ERROR)).registerExtensions([EXTMeshoptCompression, EXTTextureWebP, KHRMaterialsEmissiveStrength, KHRMeshQuantization, KHRTextureTransform])
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
  const doc = await io.readBinary(new Uint8Array(readFileSync(input))); doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  const root = doc.getRoot(), scene = root.listScenes()[0];
  // Alas lantai editor 3D ikut berjalan di bawah karakter dan berebut tempat dengan rumput.
  removeSurroundings(scene, () => false);
  for (const animation of root.listAnimations()) if (!clips.split(",").some(name => animation.getName().includes(name))) animation.dispose();
  await repairMaterials(doc, scene, async image => summarizePixels(await sharp(image).ensureAlpha().resize(16, 16, { fit: "fill" }).raw().toBuffer()));
  const primitives = () => root.listMeshes().flatMap(mesh => mesh.listPrimitives());
  const triangles = () => primitives().reduce((sum, p) => sum + (p.getIndices()?.getCount() ?? p.getAttribute("POSITION")!.getCount()) / 3, 0);
  await doc.transform(dedup(), resample(), prune({ keepLeaves: true }), palette({ min: 2 }), join({ keepMeshes: false, keepNamed: false }), weld(), prune({ keepLeaves: true }));
  const before = triangles(), ratio = Math.min(1, Number(budget) / before);
  for (const primitive of primitives()) {
    const indices = primitive.getIndices(), position = primitive.getAttribute("POSITION")!; if (!indices) continue;
    const points = new Float32Array(position.getCount() * 3), point = [0, 0, 0];
    for (let i = 0; i < position.getCount(); i++) points.set(position.getElement(i, point), i * 3);
    // Mata dan jari dijaga agar tidak hancur; tepi dikunci karena wajah tersusun dari beberapa potongan,
    // dan galatnya kecil supaya kain tidak menembus tulisan di dada.
    const count = Math.max(Math.min(indices.getCount(), 360), Math.floor(indices.getCount() * ratio / 3) * 3);
    const [result] = MeshoptSimplifier.simplify(new Uint32Array(indices.getArray()!), points, 3, count, Number(error), ["LockBorder"]);
    indices.setArray(new Uint32Array(result));
  }
  await doc.transform(unweld(), weld());
  for (const texture of root.listTextures()) {
    if (/^Palette/.test(texture.getName())) continue;
    texture.setImage(new Uint8Array(await sharp(texture.getImage()!).resize(512, 512, { fit: "inside", withoutEnlargement: true }).webp({ quality: 85 }).toBuffer())).setMimeType("image/webp").setURI("");
    doc.createExtension(EXTTextureWebP).setRequired(true);
  }
  await doc.transform(prune({ keepLeaves: true }), dedup(), unpartition(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  const bytes = await io.writeBinary(doc); writeFileSync(output, bytes);
  console.log(output.split("/").pop(), `${Math.round(before)} → ${Math.round(triangles())} segitiga, ${(bytes.byteLength / 1e3).toFixed(0)} KB, ${primitives().length} bagian, ${root.listAnimations().length} animasi`);
}
void main().catch(error => { console.error(error); process.exit(1); });
