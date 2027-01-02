/**
 * Kecilkan GLB bangunan Markaz menjadi aset bawaan denah.
 *   npx tsx scripts/prepare-denah-models.ts <folder-glb> <folder-keluaran> [id ...]
 * Daftar dan pengaturannya ada di scripts/denah-models.json.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { optimizeModel, type ImageTools } from "../src/lib/denah-optimize";
import { summarizePixels } from "../src/lib/denah-optimize-clean";
import { validateGlb } from "../src/lib/denah-glb";
import { ASSET_MAX_BYTES } from "../src/lib/denah-scene";

interface Recipe { id: string; name: string; source: string; turn?: number; drop?: string[] }
const tools: ImageTools = {
  shrink: async (image, _type, size) => ({ image: new Uint8Array(await sharp(image).resize(size, size, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82, alphaQuality: 90 }).toBuffer()), mimeType: "image/webp" }),
  sample: async image => summarizePixels(await sharp(image).ensureAlpha().resize(16, 16, { fit: "fill", kernel: "nearest" }).raw().toBuffer()),
};

async function main() {
  const [source, target, ...only] = process.argv.slice(2);
  if (!source || !target) throw new Error("Pakai: npx tsx scripts/prepare-denah-models.ts <folder-glb> <folder-keluaran> [id ...]");
  const recipes: Recipe[] = JSON.parse(readFileSync(path.join(__dirname, "denah-models.json"), "utf8"));
  mkdirSync(target, { recursive: true });
  for (const { id, name, source: file, turn, drop = [] } of recipes.filter(r => !only.length || only.includes(r.id))) {
    const input = new Uint8Array(readFileSync(path.join(source, file)));
    const { near, far, size, triangles } = await optimizeModel(input, tools, { maxBytes: ASSET_MAX_BYTES, turn, drop: part => drop.some(prefix => part.startsWith(prefix)) });
    writeFileSync(path.join(target, `${id}.glb`), near); writeFileSync(path.join(target, `${id}.far.glb`), far);
    writeFileSync(path.join(target, `${id}.json`), `${JSON.stringify({ name, bytes: near.byteLength, vertices: validateGlb(near).vertices, size: size.map(v => Math.round(v * 100) / 100) })}\n`);
    console.log(id, `${(input.byteLength / 1e6).toFixed(1)} MB → ${Math.round(near.byteLength / 1e3)} KB + ${Math.round(far.byteLength / 1e3)} KB`, size.map(v => v.toFixed(1)).join(" × "), `${triangles.before} → ${triangles.near} / ${triangles.far}`);
  }
}
void main().catch(error => { console.error(error); process.exit(1); });
