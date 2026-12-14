import prisma from '@/lib/prisma';
import { getActiveAkbarnasBulan, getActiveDufahName } from './absensi';

export interface ActiveSantriProgramInfo {
  santriId: string;
  nama: string;
  isAktif: boolean;
  dufahNama: string | null;
  programId: string | null;
  programNama: string | null;
  programNamaArab: string | null;
  programKategori: string | null;
  kelasNama: string | null;
  isAkbarnas: boolean;
  akbarnasBulan: 1 | 2 | null;
}

function getDufahNumber(name: string | null | undefined): number {
  const match = String(name || '').match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
}

/**
 * Resolves a santri's active period program and Akbarnas month (1 or 2)
 * using SIAKAD's authoritative Dufah / RiwayatSantri records.
 */
export async function getActiveSantriProgramInfo(
  santriId: string,
): Promise<ActiveSantriProgramInfo | null> {
  const cleanId = String(santriId || '').trim();
  if (!cleanId) return null;

  const santri = await prisma.santriInternal.findUnique({
    where: { id: cleanId },
    select: {
      id: true,
      nama: true,
      isAktif: true,
      dufahNama: true,
      riwayatRecords: {
        include: {
          program: {
            select: {
              id: true,
              nama_indo: true,
              nama_arab: true,
              kategori: true,
              durasiBulan: true,
            },
          },
          kelas: {
            select: {
              nama: true,
              is_akbarnas_b2: true,
            },
          },
          dufah: {
            select: {
              nama: true,
              akbarnasBulan: true,
            },
          },
        },
      },
    },
  });

  if (!santri) return null;

  const sortedRiwayat = [...santri.riwayatRecords].sort(
    (a, b) => getDufahNumber(b.dufahNama) - getDufahNumber(a.dufahNama),
  );

  // Prioritas periode aktif:
  // 1. Riwayat pada dufahNama milik santri saat ini (bila ada & punya program)
  // 2. Riwayat pada dufah berjalan global SIAKAD
  // 3. Riwayat terbaru milik santri yang memiliki programId
  let activeRiwayat =
    (santri.dufahNama
      ? sortedRiwayat.find((r) => r.dufahNama === santri.dufahNama && r.programId)
      : undefined) || undefined;

  if (!activeRiwayat) {
    const activeDufahName = await getActiveDufahName();
    if (activeDufahName) {
      activeRiwayat = sortedRiwayat.find(
        (r) => r.dufahNama === activeDufahName && r.programId,
      );
    }
  }

  if (!activeRiwayat) {
    activeRiwayat = sortedRiwayat.find((r) => r.programId) || sortedRiwayat[0];
  }

  const program = activeRiwayat?.program || null;
  const isAkbarnas = Boolean(
    program &&
      (program.nama_indo.toLowerCase().includes('akbarnas') ||
        program.durasiBulan > 1),
  );

  let akbarnasBulan: 1 | 2 | null = null;
  if (isAkbarnas) {
    if (activeRiwayat?.dufah?.akbarnasBulan === 1) {
      akbarnasBulan = 1;
    } else if (activeRiwayat?.dufah?.akbarnasBulan === 2) {
      akbarnasBulan = 2;
    } else if (activeRiwayat?.kelas?.is_akbarnas_b2) {
      akbarnasBulan = 2;
    } else {
      const globalAkbarnas = await getActiveAkbarnasBulan();
      akbarnasBulan = globalAkbarnas.akbarnasBulan;
    }
  }

  return {
    santriId: santri.id,
    nama: santri.nama || 'Santri',
    isAktif: santri.isAktif,
    dufahNama: activeRiwayat?.dufahNama || santri.dufahNama || null,
    programId: program?.id || null,
    programNama: program?.nama_indo || null,
    programNamaArab: program?.nama_arab || null,
    programKategori: program?.kategori || null,
    kelasNama: activeRiwayat?.kelas?.nama || null,
    isAkbarnas,
    akbarnasBulan,
  };
}
