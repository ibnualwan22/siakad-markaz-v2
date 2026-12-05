import { cache } from "react";
import prisma from "@/lib/prisma";
import { calculateStatus } from "@/lib/kelulusan";
import { formatDateIndo, getPredikat, getPredikatTurats, translateDateToArabic } from "@/lib/formatters";
import { getMasterSantriById, getMasterSantriList } from "@/lib/santri-api";
import { getActiveDufahName } from "@/lib/absensi";
import { calcAkbarnasGabungan, calcAkbarnasMapelAverage, calcAkumulatif, calcMapelNilaiAkhir, calcMapelNilaiAkhirUsbuain2, applyNilaiTambahan } from "@/lib/grade-calculator";
import {
  hitungNilaiAkhir as hitungNilaiAkhirHufadz,
  hitungCapaianJuzDufah,
  compareMartabahUlaHufadz,
  isMusyarokah as isMusyarokahHufadz,
  predikatArab as predikatArabHufadz,
  predikatIndo as predikatIndoHufadz,
} from "@/lib/munaqosah-hufadz";

const programInclude = {
  programMapels: {
    include: {
      mapel: true,
    },
    orderBy: {
      urutan: "asc" as const,
    },
  },
  kelasList: {
    where: {
      isActive: true,
      isDeleted: false,
    },
    orderBy: {
      nama: "asc" as const,
    },
  },
};

const programIncludeAllKelas = {
  programMapels: {
    include: {
      mapel: true,
    },
    orderBy: {
      urutan: "asc" as const,
    },
  },
  kelasList: {
    where: {
      isDeleted: false,
    },
    orderBy: {
      nama: "asc" as const,
    },
  },
};

/**
 * Gabungkan nilai Akbarnas lintas dufah per santri.
 * Aturan: perhitungan Akbarnas menggabungkan 2 dufah (2 bulan); mapel
 * bulan_aktif=1 (mis. Hiwar, Ta'birat) hanya diujikan di Bulan 1.
 * Hasil: daftar riwayat dengan nilaiList per mapel yang sudah digabung
 * memakai calcAkbarnasMapelAverage — sama persis seperti angka di syahadah.
 */
async function mergeAkbarnasNilaiPerSantri(riwayatList: any[]): Promise<any[]> {
  const santriIds = [...new Set(riwayatList.map((r: any) => r.santriId))];
  const cohortIds = new Set(riwayatList.map((r: any) => r.id));

  const histList = await prisma.riwayatSantri.findMany({
    where: {
      santriId: { in: santriIds },
      id: { notIn: [...cohortIds] },
      program: { nama_indo: { contains: "akbarnas", mode: "insensitive" } },
    },
    include: { nilaiList: { include: { mapel: true } } },
  });

  const histBySantri = new Map<string, any[]>();
  for (const h of histList) {
    if (!histBySantri.has(h.santriId)) histBySantri.set(h.santriId, []);
    histBySantri.get(h.santriId)!.push(...h.nilaiList);
  }

  return riwayatList.map((r: any) => {
    const allNilai = [...r.nilaiList, ...(histBySantri.get(r.santriId) ?? [])];
    const byMapel = new Map<string, any[]>();
    for (const n of allNilai) {
      if (!byMapel.has(n.mapelId)) byMapel.set(n.mapelId, []);
      byMapel.get(n.mapelId)!.push(n);
    }
    const mergedNilaiList: any[] = [];
    for (const list of byMapel.values()) {
      const base = list[list.length - 1];
      mergedNilaiList.push({ ...base, nilaiAkhir: calcAkbarnasMapelAverage(list) });
    }
    return { ...r, nilaiList: mergedNilaiList };
  });
}

function resolveNilaiAkhirForUsbuMode(
  n: any,
  mapel: { jumlah_tes?: number | null } | null | undefined,
  effectiveUsbuainMode: number,
  isAkbarnas = false,
): number | null {
  if (!n) return null;
  if (n.nilaiAkhir !== null && n.nilaiAkhir !== undefined) return n.nilaiAkhir;
  if (n.nilaiUsbu1 === null && n.nilaiUsbu2 === null && n.nilaiNihai === null) return null;
  if (mapel?.jumlah_tes === 3 && effectiveUsbuainMode === 2) {
    return calcMapelNilaiAkhirUsbuain2({ u1: n.nilaiUsbu1, u2: n.nilaiUsbu2 });
  }
  if (mapel?.jumlah_tes === 3 && effectiveUsbuainMode === 1) {
    return n.nilaiNihai ?? null;
  }
  return calcMapelNilaiAkhir(
    { u1: n.nilaiUsbu1, u2: n.nilaiUsbu2, n: n.nilaiNihai },
    isAkbarnas,
  );
}

function getRequiredProgramMapels(programMapels: any[] | undefined | null): any[] {
  const all = programMapels ?? [];
  const active = all.filter(
    (pm: any) => pm.mapel?.masuk_akumulasi !== false || pm.mapel?.tampil_di_syahadah !== false,
  );
  return active.length > 0 ? active : all;
}

