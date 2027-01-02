import { NextResponse } from "next/server";
import { getSession, isMaxAgeExceeded } from "./auth";
import { checkPermission, hasAnyPermission } from "./permission";
import prisma from "./prisma";
import { EMPTY_SCENE, parseScene, type SceneDocument } from "./denah-scene";
import areaData from "../../public/maps/markaz-area.json";
import { isDenahRequestSameOrigin } from "./denah-request-origin";
import { withBuiltinAssets } from "./denah-builtin-assets";
import { withRealBuildings } from "./denah-real-buildings";
import { withUploadedExtras } from "./denah-uploaded-assets";

export const markazArea = areaData;
export async function sceneAdmin(request: Request, mutation = false) {
  const session = await getSession();
  if (!session || isMaxAgeExceeded(session)) return { error: NextResponse.json({ error: "Sesi login berakhir. Silakan masuk kembali." }, { status: 401 }) };
  const allowed = mutation
    ? await checkPermission("denah_sakan_edit")
    : await hasAnyPermission("denah_sakan", "denah_sakan_edit");
  if (!allowed) return { error: NextResponse.json({ error: "Akses editor kawasan Denah Sakan tidak diizinkan." }, { status: 403 }) };
  if (mutation) {
    if (!isDenahRequestSameOrigin(request)) return { error: NextResponse.json({ error: "Asal permintaan tidak diizinkan. Pastikan editor dibuka dari alamat utama aplikasi." }, { status: 403 }) };
  }
  return { session };
}
export async function sceneAssets(ids?: string[]) {
  const uploaded = await prisma.denahAsset3D.findMany({ where: ids ? { id: { in: ids } } : undefined, select: { id: true, name: true, url: true, bytes: true, vertices: true }, orderBy: { createdAt: "desc" } });
  return withBuiltinAssets(uploaded.map(withUploadedExtras)).filter(asset => !ids || ids.includes(asset.id));
}
export function readStoredScene(value: unknown): SceneDocument { return value ? withRealBuildings(parseScene(value)) : structuredClone(EMPTY_SCENE); }
export function sceneFailure(error: unknown) {
  console.error("Denah 3D:", error instanceof Error ? error.message : "Unknown failure");
  const missing = typeof error === "object" && error && "code" in error && error.code === "P2021";
  return NextResponse.json({ error: missing ? "Penyimpanan editor belum siap. Jalankan migrasi denah_editor_3d terlebih dahulu." : "Kawasan belum berhasil disimpan atau dimuat. Coba lagi." }, { status: 503 });
}
