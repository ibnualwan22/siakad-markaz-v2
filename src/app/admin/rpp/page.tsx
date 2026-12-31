import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";
import RppClient from "@/components/admin/rpp-client";

export const dynamic = "force-dynamic";

export default async function RppPage() {
  const session = await getSession();
  const canEdit = await checkPermission("rpp_edit");

  const [files, programs] = await Promise.all([
    prisma.rppFile.findMany({
      orderBy: [{ program: { nama_indo: "asc" } }, { mapelLabel: "asc" }, { namaFile: "asc" }],
      include: {
        program: { select: { id: true, nama_indo: true } },
        mapel: { select: { id: true, nama_indo: true } },
        stars: { where: { userId: session?.userId ?? "" }, select: { id: true } },
      },
    }),
    prisma.program.findMany({
      where: { kategori: "REGULER" },
      orderBy: { nama_indo: "asc" },
      select: {
        id: true,
        nama_indo: true,
        programMapels: {
          orderBy: { urutan: "asc" },
          select: { mapel: { select: { id: true, nama_indo: true } } },
        },
      },
    }),
  ]);

  const initialFiles = files.map((f) => ({
    id: f.id,
    namaFile: f.namaFile,
    driveFileId: f.driveFileId,
    mimeType: f.mimeType,
    mapelLabel: f.mapelLabel,
    catatan: f.catatan,
    programId: f.programId,
    programNama: f.program.nama_indo,
    mapelId: f.mapelId,
    mapelNama: f.mapel?.nama_indo ?? null,
    starred: f.stars.length > 0,
  }));

  const programOptions = programs.map((p) => ({
    id: p.id,
    nama: p.nama_indo,
    mapels: p.programMapels.map((pm) => ({ id: pm.mapel.id, nama: pm.mapel.nama_indo })),
  }));

  // Mapel program yang belum punya file RPP (selain Presensi)
  const covered = new Set(files.filter((f) => f.mapelId).map((f) => `${f.programId}:${f.mapelId}`));
  const missing: { programNama: string; mapelNama: string }[] = [];
  for (const p of programOptions) {
    for (const m of p.mapels) {
      if (m.nama === "Presensi") continue;
      if (!covered.has(`${p.id}:${m.id}`)) missing.push({ programNama: p.nama, mapelNama: m.nama });
    }
  }

  return (
    <RppClient
      initialFiles={initialFiles}
      programs={programOptions}
      missing={missing}
      canEdit={canEdit}
    />
  );
}