async function checkMartabahUla(programId: string, dufahNama: string, riwayatId: string, isUsbuain: boolean = false): Promise<boolean> {
  // Ambil semua anak di cohort ini
  const whereClause: any = { dufahNama };
  if (!isUsbuain) {
    whereClause.programId = programId;
  }

  const riwayatListRaw = await prisma.riwayatSantri.findMany({
    where: whereClause,
    include: {
      kelas: true,
      nilaiList: {
        include: { mapel: true },
      },
      program: {
        include: {
          programMapels: {
            include: { mapel: true },
          },
        },
      },
    },
  });

  const riwayatList = isUsbuain
    ? riwayatListRaw.filter((r: any) => {
        const kat = (r.program as any)?.kategori ?? "REGULER";
        return (
          kat !== "HUFADZ" &&
          kat !== "TURATS" &&
          (r.jumlah_kolom_usbu ?? r.kelas?.jumlah_kolom_usbu ?? 0) > 0 &&
          !r.program?.nama_indo.toLowerCase().includes("akbarnas")
        );
      })
    : riwayatListRaw;

  if (riwayatList.length === 0) {
    return false;
  }

  // ATURAN AKBARNAS: perhitungan menggabungkan 2 dufah. Mapel bulan_aktif=1
  // hanya ada di Bulan 1, sehingga kelengkapan & rata-rata harus dihitung
  // dari nilai gabungan — sama seperti angka yang tercetak di syahadah.
  let evalList: any[] = riwayatList;
  const sampleProgram = riwayatList[0]?.program;
  const isAkbarnasCohort = !isUsbuain && (sampleProgram?.nama_indo ?? "").toLowerCase().includes("akbarnas");
  const isHufadzCohort = !isUsbuain && (sampleProgram as any)?.kategori === "HUFADZ";
  if (isAkbarnasCohort) {
    evalList = await mergeAkbarnasNilaiPerSantri(riwayatList);
  }

  // Untuk cohort Markaz Hufadz, penentuan Martabah Ula memakai prioritas:
  // 1) Capaian juz baru duf'ah aktif terbanyak, 2) Nilai gabungan 50:50 tertinggi
  // (wajib lulus Program & Munaqosah).
  const munaqosahByKey = new Map<string, any>();
  const munaqosahLatestBySantri = new Map<string, any>();
  const munaqosahListBySantri = new Map<string, any[]>();
  if (isHufadzCohort) {
    const santriIds = [...new Set(evalList.map((r: any) => r.santriId))];
    const munaqosahList = await prisma.munaqosahHufadz.findMany({
      where: { santriId: { in: santriIds } },
      orderBy: { createdAt: "desc" },
    });
    for (const m of munaqosahList) {
      const k = `${m.santriId}_${m.dufahNama}`;
      if (!munaqosahByKey.has(k)) munaqosahByKey.set(k, m);
      if (!munaqosahLatestBySantri.has(m.santriId)) {
        munaqosahLatestBySantri.set(m.santriId, m);
      }
      if (!munaqosahListBySantri.has(m.santriId)) {
        munaqosahListBySantri.set(m.santriId, []);
      }
      munaqosahListBySantri.get(m.santriId)!.push(m);
    }
  }

  let highestAverage = -1;
  let bestHufadz: { riwayatId: string; capaianJuzHufadz: number; nilaiGabunganHufadz: number } | null = null;
  let topRiwayatId: string | null = null;

  for (const riwayat of evalList) {
    const program = riwayat.program;
    if (!program) continue;

    const isHufadzRow = (program as any)?.kategori === "HUFADZ";
    const effectiveUsbuainMode = riwayat.jumlah_kolom_usbu ?? riwayat.kelas?.jumlah_kolom_usbu ?? 0;

    // Pastikan nilaiAkhir terisi sesuai mode usbu' (mode 1 = Nihai, mode 2 = U1/U2)
    const resolvedNilaiList = isAkbarnasCohort
      ? riwayat.nilaiList
      : riwayat.nilaiList.map((n: any) => {
          const pm = program.programMapels.find((p: any) => p.mapelId === n.mapelId);
          const resolvedAkhir = resolveNilaiAkhirForUsbuMode(n, pm?.mapel, effectiveUsbuainMode, false);
          return resolvedAkhir === n.nilaiAkhir ? n : { ...n, nilaiAkhir: resolvedAkhir };
        });

    const accumulativeNilai = resolvedNilaiList.filter((n: any) => {
      const pm = program.programMapels.find((p: any) => p.mapelId === n.mapelId);
      return pm?.mapel.masuk_akumulasi !== false;
    });

    const status = calculateStatus(
      { is_tasmi: isHufadzRow ? true : riwayat.is_tasmi },
      accumulativeNilai.map((n: any) => ({ skor: applyNilaiTambahan(n.nilaiAkhir || 0, n.nilaiTambahan ?? 0) })),
      program
    );

    // Kriteria: HANYA LULUS murni yang boleh menjadi Martabah Ula (Musyarokah TIDAK BOLEH)
    if (status !== "LULUS") continue;

    // Periksa kelengkapan nilai HANYA untuk mapel yang masuk_akumulasi
    let isComplete = true;
    for (const pm of program.programMapels) {
      if (pm.mapel.masuk_akumulasi !== false) {
        const hasNilai = resolvedNilaiList.find((n: any) => n.mapelId === pm.mapelId && n.nilaiAkhir !== null);
        if (!hasNilai) {
          isComplete = false;
          break;
        }
      }
    }

    if (!isComplete) continue;

    const accItems: { score: number; bobot: number }[] = [];
    for (const nilai of resolvedNilaiList) {
      const pm = program.programMapels.find((p: any) => p.mapelId === nilai.mapelId);
      if (!pm || pm.mapel.masuk_akumulasi === false) continue;

      const base = nilai.nilaiAkhir;
      if (base === null) continue;

      const score = applyNilaiTambahan(base, nilai.nilaiTambahan ?? 0);
      accItems.push({ score, bobot: pm.mapel.bobot ?? 1 });
    }

    const avg = calcAkumulatif(accItems);

    if (isHufadzRow) {
      const munaqosah =
        munaqosahByKey.get(`${riwayat.santriId}_${riwayat.dufahNama}`) ??
        munaqosahLatestBySantri.get(riwayat.santriId);
      if (!munaqosah) continue;
      const nilaiTahfidz = hitungNilaiAkhirHufadz(munaqosah);
      if (isMusyarokahHufadz(nilaiTahfidz)) continue;
      const gab5050 = Math.round(((avg + nilaiTahfidz) / 2) * 100) / 100;
      const capaianJuz = hitungCapaianJuzDufah(
        munaqosah,
        munaqosahListBySantri.get(riwayat.santriId) ?? [],
      );
      const candidate = {
        riwayatId: riwayat.id,
        capaianJuzHufadz: capaianJuz,
        nilaiGabunganHufadz: gab5050,
      };
      if (!bestHufadz || compareMartabahUlaHufadz(candidate, bestHufadz) < 0) {
        bestHufadz = candidate;
        topRiwayatId = riwayat.id;
      }
    } else if (avg > highestAverage) {
      highestAverage = avg;
      topRiwayatId = riwayat.id;
    }
  }

  return topRiwayatId === riwayatId;
}

function buildDefaultTemplate() {
  const today = new Date();

  return {
    id: 0,
    tgl_cetak_indo: formatDateIndo(today),
    tgl_cetak_arab: translateDateToArabic(today),
    tgl_mulai_indo: null,
    tgl_mulai_arab: null,
    tgl_selesai_indo: null,
    tgl_selesai_arab: null,
    nama_mudir_indo: "Nama Mudir",
    nama_mudir_arab: "اسم المدير",
    jabatan_mudir_indo: "Mudir Markaz Arabiyah",
    jabatan_mudir_arab: "مدير مركز العربية",
    teks_dufah_akbarnas_arab: null,
    teks_dufah_arab: null,
    // Turats defaults
    nama_mudir_turats: "Ustadz Abdul Wahhab, M.Pd.",
    nama_mudir_turats_arab: null,
    jabatan_mudir_turats: "Direktur Markaz Turats",
    tgl_cetak_turats: null,
    tgl_mulai_turats: null,
    tgl_selesai_turats: null,
    // Hufadz & TTD per lembaga defaults
    nama_mudir_hufadz_indo: null,
    nama_mudir_hufadz_arab: null,
    ttd_mudir_arabiyah_url: null,
    ttd_mudir_turats_url: null,
    ttd_mudir_hufadz_url: null,
  };
}

function serializeProgram(program: {
  id: string;
  nama_indo: string;
  nama_arab: string;
  kkm: number;
  kategori?: string;
  programMapels: Array<{
    urutan: number;
    mapel: {
      id: string;
      nama_indo: string;
      nama_arab: string;
      jumlah_tes: number;
      tampil_di_syahadah: boolean;
      masuk_akumulasi: boolean;
      bobot: number;
      bobot_usbu: number;
      bulan_aktif: number;
      jumlah_tes_b2: number | null;
    };
  }>;
  kelasList?: Array<{
    id: string;
    nama: string;
    isActive?: boolean;
  }>;
}) {
  return {
    id: program.id,
    nama_indo: program.nama_indo,
    nama_arab: program.nama_arab,
    kkm: program.kkm,
    kategori: program.kategori ?? "REGULER",
    mapelList: program.programMapels.map((pm) => ({
      id: pm.mapel.id,
      nama_indo: pm.mapel.nama_indo,
      nama_arab: pm.mapel.nama_arab,
      urutan: pm.urutan,
      jumlah_tes: pm.mapel.jumlah_tes,
      tampil_di_syahadah: pm.mapel.tampil_di_syahadah,
      masuk_akumulasi: pm.mapel.masuk_akumulasi,
      bobot: pm.mapel.bobot,
      bobot_usbu: pm.mapel.bobot_usbu,
      bulan_aktif: pm.mapel.bulan_aktif,
      jumlah_tes_b2: pm.mapel.jumlah_tes_b2,
    })),
    kelasList: program.kelasList ?? [],
  };
}

export async function getProgramCatalog(options?: { includeInactiveKelas?: boolean }) {
  const programList = await prisma.program.findMany({
    include: options?.includeInactiveKelas ? programIncludeAllKelas : programInclude,
    orderBy: {
      nama_indo: "asc",
    },
  });

  return programList.map(serializeProgram);
}

export async function getTemplateData() {
  const template = await prisma.syahadahTemplate.findFirst({
    orderBy: {
      id: "asc",
    },
  });

  return template ?? buildDefaultTemplate();
}

