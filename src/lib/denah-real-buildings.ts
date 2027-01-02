import { BUILTIN_ASSETS } from "./denah-builtin-assets";
import { fitSize, type SceneDocument } from "./denah-scene";

export const QOAH_ASSET = BUILTIN_ASSETS.find(a => a.id === "markaz-qoah-baharun")!;

/**
 * "Gedung aula" dulu digambar sebagai Qoah Baharun lewat kode khusus di Jelajah 3D,
 * sementara editor tetap menampilkan aula sederhana. Kini objek itu sendiri memakai
 * model Qoah. Tapaknya tidak melebihi yang lama, jadi titik awal tidak ikut terhalang.
 */
export function withRealBuildings(doc: SceneDocument): SceneDocument {
  if (!doc.objects.some(isOldHall)) return doc;
  return { ...doc, objects: doc.objects.map(o => isOldHall(o) ? { ...o, name: "Qoah Baharun", assetId: QOAH_ASSET.id, ...fitSize(QOAH_ASSET.size!, o.width, o.depth) } : o) };
}
function isOldHall(o: SceneDocument["objects"][number]) { return o.kind === "model" && o.assetId === "builtin-hall" && /gedung aula/i.test(o.name); }
