import prisma from "@/lib/prisma";
import { getActiveDufahName } from "@/lib/absensi";
import { parseDufahNum } from "@/lib/program-sync";

export function cekBatasDurasiGantiProgram(params: {
  durasiAsal?: number | null;
  durasiTujuan?: number | null;
  namaProgramTujuan?: string | null;
}): { ok: true } | { ok: false; error: string } {
  const asal = Math.max(1, Number(params.durasiAsal) || 1);
  const tujuan = Math.max(1, Number(params.durasiTujuan) || 1);

  if (asal <= 1 && tujuan > 1) {
    const labelTujuan = params.namaProgramTujuan ? `${params.namaProgramTujuan} (${tujuan} bulan)` : `berdurasi ${tujuan} bulan`;
    return {
      ok: false,
      error: `Program berdurasi 1 bulan tidak dapat diganti ke program ${labelTujuan}.`,
    };
  }

  return { ok: true };
}

export function getDurasiAsalRiwayat(riwayat?: {
  ppdbProgramDurasi?: number | null;
  program?: { durasiBulan?: number | null } | null;
} | null): number {
  return Math.max(
    1,
    Number(riwayat?.ppdbProgramDurasi ?? riwayat?.program?.durasiBulan ?? 1) || 1
  );
}

/**
 * Mengambil RiwayatSantri aktif milik santri (prioritas Duf'ah aktif dari sistem,
 * fallback ke riwayat dengan nomor Duf'ah terbesar).
 */
export async function resolveActiveRiwayatSantri(santriId: string) {
  const [activeDufahName, allRiwayat] = await Promise.all([
    getActiveDufahName(),
    prisma.riwayatSantri.findMany({
      where: { santriId },
      include: { program: true },
    }),
  ]);

  if (allRiwayat.length === 0) return null;

  if (activeDufahName) {
    const exact = allRiwayat.find((r) => r.dufahNama === activeDufahName);
    if (exact) return exact;
  }

  const sorted = allRiwayat
    .slice()
    .sort((a, b) => parseDufahNum(b.dufahNama) - parseDufahNum(a.dufahNama));
  return sorted[0];
}

export async function validasiGantiProgram(params: {
  santriId: string;
  dufahNama: string;
  targetProgramId: string;
}): Promise<
  | {
      ok: true;
      targetProgram: { id: string; nama_indo: string; durasiBulan: number };
      unchanged: boolean;
    }
  | { ok: false; status: number; error: string }
> {
  const [targetProgram, riwayat] = await Promise.all([
    prisma.program.findUnique({
      where: { id: params.targetProgramId },
      select: { id: true, nama_indo: true, durasiBulan: true },
    }),
    prisma.riwayatSantri.findUnique({
      where: {
        santriId_dufahNama: {
          santriId: params.santriId,
          dufahNama: params.dufahNama,
        },
      },
      select: {
        id: true,
        programId: true,
        ppdbProgramDurasi: true,
        program: { select: { durasiBulan: true } },
      },
    }),
  ]);

  if (!targetProgram) {
    return { ok: false, status: 404, error: "Program tujuan tidak ditemukan." };
  }

  if (riwayat?.programId === targetProgram.id) {
    return { ok: true, targetProgram, unchanged: true };
  }

  // Jika riwayat belum ada atau programId sebelumnya masih null dan ppdbProgramDurasi null,
  // durasiAsal dianggap 1 (aman; pengisian dari PPDB menggunakan jalur sync, bukan manual).
  const durasiAsal = getDurasiAsalRiwayat(riwayat);
  const cek = cekBatasDurasiGantiProgram({
    durasiAsal,
    durasiTujuan: targetProgram.durasiBulan,
    namaProgramTujuan: targetProgram.nama_indo,
  });

  if (!cek.ok) {
    return { ok: false, status: 400, error: cek.error };
  }

  return { ok: true, targetProgram, unchanged: false };
}