export const getDashboardSantriRows = cache(async function getDashboardSantriRows() {
  const [masterSantriList, initialRiwayatList, activeDufahName, munaqosahList, dufahList] = await Promise.all([
    getMasterSantriList(),
    prisma.riwayatSantri.findMany({
      include: {
        program: {
          include: programInclude,
        },
        kelas: true,
        nilaiList: true,
      },
    }),
    getActiveDufahName(),
    prisma.munaqosahHufadz.findMany({
      orderBy: { createdAt: "desc" },
    }),
    prisma.dufah.findMany({
      select: { nama: true, akbarnasBulan: true },
    }),
  ]);

  const dufahAkbarnasBulanMap = new Map<string, number>();
  for (const d of dufahList) {
    dufahAkbarnasBulanMap.set(d.nama, d.akbarnasBulan);
  }
  const activeDufahAkbarnasBulan = activeDufahName
    ? (dufahAkbarnasBulanMap.get(activeDufahName) ?? 2)
    : 2;

  const munaqosahByKey = new Map<string, (typeof munaqosahList)[0]>();
  const munaqosahLatestBySantri = new Map<string, (typeof munaqosahList)[0]>();
  const munaqosahListBySantri = new Map<string, Array<(typeof munaqosahList)[0]>>();
  for (const m of munaqosahList) {
    const key = `${m.santriId}_${m.dufahNama}`;
    if (!munaqosahByKey.has(key)) munaqosahByKey.set(key, m);
    if (!munaqosahLatestBySantri.has(m.santriId)) munaqosahLatestBySantri.set(m.santriId, m);
    if (!munaqosahListBySantri.has(m.santriId)) munaqosahListBySantri.set(m.santriId, []);
    munaqosahListBySantri.get(m.santriId)!.push(m);
  }

  let riwayatList = [...initialRiwayatList];
  const toCreate: any[] = [];

  for (const masterSantri of masterSantriList) {
    if (!masterSantri.isAktif && !masterSantri.isCheckedOut) continue;
    const currentRiwayat = riwayatList.find(r => r.santriId === masterSantri.id && r.dufahNama === masterSantri.dufahNama);
    if (!currentRiwayat) {
      const historicalAkbarnas = riwayatList.filter(
        r => r.santriId === masterSantri.id && r.program?.nama_indo.toLowerCase().includes("akbarnas")
      );
      if (historicalAkbarnas.length === 1) {
        const prev = historicalAkbarnas[0];
        toCreate.push({
          santriId: masterSantri.id,
          dufahNama: masterSantri.dufahNama,
          programId: prev.programId,
          kelasId: prev.kelasId,
          is_tasmi: prev.is_tasmi,
          status_kelulusan: "BELUM_LULUS"
        });
      }
    }
  }

  if (toCreate.length > 0) {
    await prisma.riwayatSantri.createMany({ data: toCreate, skipDuplicates: true });
    const newRiwayats = await prisma.riwayatSantri.findMany({
      where: {
        OR: toCreate.map(tc => ({ santriId: tc.santriId, dufahNama: tc.dufahNama }))
      },
      include: {
        program: {
          include: programInclude,
        },
        kelas: true,
        nilaiList: true,
      },
    });
    riwayatList = [...riwayatList, ...newRiwayats];
  }

  // Map riwayat by santriId + dufahNama
  const riwayatMap = new Map<string, typeof riwayatList[0]>();
  for (const riwayat of riwayatList) {
    riwayatMap.set(`${riwayat.santriId}_${riwayat.dufahNama}`, riwayat);
  }

  return masterSantriList
    .map((masterSantri) => {
      let targetDufah = masterSantri.dufahNama;

      // Jika sistem sedang aktif di Duf'ah X, dan santri ini punya riwayat di Duf'ah X, 
      // prioritaskan riwayat Duf'ah X agar mereka tidak hilang dari kelas saat ini
      // meskipun mereka sudah daftar ulang ke Duf'ah selanjutnya (sehingga masterSantri.dufahNama = Duf'ah selanjutnya).
      if (activeDufahName && riwayatMap.has(`${masterSantri.id}_${activeDufahName}`)) {
        targetDufah = activeDufahName;
      }

      // Find riwayat for the resolved target Dufah
      const riwayat = riwayatMap.get(`${masterSantri.id}_${targetDufah}`);
      const program = riwayat?.program ?? null;
      const kelas = riwayat?.kelas ?? null;
      let nilaiList = riwayat?.nilaiList ?? [];
      const isAkbarnas = program?.nama_indo.toLowerCase().includes("akbarnas");

      // Syahadah MC Akbarnas HANYA muncul saat Dufah tersebut berstatus Bulan 1
      // (berdasarkan pendeteksi global Dufah.akbarnasBulan === 1) dan nilai mapel MC terisi.
      const mcMapelId = program?.programMapels?.find(
        (pm: any) => pm.mapel?.nama_indo === "MC",
      )?.mapelId;
      const mcTerisi = Boolean(
        riwayat &&
          mcMapelId &&
          (riwayat.nilaiList ?? []).some(
            (n: any) => n.mapelId === mcMapelId && n.nilaiAkhir != null,
          ),
      );
      const riwayatAkbarnasBulan = riwayat
        ? (dufahAkbarnasBulanMap.get(riwayat.dufahNama) ?? activeDufahAkbarnasBulan)
        : activeDufahAkbarnasBulan;
      const isBulanPertamaAkbarnas = Boolean(
        isAkbarnas && riwayat && riwayatAkbarnasBulan === 1,
      );
      const canPrintMcSyahadah = isBulanPertamaAkbarnas && mcTerisi;

      if (isAkbarnas && riwayat) {
        // Cari semua riwayat santri ini yg programnya Akbarnas
        const historical = riwayatList.filter(
          r => r.santriId === masterSantri.id &&
            r.program?.nama_indo.toLowerCase().includes("akbarnas")
        );

        // Kumpulkan nilaiList dari semua riwayat
        const allNilaiRecords: any[] = [];
        for (const hist of historical) {
          allNilaiRecords.push(...hist.nilaiList);
        }

        // Use grade-calculator for Akbarnas gabungan
        const gabunganMap = calcAkbarnasGabungan(allNilaiRecords);

        const mergedNilaiList: any[] = [];
        for (const [mapelId, avg] of gabunganMap.entries()) {
          mergedNilaiList.push({
            mapelId,
            nilaiAkhir: avg,
          });
        }

        nilaiList = mergedNilaiList as any[];
      } else if (!isAkbarnas && riwayat) {
        const effectiveUsbuainMode = riwayat.jumlah_kolom_usbu ?? kelas?.jumlah_kolom_usbu ?? 0;
        for (const n of nilaiList) {
          if (n.nilaiAkhir === null && (n.nilaiUsbu1 !== null || n.nilaiUsbu2 !== null || n.nilaiNihai !== null)) {
            const m = program?.programMapels.find((pm: any) => pm.mapelId === n.mapelId)?.mapel;
            if (m?.jumlah_tes === 3 && effectiveUsbuainMode === 2) {
              n.nilaiAkhir = calcMapelNilaiAkhirUsbuain2({ u1: n.nilaiUsbu1, u2: n.nilaiUsbu2 });
            } else if (m?.jumlah_tes === 3 && effectiveUsbuainMode === 1) {
              n.nilaiAkhir = n.nilaiNihai;
            } else {
              n.nilaiAkhir = calcMapelNilaiAkhir(
                { u1: n.nilaiUsbu1, u2: n.nilaiUsbu2, n: n.nilaiNihai },
                false
              );
            }
          }
        }
      }

      const effectiveUsbuainMode = riwayat ? (riwayat.jumlah_kolom_usbu ?? kelas?.jumlah_kolom_usbu ?? 0) : 0;
      const requiredMapels = getRequiredProgramMapels(program?.programMapels);

      const hasCompleteNilai = Boolean(requiredMapels.length > 0 && requiredMapels.every((pm: any) => {
        const n = nilaiList.find((nl: any) => nl.mapelId === pm.mapelId);
        if (!n) return false;
        if (isAkbarnas) return n.nilaiAkhir !== null;
        const m = pm.mapel;
        if (m?.jumlah_tes === 1) return n.nilaiAkhir !== null;
        // Usbuain / custom column modes: check only the relevant columns
        if (effectiveUsbuainMode === 1 && m?.jumlah_tes === 3) return n.nilaiNihai !== null;
        if (effectiveUsbuainMode === 2 && m?.jumlah_tes === 3) return n.nilaiUsbu1 !== null && n.nilaiUsbu2 !== null;
        // Normal 3 kolom
        return n.nilaiUsbu1 !== null && n.nilaiUsbu2 !== null && n.nilaiNihai !== null;
      }));

      const isTurats = (program as any)?.kategori === "TURATS";
      const isHufadz = (program as any)?.kategori === "HUFADZ";

      const accumulativeNilai = nilaiList.filter((n: any) => {
        const pm = program?.programMapels.find((p: any) => p.mapelId === n.mapelId);
        if (!pm) return false;
        return pm.mapel.masuk_akumulasi !== false;
      });
      const status = calculateStatus(
        {
          // Markaz Hufadz tidak memakai gerbang is_tasmi Reguler/Turats karena
          // Tasmi' sudah dinilai sebagai mapel tersendiri + Munaqosah Hufadz.
          is_tasmi: isHufadz ? true : (riwayat?.is_tasmi ?? false),
        },
        accumulativeNilai.map((n: any) => ({ skor: (n.nilaiAkhir || 0) + (n.nilaiTambahan || 0) })),
        program,
      );

      const average = calcAkumulatif(
        accumulativeNilai.map((n: any) => {
          const pm = program?.programMapels.find((p: any) => p.mapelId === n.mapelId);
          return { score: (n.nilaiAkhir || 0) + (n.nilaiTambahan || 0), bobot: pm?.mapel.bobot ?? 1 };
        })
      );

      // Nilai akumulatif (patokan peringkat): sama seperti rekap Akumulatif —
      // per mapel nilai akhir + tambahan yang dibatasi 100, hanya mapel yang
      // masuk akumulasi, berbobot. BEDA dari `average` di atas yang menambah
      // tambahan mentah-mentah tanpa batas. Mapel yang nilainya belum terisi
      // tidak ikut (seperti rekap).
      const nilaiAkumulatif = calcAkumulatif(
        accumulativeNilai
          .filter((n: any) => n.nilaiAkhir != null)
          .map((n: any) => {
            const pm = program?.programMapels.find((p: any) => p.mapelId === n.mapelId);
            let tambahan = n.nilaiTambahan ?? 0;
            if (isAkbarnas) {
              // nilaiList gabungan tidak membawa nilaiTambahan — ambil dari
              // entri riwayat Akbarnas terakhir per mapel (seperti rekap).
              tambahan = 0;
              for (const r of riwayatList) {
                if (r.santriId !== masterSantri.id) continue;
                if (!r.program?.nama_indo.toLowerCase().includes("akbarnas")) continue;
                for (const rec of (r.nilaiList ?? [])) {
                  if (rec.mapelId === n.mapelId && rec.nilaiTambahan && rec.nilaiTambahan > 0) {
                    tambahan = rec.nilaiTambahan;
                  }
                }
              }
            }
            return { score: applyNilaiTambahan(n.nilaiAkhir, tambahan), bobot: pm?.mapel.bobot ?? 1 };
          })
      );

      // Nilai & status SYAHADAH PROGRAM (dari kolom input nilai kelas — berlaku
      // untuk Arabiyah, Turats, maupun Markaz Hufadz).
      const finalStatus: "LULUS" | "MUSYAROKAH" | "TIDAK_LULUS" =
        program && hasCompleteNilai ? status : "TIDAK_LULUS";
      const finalAverage = average;
      const finalNilaiAkumulatif = nilaiAkumulatif;
      const finalAveragePredikat: { arab: string; indo: string } = isTurats
        ? getPredikatTurats(Math.round(average))
        : getPredikat(Math.round(average));
      const finalCanPrintSyahadah =
        Boolean(program) && hasCompleteNilai && status !== "TIDAK_LULUS";
      let finalCanViewIjazah = Boolean(program) && hasCompleteNilai;

      // Nilai & status SYAHADAH TAHFIDZ HUFADZ (dari Munaqosah Hufadz) —
      // terpisah dari Syahadah Program. Nilai gabungan 50:50 dipakai untuk
      // penentuan Martabah Ula & urutan ranking/cetak.
      let munaqosahNilai: number | null = null;
      let munaqosahStatus: "LULUS" | "MUSYAROKAH" | "TIDAK_LULUS" = "TIDAK_LULUS";
      let munaqosahPredikat: { arab: string; indo: string } | null = null;
      let canPrintTahfidz = false;
      let juzTeks: string | null = null;
      let capaianJuzHufadz: number | null = null;
      let nilaiGabunganHufadz: number | null = null;
      let canMartabahUlaHufadz = false;

      if (isHufadz) {
        const munaqosah =
          munaqosahByKey.get(`${masterSantri.id}_${targetDufah}`) ??
          (activeDufahName
            ? munaqosahByKey.get(`${masterSantri.id}_${activeDufahName}`)
            : undefined) ??
          munaqosahLatestBySantri.get(masterSantri.id);
        if (munaqosah) {
          const nilaiHufadz = hitungNilaiAkhirHufadz(munaqosah);
          munaqosahNilai = nilaiHufadz;
          munaqosahStatus = isMusyarokahHufadz(nilaiHufadz) ? "MUSYAROKAH" : "LULUS";
          munaqosahPredikat = {
            arab: predikatArabHufadz(nilaiHufadz) ?? "",
            indo: predikatIndoHufadz(nilaiHufadz) ?? "",
          };
          canPrintTahfidz = true;
          finalCanViewIjazah = true;
          juzTeks = munaqosah.juzTeks;
          capaianJuzHufadz = hitungCapaianJuzDufah(
            munaqosah,
            munaqosahListBySantri.get(masterSantri.id) ?? [],
          );
        }
        const progScore = hasCompleteNilai ? finalNilaiAkumulatif : 0;
        const tahfidzScore = munaqosahNilai ?? 0;
        nilaiGabunganHufadz = Math.round(((progScore + tahfidzScore) / 2) * 100) / 100;
        canMartabahUlaHufadz = Boolean(
          finalCanPrintSyahadah &&
            finalStatus === "LULUS" &&
            canPrintTahfidz &&
            munaqosahStatus === "LULUS" &&
            munaqosahNilai !== null,
        );
      }

      const rankingScore = isHufadz
        ? (nilaiGabunganHufadz ?? 0)
        : finalNilaiAkumulatif;

      // Hanya program REGULER non-Akbarnas yang digabung ke kategori USBUAIN;
      // Markaz Hufadz & Turats yang memakai mode 1/2 usbu' tetap di kategorinya sendiri.
      const isUsbuain = !isAkbarnas && !isTurats && !isHufadz && effectiveUsbuainMode > 0;

      return {
        id: masterSantri.id,
        nama: masterSantri.nama,
        gender: masterSantri.gender,
        lokasi: `${masterSantri.sakan} / ${masterSantri.kamar} / ${masterSantri.nomorLemari}`,
        programNama: isUsbuain ? "Usbu'ain (Gabungan)" : (program?.nama_indo ?? "Belum diatur"),
        programId: isUsbuain ? "USBUAIN_GROUP" : (program?.id ?? null),
        kelasNama: kelas?.nama ?? "-",
        kelasId: kelas?.id ?? null,
        statusKelulusan: finalStatus,
        isTasmi: riwayat?.is_tasmi ?? false,
        isAktif: masterSantri.isAktif,
        isCheckedOut: masterSantri.isCheckedOut,
        canPrintSyahadah: finalCanPrintSyahadah,
        // Bulan pertama Akbarnas: tombol cetak di Data Syahadah
        // mengarah ke syahadah MC (bukan syahadah kelulusan) — regulasi
        // baru Nov 2026. Di bulan pertama, MC-lah syahadahnya.
        canPrintMcSyahadah,
        mcRiwayatId: canPrintMcSyahadah ? (riwayat?.id ?? null) : null,
        canViewIjazah: finalCanViewIjazah,
        dufahNama: masterSantri.dufahNama,
        riwayatId: riwayat?.id ?? null,
        average: finalAverage,
        averagePredikat: finalAveragePredikat,
        nilaiAkumulatif: finalNilaiAkumulatif,
        munaqosahNilai,
        munaqosahStatus,
        munaqosahPredikat,
        canPrintTahfidz,
        capaianJuzHufadz,
        nilaiGabunganHufadz,
        canMartabahUlaHufadz,
        rankingScore,
        isBulanPertamaAkbarnas,
        programKategori: isUsbuain ? "USBUAIN" : ((program as any)?.kategori ?? "REGULER"),
        bulanKe: masterSantri.bulanKe,
        juzTeks,
      };
    })
    .sort((left: any, right: any) => left.nama.localeCompare(right.nama, "id"));
});

