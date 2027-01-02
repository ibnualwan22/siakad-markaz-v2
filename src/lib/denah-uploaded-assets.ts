import type { SceneAsset } from "./denah-scene";

/**
 * Tabel aset hanya menyimpan alamat model. Ukuran asli dititipkan di nama berkas,
 * sedangkan versi jarak jauh dan gambar kecil memakai nama yang sama dengan
 * akhiran berbeda, sehingga tidak perlu mengubah basis data.
 */
const FOLDER = "denah-models/v2/";
const PATTERN = /\/denah-models\/v2\/[0-9a-f-]+_(\d+)x(\d+)x(\d+)\.glb$/;

/** Ukuran disimpan sebagai perbandingan, dengan sisi terpanjang 10000. */
export function uploadedModelId(uuid: string, size: [number, number, number]) {
  const longest = Math.max(...size);
  return `${FOLDER}${uuid}_${size.map(v => Math.max(1, Math.round(v / longest * 10_000))).join("x")}`;
}

export function withUploadedExtras(asset: SceneAsset): SceneAsset {
  const match = PATTERN.exec(asset.url);
  if (!match) return asset;
  // Nomor versi Cloudinary di alamat hanya berlaku untuk berkas utamanya.
  const base = asset.url.replace(/\/v\d+\/(?=denah-models\/)/, "/").replace(/\.glb$/, "");
  return { ...asset, far: `${base}.far.glb`, thumb: `${base}.png`, size: [Number(match[1]) / 1000, Number(match[2]) / 1000, Number(match[3]) / 1000] };
}