export async function getSantriFormData(id: string) {
  let riwayatMatch = await prisma.riwayatSantri.findUnique({
    where: { id },
  });

  const santriId = riwayatMatch ? riwayatMatch.santriId : id;

  const [masterSantriRes, programList, santriInternal] = await Promise.all([
    getMasterSantriById(santriId),
    getProgramCatalog(),
    prisma.santriInternal.findUnique({
      where: { id: santriId },
      include: {
        riwayatRecords: {
          include: {
            program: {
              include: programInclude,
            },
            kelas: true,
            nilaiList: {
              include: {
                mapel: true,
              },
            },
          },
        },
      },
    }),
  ]);

  const masterSantri = masterSantriRes ?? (santriInternal ? {
    id: santriInternal.id,
    nama: santriInternal.nama ?? "Tanpa Nama",
    gender: "-",
    sakan: "-",
    kamar: "-",
    nomorLemari: "-",
    dufahNama: riwayatMatch?.dufahNama ?? "-",
    tanggalMulaiDufah: null,
    tanggalSampaiDufah: null,
    isAktif: false,
    kategori: "-",
    tempatLahir: santriInternal.tempat_lahir ?? "",
    tanggalLahir: santriInternal.tanggal_lahir ?? null,
    alamat: santriInternal.alamat ?? "",
  } : null);

  if (!masterSantri) {
    return null;
  }

  // Cari riwayat aktif: jika id adalah riwayatId, gunakan riwayat tersebut.
  // Jika tidak, gunakan dufah masterSantri.
  const activeRiwayat = santriInternal?.riwayatRecords.find(
    (r: any) => riwayatMatch ? r.id === riwayatMatch.id : r.dufahNama === masterSantri.dufahNama
  ) ?? null;

  let activeFlags = { u1: false, u2: false, u3: false };
  const dufah = await prisma.dufah.findUnique({
    where: { nama: masterSantri.dufahNama }
  });
  if (dufah) {
    activeFlags = { u1: dufah.usbu1Active, u2: dufah.usbu2Active, u3: dufah.usbu3Active };
  }

  return {
    masterSantri,
    activeFlags,
    programList,
    internalSantri: santriInternal
      ? {
        id: santriInternal.id,
        tempat_lahir: masterSantri.tempatLahir,
        tanggal_lahir: (masterSantri.tanggalLahir && !isNaN(new Date(masterSantri.tanggalLahir).getTime()))
          ? new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "long", year: "numeric" }).format(new Date(masterSantri.tanggalLahir))
          : (masterSantri.tanggalLahir || ""),
        alamat: masterSantri.alamat,
      }
      : null,
    activeRiwayat: activeRiwayat
      ? {
        id: activeRiwayat.id,
        dufahNama: activeRiwayat.dufahNama,
        programId: activeRiwayat.programId,
        kelasId: activeRiwayat.kelasId,
        is_tasmi: activeRiwayat.is_tasmi,
        status_kelulusan: activeRiwayat.status_kelulusan,
        jumlah_kolom_usbu: activeRiwayat.jumlah_kolom_usbu,
        kelas: activeRiwayat.kelas,
        nilaiList: activeRiwayat.nilaiList.map((nilai: any) => ({
          id: nilai.id,
          mapelId: nilai.mapelId,
          mapelNama: nilai.mapel.nama_indo,
          nilaiUsbu1: nilai.nilaiUsbu1,
          nilaiUsbu2: nilai.nilaiUsbu2,
          nilaiNihai: nilai.nilaiNihai,
          nilaiAkhir: nilai.nilaiAkhir,
          skor: nilai.nilaiAkhir ?? 0,
        })),
      } : null,
    allRiwayat: santriInternal?.riwayatRecords ?? [],
  };
}

// Note: id here can be interpreted as santriId. To print older dufah, it needs riwayatId.
// For now, we support the current route which passes santriId to get their current Active certificate,
// or we rewrite it to accept RiwayatId. Let's adjust to find default active riwayat if Santri ID matches,
// otherwise find by RiwayatId directly (to allow printing historical ones).
export async function getCertificateData(id: string) {
  // Check if id is actually a riwayatId
  let riwayat = await prisma.riwayatSantri.findUnique({
    where: { id },
    include: {
      kelas: true,
      santri: true,
      program: {
        include: programInclude,
      },
      nilaiList: {
        include: {
          mapel: true,
        },
      },
    },
  });

  let santriIdToFetch = id;

  // If not found by riwayatId, it must be santriId. Get active riwayat by matching Dufah.
  if (!riwayat) {
    const masterSantriFallback = await getMasterSantriById(id);
    if (!masterSantriFallback) return null;

    riwayat = await prisma.riwayatSantri.findUnique({
      where: { santriId_dufahNama: { santriId: id, dufahNama: masterSantriFallback.dufahNama } },
      include: {
        kelas: true,
        santri: true,
        program: {
          include: programInclude,
        },
        nilaiList: {
          include: {
            mapel: true,
          },
        },
      },
    });
    // No riwayat found for active dufah either
    if (!riwayat) return null;
  } else {
    santriIdToFetch = riwayat.santriId;
  }

  const [masterSantriRes, template] = await Promise.all([
    getMasterSantriById(santriIdToFetch),
    getTemplateData(),
  ]);

  const masterSantri = masterSantriRes ?? {
    id: riwayat.santri.id,
    nama: riwayat.santri.nama ?? "Tanpa Nama",
    gender: "-",
    sakan: "-",
    kamar: "-",
    nomorLemari: "-",
    dufahNama: riwayat.dufahNama,
    tanggalMulaiDufah: null,
    tanggalSampaiDufah: null,
    isAktif: false,
    kategori: "-",
    tempatLahir: riwayat.santri.tempat_lahir ?? "",
    tanggalLahir: riwayat.santri.tanggal_lahir ?? null,
    alamat: riwayat.santri.alamat ?? "",
  };

  const dufahRecord = await prisma.dufah.findUnique({ where: { nama: masterSantri.dufahNama } });
  const dufahNamaArab = dufahRecord?.namaArab || null;

  if (!masterSantri || !riwayat.program) {
    return null;
  }

  let allNilaiList = [...riwayat.nilaiList];
  let allProgramMapels = [...riwayat.program.programMapels];

  // Untuk Akbarnas: tambahan mengikuti halaman transkrip (record bulan tertinggi).
  let akbarnasBaseRiwayatId: string | null = null;

  if (riwayat.program.nama_indo.toLowerCase().includes("akbarnas")) {
    const historicalRiwayat = await prisma.riwayatSantri.findMany({
      where: {
        santriId: santriIdToFetch,
        program: {
          nama_indo: { contains: "akbarnas", mode: "insensitive" }
        },
        id: { not: riwayat.id }
      },
      include: {
        nilaiList: { include: { mapel: true } }
      },
      orderBy: { dufahNama: 'asc' }
    });

    for (const hist of historicalRiwayat) {
      allNilaiList = [...allNilaiList, ...hist.nilaiList];
    }

    // Bulan Akbarnas tertinggi = riwayat yang diminta bila nomor dufahnya paling
    // besar, kalau tidak = historical terakhir (sudah terurut asc).
    const numOf = (name: string) => {
      const m = (name || "").match(/\d+/);
      return m ? parseInt(m[0], 10) : 0;
    };
    const lastHist = historicalRiwayat[historicalRiwayat.length - 1];
    akbarnasBaseRiwayatId = (lastHist && numOf(lastHist.dufahNama) > numOf(riwayat.dufahNama))
      ? lastHist.id
      : riwayat.id;
  }

  // Filter tampil_di_syahadah
  allProgramMapels = allProgramMapels.filter((pm: any) => pm.mapel.tampil_di_syahadah !== false);

  const isAkbarnas = riwayat.program.nama_indo.toLowerCase().includes("akbarnas");

  const nilaiGroups = new Map<string, any[]>();
  for (const nilai of allNilaiList) {
    if (!nilaiGroups.has(nilai.mapelId)) {
      nilaiGroups.set(nilai.mapelId, []);
    }
    nilaiGroups.get(nilai.mapelId)!.push(nilai);
  }

  const nilaiMap = new Map();
  for (const [mapelId, list] of nilaiGroups.entries()) {
    if (isAkbarnas) {
      // Use grade-calculator for Akbarnas gabungan
      const grandNilaiAkhir = calcAkbarnasMapelAverage(list);

      // Base tambahan: record dari bulan Akbarnas tertinggi (sama seperti halaman
      // transkrip: bulan 2 dulu, fallback bulan 1) — bukan sekadar record terakhir
      // di list gabungan (yang justru bulan tertua).
      const baseNilai = list.find((n: any) => n.riwayatId === akbarnasBaseRiwayatId) ?? list[list.length - 1];
      nilaiMap.set(mapelId, {
        ...baseNilai,
        nilaiUsbu1: baseNilai.nilaiUsbu1,
        nilaiUsbu2: baseNilai.nilaiUsbu2,
        nilaiNihai: baseNilai.nilaiNihai,
        nilaiAkhir: grandNilaiAkhir
      });
    } else {
      // Logika normal non-Akbarnas
      let selected = list[list.length - 1];
      for (const n of list) {
        if (n.nilaiAkhir !== null) {
          selected = n;
        }
      }

      if (selected && selected.nilaiAkhir === null && (selected.nilaiUsbu1 !== null || selected.nilaiUsbu2 !== null || selected.nilaiNihai !== null)) {
        const kelas = riwayat.kelas;
        const effectiveUsbuainMode = riwayat.jumlah_kolom_usbu ?? kelas?.jumlah_kolom_usbu ?? 0;
        const programMapel = riwayat.program.programMapels.find((pm: any) => pm.mapelId === selected.mapelId);
        const m = programMapel?.mapel;

        let nilaiAkhirCalculated = null;
        if (m?.jumlah_tes === 3 && effectiveUsbuainMode === 2) {
          nilaiAkhirCalculated = calcMapelNilaiAkhirUsbuain2({ u1: selected.nilaiUsbu1, u2: selected.nilaiUsbu2 });
        } else if (m?.jumlah_tes === 3 && effectiveUsbuainMode === 1) {
          nilaiAkhirCalculated = selected.nilaiNihai;
        } else {
          nilaiAkhirCalculated = calcMapelNilaiAkhir(
            { u1: selected.nilaiUsbu1, u2: selected.nilaiUsbu2, n: selected.nilaiNihai },
            false
          );
        }

        selected = {
          ...selected,
          nilaiAkhir: nilaiAkhirCalculated
        };
      }

      nilaiMap.set(mapelId, selected);
    }
  }

  const nilaiRows = allProgramMapels.map((programMapel: any) => {
    const nilai = nilaiMap.get(programMapel.mapel.id);
    const baseScore = nilai?.nilaiAkhir ?? null;
    const tambahan = nilai?.nilaiTambahan ?? 0;
    const skor = baseScore !== null ? applyNilaiTambahan(baseScore, tambahan) : null;

    return {
      mapelId: programMapel.mapel.id,
      nama_indo: programMapel.mapel.nama_indo,
      nama_arab: programMapel.mapel.nama_arab,
      nilaiUsbu1: nilai?.nilaiUsbu1 ?? null,
      nilaiUsbu2: nilai?.nilaiUsbu2 ?? null,
      nilaiNihai: nilai?.nilaiNihai ?? null,
      nilaiAkhir: nilai?.nilaiAkhir ?? null,
      nilaiTambahan: tambahan,
      skor,
      predikat: skor === null ? null : getPredikat(skor),
      masuk_akumulasi: programMapel.mapel.masuk_akumulasi ?? true,
      bobot: programMapel.mapel.bobot ?? 1,
    };
  });

  const isTuratsCert = (riwayat.program as any)?.kategori === "TURATS";
  const isHufadzCert = (riwayat.program as any)?.kategori === "HUFADZ";
  const accumulativeRows = nilaiRows.filter((nilai: any) => typeof nilai.skor === "number" && nilai.masuk_akumulasi);
  const average = calcAkumulatif(
    accumulativeRows.map((nilai: any) => ({ score: Number(nilai.skor), bobot: nilai.bobot }))
  );
  const status = calculateStatus(
    { is_tasmi: isHufadzCert ? true : riwayat.is_tasmi },
    accumulativeRows.map((nilai: any) => ({ skor: Number(nilai.skor) })),
    riwayat.program,
  );

  let predikat: { indo: string; arab: string } = isTuratsCert ? getPredikatTurats(Math.round(average)) : getPredikat(Math.round(average));

  // Check Martabah Ula
  if (status !== "TIDAK_LULUS" && riwayat.programId && average > 0) {
    const effectiveUsbuainMode = riwayat.jumlah_kolom_usbu ?? riwayat.kelas?.jumlah_kolom_usbu ?? 0;
    const isUsbuain = !isAkbarnas && !isTuratsCert && !isHufadzCert && effectiveUsbuainMode > 0;
    
    const isMartabahUla = await checkMartabahUla(riwayat.programId, riwayat.dufahNama, riwayat.id, isUsbuain);
    if (isMartabahUla) {
      predikat = { indo: isTuratsCert ? "Peringkat Satu dengan Predikat Istimewa" : "Martabah Ula", arab: "الامتياز مع مرتبة الشرف الأولى" };
    }
  }

  return {
    masterSantri,
    template,
    riwayatSantri: riwayat,
    santriInternal: {
      ...riwayat.santri,
      tempat_lahir: masterSantri.tempatLahir?.trim() ?? "",
      tanggal_lahir: (masterSantri.tanggalLahir && !isNaN(new Date(masterSantri.tanggalLahir).getTime()))
        ? new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "long", year: "numeric" }).format(new Date(masterSantri.tanggalLahir))
        : (masterSantri.tanggalLahir || ""),
      alamat: masterSantri.alamat,
    },
    program: serializeProgram(riwayat.program),
    nilaiRows,
    average,
    averagePredikat: predikat,
    status,
    lokasi: `${masterSantri.sakan} / ${masterSantri.kamar} / ${masterSantri.nomorLemari}`,
    dufahNamaArab,
  };
}

export async function syncStatusKelulusanByProgramIds(programIds: string[]) {
  if (programIds.length === 0) {
    return;
  }

  const riwayatList = await prisma.riwayatSantri.findMany({
    where: {
      programId: {
        in: programIds,
      },
    },
    include: {
      program: true,
      nilaiList: true,
    },
  });

  if (riwayatList.length === 0) {
    return;
  }

  await prisma.$transaction(
    riwayatList.map((riwayat: any) =>
      prisma.riwayatSantri.update({
        where: { id: riwayat.id },
        data: {
          status_kelulusan: calculateStatus(
            { is_tasmi: (riwayat.program as any)?.kategori === "HUFADZ" ? true : riwayat.is_tasmi },
            riwayat.nilaiList,
            riwayat.program,
          ),
        },
      }),
    ),
  );
}

/**
 * Versi ringkas untuk tabel utama: hanya info santri + program/kelas + jumlah riwayat.
 * Detail berat (nilai, absensi) dimuat on-demand via getRiwayatSantriDetail.
 */
export async function getRiwayatSantriList(
  targetDufah?: string,
  opts?: { status?: string; programId?: string; search?: string }
) {
  if (!targetDufah) {
    return [];
  }

  const riwayatWhere: any = { dufahNama: targetDufah };
  if (opts?.programId) {
    riwayatWhere.programId = opts.programId;
  }

  const riwayatList = await prisma.riwayatSantri.findMany({
    where: riwayatWhere,
    include: {
      santri: { select: { nama: true } },
      program: { select: { nama_indo: true } },
      kelas: { select: { nama: true } },
    },
  });

  if (riwayatList.length === 0) {
    return [];
  }

  const masterSantriList = await getMasterSantriList();
  const masterMap = new Map(masterSantriList.map((ms) => [ms.id, ms]));

  const q = opts?.search?.trim().toLowerCase() || "";
  const result: any[] = [];

  for (const r of riwayatList) {
    const ms: any = masterMap.get(r.santriId);

    if (opts?.status === "aktif" && !ms?.isAktif) continue;
    if (opts?.status === "nonaktif" && ms?.isAktif) continue;

    const nama = ms?.nama || (r.santri as any)?.nama || "";
    if (q && !nama.toLowerCase().includes(q)) continue;

    result.push({
      santriId: r.santriId,
      nama: nama || "Tanpa Nama",
      gender: ms?.gender ?? "-",
      isAktif: ms?.isAktif ?? false,
      lokasi: ms ? `${ms.sakan} / ${ms.kamar} / ${ms.nomorLemari}` : "-",
      programNama: (r.program as any)?.nama_indo ?? "-",
      kelasNama: (r.kelas as any)?.nama ?? "-",
      riwayatId: r.id,
    });
  }

  result.sort((a, b) => a.nama.localeCompare(b.nama, "id"));
  return result;
}

export async function getRiwayatSantriRows(
  targetDufah?: string,
  opts?: { status?: string; programId?: string; search?: string; santriId?: string }
) {
  if (!targetDufah) {
    return [];
  }

  // Ambil semua riwayat pada dufah target — santri aktif maupun nonaktif.
  // (Sebelumnya hanya mencari santri yang SAAT INI berdufah target, lalu membuang
  // riwayat dufah berjalan milik santri aktif, sehingga nama tidak muncul.)
  const riwayatWhere: any = { dufahNama: targetDufah };
  if (opts?.programId) {
    riwayatWhere.programId = opts.programId;
  }
  if (opts?.santriId) {
    riwayatWhere.santriId = opts.santriId;
  }

  const riwayatList = await prisma.riwayatSantri.findMany({
    where: riwayatWhere,
    include: {
      santri: true,
      program: {
        include: programInclude,
      },
      kelas: true,
      nilaiList: {
        include: {
          mapel: true,
        },
      },
      absenSakanList: true,
      absenKelasList: true,
      absenKegiatanList: {
        include: {
          kategori: true,
        },
      },
    },
    orderBy: {
      dufahNama: "desc",
    },
  });

  if (riwayatList.length === 0) {
    return [];
  }

  const santriIds = [...new Set(riwayatList.map((r) => r.santriId))];
  const masterSantriList = await getMasterSantriList();

  const masterMap = new Map<string, (typeof masterSantriList)[0]>();
  for (const ms of masterSantriList) {
    masterMap.set(ms.id, ms);
  }

  const groupsMap = new Map<string, any>();

  for (const riwayat of riwayatList) {
    const ms = masterMap.get(riwayat.santriId);

    // Filter status keaktifan
    if (opts?.status === "aktif" && !ms?.isAktif) continue;
    if (opts?.status === "nonaktif" && ms?.isAktif) continue;

    // Filter pencarian nama (server-side)
    if (opts?.search && opts.search.trim() !== "") {
      const q = opts.search.trim().toLowerCase();
      const nama = (ms?.nama || (riwayat.santri as any)?.nama || "").toLowerCase();
      if (!nama.includes(q)) continue;
    }

    if (!groupsMap.has(riwayat.santriId)) {
      groupsMap.set(riwayat.santriId, {
        santriId: riwayat.santriId,
        nama: ms ? ms.nama : (riwayat.santri?.nama ?? "Tanpa Nama"),
        gender: ms?.gender ?? "-",
        isAktif: ms?.isAktif ?? false,
        lokasi: ms ? `${ms.sakan} / ${ms.kamar} / ${ms.nomorLemari}` : "-",
        records: [],
      });
    }

    const group = groupsMap.get(riwayat.santriId);
    const program = riwayat.program;
    const kelas = riwayat.kelas;
    const isAkbarnas = program?.nama_indo.toLowerCase().includes("akbarnas");
    // Tiap riwayat tampil dengan nilai aslinya masing-masing (tidak digabung lintas dufah).
    // Transkrip gabungan Akbarnas tersedia terpisah via detail API (bulan ke-2).
    let nilaiList: any[] = riwayat.nilaiList ?? [];

    if (!isAkbarnas) {
      const effectiveUsbuainMode = riwayat.jumlah_kolom_usbu ?? kelas?.jumlah_kolom_usbu ?? 0;
      for (const n of nilaiList) {
        if (n.nilaiAkhir === null && (n.nilaiUsbu1 !== null || n.nilaiUsbu2 !== null || n.nilaiNihai !== null)) {
          const m = program?.programMapels.find((pm: any) => pm.mapelId === n.mapelId)?.mapel;
          if (m?.jumlah_tes === 3 && effectiveUsbuainMode === 2) {
            n.nilaiAkhir = calcMapelNilaiAkhirUsbuain2({ u1: n.nilaiUsbu1, u2: n.nilaiUsbu2 });
          } else if (m?.jumlah_tes === 3 && effectiveUsbuainMode === 1) {
            n.nilaiAkhir = n.nilaiNihai;
          } else {
            n.nilaiAkhir = calcMapelNilaiAkhir(
              { u1: n.nilaiUsbu1, u2: n.nilaiUsbu2, n: n.nilaiNihai },
              false
            );
          }
        }
      }
    }

    const effectiveUsbuainMode2 = riwayat.jumlah_kolom_usbu ?? kelas?.jumlah_kolom_usbu ?? 0;
    const requiredMapels2 = getRequiredProgramMapels(program?.programMapels);
    const isHufadzHist = (program as any)?.kategori === "HUFADZ";
    const isTuratsHist = (program as any)?.kategori === "TURATS";
    let hasCompleteNilai = Boolean(requiredMapels2.length > 0 && requiredMapels2.every((pm: any) => {
      const n = nilaiList.find((nl: any) => nl.mapelId === pm.mapelId);
      if (!n) return false;
      const m = pm.mapel;
      if (m?.jumlah_tes === 1) return n.nilaiAkhir !== null;
      // Usbuain / custom column modes
      if (effectiveUsbuainMode2 === 1 && m?.jumlah_tes === 3) return n.nilaiNihai !== null;
      if (effectiveUsbuainMode2 === 2 && m?.jumlah_tes === 3) return n.nilaiUsbu1 !== null && n.nilaiUsbu2 !== null;
      // Normal
      return n.nilaiUsbu1 !== null && n.nilaiUsbu2 !== null && n.nilaiNihai !== null;
    }));
    const accumulativeNilai = nilaiList.filter((n: any) => {
      const pm = program?.programMapels.find((p: any) => p.mapelId === n.mapelId);
      if (!pm) return false;
      return pm.mapel.masuk_akumulasi !== false;
    });
    let status = calculateStatus(
      { is_tasmi: isHufadzHist ? true : riwayat.is_tasmi },
      accumulativeNilai.map((n: any) => ({ skor: n.nilaiAkhir || 0 })),
      program,
    );

    // Akbarnas: gerbang cetak + status bulan ke-2 dihitung dari nilai GABUNGAN
    // (bulan ini + bulan Akbarnas sebelumnya), bukan dari nilai bulan tunggal.
    // Tambahan mengikuti halaman transkrip: record bulan ini dulu, fallback bulan
    // sebelumnya — supaya angka gabungan sama dengan transkrip admin.
    if (isAkbarnas) {
      const getDufahNum = (name: string) => {
        const m = (name || "").match(/\d+/);
        return m ? parseInt(m[0], 10) : 0;
      };
      const currNum = getDufahNum(riwayat.dufahNama);
      // Bulan sebelumnya HARUS diambil dari DB: riwayatList fungsi ini hanya berisi
      // dufah target (filter halaman), jadi bulan sebelumnya tidak pernah ada di
      // list — inilah sebabnya perbaikan pertama tidak mengubah tampilan halaman ini.
      const prevCandidates: any[] = await prisma.riwayatSantri.findMany({
        where: {
          santriId: riwayat.santriId,
          program: { nama_indo: { contains: "akbarnas", mode: "insensitive" } },
        },
        include: { nilaiList: true },
      });
      const prev = prevCandidates
        .filter((r: any) => getDufahNum(r.dufahNama) < currNum)
        .sort((a: any, b: any) => getDufahNum(b.dufahNama) - getDufahNum(a.dufahNama))[0];
      if (prev) {
        const gabungan = calcAkbarnasGabungan([...(prev.nilaiList || []), ...(riwayat.nilaiList || [])]);
        const gabRows = requiredMapels2.map((pm: any) => {
          const avg = gabungan.get(pm.mapelId) ?? null;
          const currRec = (riwayat.nilaiList || []).find((n: any) => n.mapelId === pm.mapelId);
          const prevRec = (prev.nilaiList || []).find((n: any) => n.mapelId === pm.mapelId);
          const tambahan = (currRec?.nilaiTambahan > 0 ? currRec.nilaiTambahan : (prevRec?.nilaiTambahan > 0 ? prevRec.nilaiTambahan : 0));
          return {
            skor: avg !== null ? applyNilaiTambahan(avg, tambahan) : null,
            masukAkumulasi: pm.mapel?.masuk_akumulasi !== false,
          };
        });
        const gabComplete = requiredMapels2.length > 0 && gabRows.every((r: any) => r.skor !== null);
        const gabStatus = calculateStatus(
          { is_tasmi: riwayat.is_tasmi },
          gabRows.filter((r: any) => r.masukAkumulasi).map((r: any) => ({ skor: r.skor })),
          program,
        );
        hasCompleteNilai = gabComplete;
        status = gabStatus;
      }
    }

    const absenSakanSummary = {
      hadir: riwayat.absenSakanList.filter((a: any) => a.status === "HADIR").length,
      izin: riwayat.absenSakanList.filter((a: any) => a.status === "IZIN").length,
      sakit: riwayat.absenSakanList.filter((a: any) => a.status === "SAKIT").length,
      alpha: riwayat.absenSakanList.filter((a: any) => a.status === "ALPHA").length,
      total: riwayat.absenSakanList.length,
    };

    // Group kelas absen by hissoh
    const hissohList = ["ULA", "TSANI", "TSALIS", "RABI", "KHAMIS"];
    const absenKelasByHissoh = hissohList.map((h) => {
      const list = riwayat.absenKelasList.filter((a: any) => a.hissoh === h);
      return {
        hissoh: h,
        hadir: list.filter((a: any) => a.status === "HADIR").length,
        alpha: list.filter((a: any) => a.status === "ALPHA").length,
        total: list.length,
      };
    }).filter((h) => h.total > 0);

    // Group kegiatan absen by kategori
    const kegiatanMap = new Map<string, { nama: string; hadir: number; alpha: number; total: number }>();
    for (const a of riwayat.absenKegiatanList) {
      const key = a.kategoriId;
      const kategoriNama = a.kategori?.nama ?? "Kegiatan";
      if (!kegiatanMap.has(key)) {
        kegiatanMap.set(key, { nama: kategoriNama, hadir: 0, alpha: 0, total: 0 });
      }
      const entry = kegiatanMap.get(key)!;
      entry.total += 1;
      if (a.status === "HADIR") entry.hadir += 1;
      else if (a.status === "ALPHA") entry.alpha += 1;
    }

    group.records.push({
      riwayatId: riwayat.id,
      dufahNama: riwayat.dufahNama,
      programNama: program?.nama_indo ?? "Belum diatur",
      programId: program?.id ?? null,
      programKategori: program?.kategori ?? "REGULER",
      isUsbuain: !isAkbarnas && !isTuratsHist && !isHufadzHist && (riwayat.jumlah_kolom_usbu ?? kelas?.jumlah_kolom_usbu ?? 0) > 0,
      kelasNama: kelas?.nama ?? "-",
      kelasId: kelas?.id ?? null,
      statusKelulusan: program && hasCompleteNilai ? status : "BELUM_LENGKAP",
      isTasmi: riwayat.is_tasmi ?? false,
      canPrintSyahadah: Boolean(program) && hasCompleteNilai && status !== "TIDAK_LULUS",
      canViewIjazah: Boolean(program) && hasCompleteNilai,
      nilaiList: nilaiList.map((n: any) => ({
        mapelNama: n.mapel.nama_indo,
        skor: n.nilaiAkhir ?? 0,
      })),
      rataRata: (() => {
        const items = accumulativeNilai.map((n: any) => {
          const pm = program?.programMapels.find((p: any) => p.mapelId === n.mapelId);
          return { score: (n.nilaiAkhir || 0) + (n.nilaiTambahan || 0), bobot: pm?.mapel.bobot ?? 1 };
        });
        return items.length > 0 ? calcAkumulatif(items).toFixed(2) : null;
      })(),
      absenSakan: absenSakanSummary,
      absenKelasByHissoh,
      absenKegiatan: Array.from(kegiatanMap.values()),
    });
  }

  return Array.from(groupsMap.values()).sort((a, b) => a.nama.localeCompare(b.nama, "id"));
}

// Transkrip gabungan Akbarnas: gabungan nilai bulan ini + bulan Akbarnas sebelumnya.
// Untuk transparansi — kartu riwayat tetap menampilkan nilai asli masing-masing bulan,
// transkrip gabungan tersedia terpisah (tombol "Transkrip Gabungan" di bulan ke-2).
export async function getTranskripAkbarnas(santriId: string, dufahNama: string) {
  const getDufahNum = (name: string) => {
    const m = (name || "").match(/\d+/);
    return m ? parseInt(m[0], 10) : 0;
  };
  const currNum = getDufahNum(dufahNama);
  if (!currNum) return null;

  const allAkbarnas: any[] = await prisma.riwayatSantri.findMany({
    where: {
      santriId,
      program: { nama_indo: { contains: "akbarnas", mode: "insensitive" } },
    },
    include: {
      program: { include: { programMapels: { include: { mapel: true } } } },
      nilaiList: { include: { mapel: true } },
    },
  });

  const withNum = allAkbarnas
    .map((r) => ({ ...r, _num: getDufahNum(r.dufahNama) }))
    .filter((r) => r._num > 0);
  const curr = withNum.find((r) => r._num === currNum);
  const prevList = withNum
    .filter((r) => r._num < currNum)
    .sort((a, b) => b._num - a._num);
  const prev = prevList[0];
  // Bulan pertama Akbarnas: tidak ada transkrip gabungan
  if (!curr || !prev) return null;

  const allNilai = [...(prev.nilaiList || []), ...(curr.nilaiList || [])];
  if (allNilai.length === 0) return null;

  const gabungan = calcAkbarnasGabungan(allNilai);
  const progMapels: any[] = curr.program?.programMapels || [];
  const rows = progMapels
    .map((pm: any) => {
      const skor = gabungan.get(pm.mapelId) ?? null;
      return {
        mapelNama: pm.mapel?.nama_indo ?? "-",
        skor,
        bobot: pm.mapel?.bobot ?? 1,
        masukAkumulasi: pm.mapel?.masuk_akumulasi !== false,
      };
    })
    .filter((r: any) => r.skor !== null);
  const accItems = rows
    .filter((r: any) => r.masukAkumulasi)
    .map((r: any) => ({ score: r.skor, bobot: r.bobot }));
  const rataRata = accItems.length > 0 ? calcAkumulatif(accItems).toFixed(2) : null;

  return {
    dariDufah: prev.dufahNama,
    sampaiDufah: curr.dufahNama,
    nilaiList: rows.map((r: any) => ({ mapelNama: r.mapelNama, skor: r.skor })),
    rataRata,
  };
}

