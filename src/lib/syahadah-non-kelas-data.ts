// Data Syahadah Non-Kelas Terpadu (F4 Landscape 330 x 215 mm) — SERVER ONLY.
// Menangani 6 jenis syahadah non-kelas:
// 1. Nadi Hufadz
// 2. Lajnah
// 3. OSIM
// 4. Tadrib Funun (per jenis)
// 5. CAC
// 6. Martabah Ula (Markaz Arabiyah & Markaz Turats)

import prisma from "@/lib/prisma";
import {
  getCertificateData,
  getDashboardSantriRows,
  getTemplateData,
} from "@/lib/app-data";
import { getActiveDufahName } from "@/lib/absensi";
import { getBaseUrl } from "@/lib/base-url";
import { formatJuzTeks } from "@/lib/nadi-hufadz";
import { compareMartabahUlaHufadz } from "@/lib/munaqosah-hufadz";
import {
  resolveTadribFununMinHadir,
  templateProgramKey as tadribProgramKey,
} from "@/lib/tadrib-funun";
import { getTanggalSyahadahOrganisasi } from "@/lib/syahadah-organisasi";
import { resolveMudirForLembaga } from "@/lib/syahadah-offline";
import {
  NON_KELAS_KEY_CAC,
  NON_KELAS_KEY_MARTABAH_ARABIYAH,
  NON_KELAS_KEY_MARTABAH_TURATS,
  defaultFallbackBackgroundForNonKelas,
  formatTanggalInggrisDariIndo,
  nonKelasItemOverrideKey,
  normalizeNonKelasPositions,
  resolveCacMustawaPredikat,
  type NonKelasFieldCfg,
} from "@/lib/syahadah-non-kelas";

export type NonKelasCatalogItem = {
  programKey: string;
  group: string;
  label: string;
  sublabel: string;
  bulkFilter: string;
  count: number;
};

export type NonKelasPrintItem = {
  id: string;
  programKey: string;
  group?: string;
  jenisLabel: string;
  nama: string;
  subtitle?: string;
  singlePrintHref?: string;
  texts: Record<string, string>;
  qrUrl?: string | null;
  signatureUrl?: string | null;
  stampUrl?: string | null;
  template: {
    backgroundUrl: string | null;
    fieldPositions: Record<string, NonKelasFieldCfg>;
    locked: boolean;
    offsetX: number;
    offsetY: number;
  };
  baseTemplate?: {
    fieldPositions: Record<string, NonKelasFieldCfg>;
    offsetX: number;
    offsetY: number;
  };
  hasCustomLayout?: boolean;
};

export type NonKelasDashboardRow = {
  id: string;
  programKey: string;
  group: string;
  jenisLabel: string;
  bulkFilter: string;
  nama: string;
  detail: string;
  singlePrintHref: string;
  hasCustomLayout: boolean;
};

export type NonKelasDashboardData = {
  activeDufah: string | null;
  catalog: NonKelasCatalogItem[];
  rows: NonKelasDashboardRow[];
};

export type BulkNonKelasPrintResult = {
  scopeLabel: string;
  jenisFilter: string;
  items: NonKelasPrintItem[];
  summary: Array<{
    programKey: string;
    label: string;
    count: number;
  }>;
};

function buildTemplatePayloadWithOverride(
  programKey: string,
  tpl: any,
  itemOverride?: any,
) {
  const baseFieldPositions = normalizeNonKelasPositions(
    programKey,
    (tpl?.fieldPositions as any) || null,
  );
  const baseOffsetX = Number(tpl?.offsetX) || 0;
  const baseOffsetY = Number(tpl?.offsetY) || 0;
  const hasOverride = Boolean(
    itemOverride?.fieldPositions &&
      typeof itemOverride.fieldPositions === "object" &&
      Object.keys(itemOverride.fieldPositions).length > 0,
  );
  const mergedPositions = hasOverride
    ? {
        ...baseFieldPositions,
        ...normalizeNonKelasPositions(
          programKey,
          itemOverride.fieldPositions as any,
        ),
      }
    : baseFieldPositions;

  return {
    template: {
      backgroundUrl:
        tpl?.backgroundUrl ?? defaultFallbackBackgroundForNonKelas(programKey),
      fieldPositions: mergedPositions,
      locked: Boolean(tpl?.locked),
      offsetX: hasOverride ? Number(itemOverride?.offsetX) || 0 : baseOffsetX,
      offsetY: hasOverride ? Number(itemOverride?.offsetY) || 0 : baseOffsetY,
    },
    baseTemplate: {
      fieldPositions: baseFieldPositions,
      offsetX: baseOffsetX,
      offsetY: baseOffsetY,
    },
    hasCustomLayout: hasOverride,
  };
}

function buildTemplatePayload(programKey: string, tpl: any) {
  return buildTemplatePayloadWithOverride(programKey, tpl).template;
}

/** Hitung pemenang Martabah Ula (1 santri terbaik per program di cohort aktif).
 *  - Non-Hufadz: tertinggi berdasarkan nilai program (`average`).
 *  - Markaz Hufadz: wajib LULUS Program & LULUS Munaqosah; prioritas capaian
 *    juz baru duf'ah aktif terbanyak, lalu nilai gabungan 50:50 tertinggi. */
async function getMartabahTopSantri() {
  const allRows = await getDashboardSantriRows();
  const completed = allRows.filter((s: any) => {
    if (!s.isAktif) return false;
    if (s.programKategori === "HUFADZ") {
      return Boolean(s.canMartabahUlaHufadz) && (s.nilaiGabunganHufadz ?? 0) > 0;
    }
    return s.canViewIjazah && s.statusKelulusan !== "TIDAK_LULUS";
  });
  const byProgram = new Map<string, any[]>();
  for (const s of completed) {
    const pid = s.programId ?? "unknown";
    if (!byProgram.has(pid)) byProgram.set(pid, []);
    byProgram.get(pid)!.push(s);
  }
  const tops: any[] = [];
  for (const list of byProgram.values()) {
    list.sort((a: any, b: any) => {
      if (a.programKategori === "HUFADZ" || b.programKategori === "HUFADZ") {
        return compareMartabahUlaHufadz(a, b);
      }
      return b.average - a.average;
    });
    if (list.length > 0) tops.push(list[0]);
  }
  tops.sort((a: any, b: any) =>
    (a.programNama ?? "").localeCompare(b.programNama ?? "", "id"),
  );
  return tops;
}

/** Ambil atau buat nomor seri CAC secara idempotent & sekuensial per riwayatId. */
export async function ensureCacSerial(
  riwayatId: string,
  tglCetakIndo?: string | null,
): Promise<string> {
  const existing = await prisma.syahadahCacRecord.findUnique({
    where: { riwayatId },
  });
  if (existing) return existing.serialNumber;

  let tahunCetak = new Date().getFullYear();
  if (tglCetakIndo) {
    const m = tglCetakIndo.match(/\d{4}/);
    if (m) tahunCetak = parseInt(m[0], 10);
  }

  const created = await prisma.$transaction(async (tx) => {
    const check = await tx.syahadahCacRecord.findUnique({
      where: { riwayatId },
    });
    if (check) return check;
    const last = await tx.syahadahCacRecord.findFirst({
      where: { tahunCetak },
      orderBy: { urutan: "desc" },
    });
    const nextUrutan = last ? last.urutan + 1 : 1;
    const serialNumber = `No.:C.AC/MA/${tahunCetak}/${String(nextUrutan).padStart(4, "0")}`;
    return tx.syahadahCacRecord.create({
      data: { riwayatId, serialNumber, tahunCetak, urutan: nextUrutan },
    });
  });
  return created.serialNumber;
}

/** Katalog semua jenis Syahadah Non-Kelas beserta jumlah penerima siap cetak duf'ah aktif. */
export async function getNonKelasCatalog(): Promise<NonKelasCatalogItem[]> {
  const [
    activeDufah,
    tadribJenisList,
    nadiCount,
    lajnahCount,
    osimCount,
    tadribPesertaList,
    martabahTops,
  ] = await Promise.all([
    getActiveDufahName(),
    prisma.tadribFununJenis.findMany({
      where: { isActive: true },
      orderBy: { nama: "asc" },
    }),
    getActiveDufahName().then((dufah) =>
      prisma.nadiHufadzPeserta.count({
        where: {
          ...(dufah ? { dufahNama: dufah } : {}),
          tasmi: { isNot: null },
        },
      }),
    ),
    getActiveDufahName().then((dufah) =>
      prisma.anggotaLajnah.count({
        where: dufah ? { dufahNama: dufah } : undefined,
      }),
    ),
    getActiveDufahName().then((dufah) =>
      prisma.anggotaOsim.count({
        where: dufah ? { dufahNama: dufah } : undefined,
      }),
    ),
    getActiveDufahName().then((dufah) =>
      prisma.tadribFununPeserta.findMany({
        where: {
          ...(dufah ? { dufahNama: dufah } : {}),
          syahadahDiterbitkanAt: { not: null },
        },
        include: {
          jenis: { select: { id: true, minHadir: true } },
          _count: { select: { hadir: true } },
        },
      }),
    ),
    getMartabahTopSantri(),
  ]);

  const tadribCountByJenis = new Map<string, number>();
  for (const p of tadribPesertaList) {
    const min = resolveTadribFununMinHadir(p.jenis.minHadir);
    if (p._count.hadir >= min) {
      tadribCountByJenis.set(
        p.jenisId,
        (tadribCountByJenis.get(p.jenisId) ?? 0) + 1,
      );
    }
  }

  const martabahArabiyahCount = martabahTops.filter(
    (s: any) =>
      s.programKategori !== "TURATS" && s.programKategori !== "HUFADZ",
  ).length;
  // Penghargaan Martabah Ula Hufadz memakai desain Turats (dengan nama & TTD Mudir Hufadz)
  const martabahTuratsCount = martabahTops.filter(
    (s: any) =>
      s.programKategori === "TURATS" || s.programKategori === "HUFADZ",
  ).length;
  // Markaz Hufadz tidak mendapatkan Sertifikat CAC
  const cacCount = martabahTops.filter(
    (s: any) => s.programKategori !== "HUFADZ",
  ).length;

  const dufahLabel = activeDufah || "Periode Aktif";

  const items: NonKelasCatalogItem[] = [
    {
      programKey: "nadi-hufadz",
      group: "Program Khusus",
      label: "Nadi Hufadz",
      sublabel: `Peserta lulus tasmi' (${dufahLabel})`,
      bulkFilter: "nadi-hufadz",
      count: nadiCount,
    },
    {
      programKey: "lajnah",
      group: "Organisasi",
      label: "Lajnah",
      sublabel: `Pengurus Lajnah (${dufahLabel})`,
      bulkFilter: "lajnah",
      count: lajnahCount,
    },
    {
      programKey: "osim",
      group: "Organisasi",
      label: "OSIM",
      sublabel: `Pengurus OSIM (${dufahLabel})`,
      bulkFilter: "osim",
      count: osimCount,
    },
    ...tadribJenisList.map((j) => ({
      programKey: tadribProgramKey(j.id),
      group: "Tadrib Funun",
      label: `Tadrib Funun — ${j.nama}`,
      sublabel: `Syahadah diterbitkan (${dufahLabel})`,
      bulkFilter: tadribProgramKey(j.id),
      count: tadribCountByJenis.get(j.id) ?? 0,
    })),
    {
      programKey: NON_KELAS_KEY_CAC,
      group: "Penghargaan",
      label: "Sertifikat CAC",
      sublabel: `Juara 1 tiap program (${dufahLabel})`,
      bulkFilter: "cac",
      count: cacCount,
    },
    {
      programKey: NON_KELAS_KEY_MARTABAH_ARABIYAH,
      group: "Penghargaan",
      label: "Martabah Ula — Markaz Arabiyah",
      sublabel: `Juara 1 program Arabiyah (${dufahLabel})`,
      bulkFilter: "martabah-arabiyah",
      count: martabahArabiyahCount,
    },
    {
      programKey: NON_KELAS_KEY_MARTABAH_TURATS,
      group: "Penghargaan",
      label: "Martabah Ula — Markaz Turats",
      sublabel: `Juara 1 program Turats (${dufahLabel})`,
      bulkFilter: "martabah-turats",
      count: martabahTuratsCount,
    },
  ];

  return items;
}

/** Data dummy untuk Editor & Cetak Tes tiap jenis Syahadah Non-Kelas. */
export async function getNonKelasDummyData(
  programKey: string,
): Promise<NonKelasPrintItem | null> {
  const [tpl, syahadahTpl, orgDates, baseUrl] = await Promise.all([
    prisma.templateCetak.findUnique({ where: { programKey } }),
    getTemplateData(),
    getTanggalSyahadahOrganisasi(),
    getBaseUrl(),
  ]);

  const mudirArab = resolveMudirForLembaga(syahadahTpl as any, "ARABIYAH");
  const mudirTurats = resolveMudirForLembaga(syahadahTpl as any, "TURATS");
  const template = buildTemplatePayload(programKey, tpl);

  if (programKey === "nadi-hufadz") {
    return {
      id: "dummy-nadi-hufadz",
      programKey,
      jenisLabel: "Nadi Hufadz",
      nama: "Ahmad Ibnu Alwan",
      texts: {
        nama: "Ahmad Ibnu Alwan",
        juz: "١-٣",
        predikat: "ممتاز",
        periode: orgDates.periodeArab,
      },
      template,
    };
  }

  if (programKey === "lajnah" || programKey === "osim") {
    return {
      id: `dummy-${programKey}`,
      programKey,
      jenisLabel: programKey === "lajnah" ? "Lajnah" : "OSIM",
      nama: "Ahmad Ibnu Alwan",
      texts: {
        nama: "Ahmad Ibnu Alwan",
        periode: orgDates.periode,
        tglCetak: orgDates.tglCetak,
      },
      template,
    };
  }

  if (programKey.startsWith("tadrib-funun-")) {
    const jenisId = programKey.replace("tadrib-funun-", "");
    const jenis = await prisma.tadribFununJenis.findUnique({
      where: { id: jenisId },
      select: { nama: true },
    });
    return {
      id: `dummy-${programKey}`,
      programKey,
      jenisLabel: jenis ? `Tadrib Funun — ${jenis.nama}` : "Tadrib Funun",
      nama: "Ahmad Ibnu Alwan",
      texts: {
        nama: "Ahmad Ibnu Alwan",
        periode: orgDates.periodeArab,
      },
      template,
    };
  }

  if (programKey === NON_KELAS_KEY_CAC) {
    const tglEn = formatTanggalInggrisDariIndo(syahadahTpl.tgl_cetak_indo);
    return {
      id: "dummy-cac",
      programKey,
      jenisLabel: "Sertifikat CAC",
      nama: "Ahmad Ibnu Alwan",
      texts: {
        nama: "AHMAD IBNU ALWAN",
        predikatMustawa: "BI MUSTAWA\nTAHYI'AH LUGHAWIYAH",
        tglCetak: `Issued in Pare\n${tglEn}`,
      },
      qrUrl: `${baseUrl}/cac/preview`,
      template,
    };
  }

  if (programKey === NON_KELAS_KEY_MARTABAH_ARABIYAH) {
    return {
      id: "dummy-martabah-arabiyah",
      programKey,
      jenisLabel: "Martabah Ula — Markaz Arabiyah",
      nama: "Ahmad Ibnu Alwan",
      texts: {
        pembuka: "يقدم مركز العربية الجائزة إلى الطالب/ة المتفوق/ة:",
        nama: "Ahmad Ibnu Alwan",
        keterangan:
          "لحصوله/ها على الامتياز مع مرتبة الشرف الأولى في برنامج إعداد أول\nيحصل على المنحة الدراسية للبرنامج التالي بقيمة ٤٢٥.٠٠٠ روبية\n(تجري لمدة ٦ أشهر من صدرها)",
        jabatanMudir: syahadahTpl.jabatan_mudir_arab || "مدير مركز العربية",
        namaMudir: mudirArab.namaArab,
        tglCetak: `${syahadahTpl.tgl_cetak_arab} م`,
      },
      signatureUrl: mudirArab.signatureUrl,
      stampUrl: "/images/stamp.png",
      template,
    };
  }

  if (programKey === NON_KELAS_KEY_MARTABAH_TURATS) {
    const namaMudirTuratsIndo =
      (syahadahTpl as any).nama_mudir_turats || "Ustadz Abdul Wahhab, M.Pd.";
    const jabatanMudirTurats =
      (syahadahTpl as any).jabatan_mudir_turats || "Direktur Markaz Turats";
    return {
      id: "dummy-martabah-turats",
      programKey,
      jenisLabel: "Martabah Ula — Markaz Turats",
      nama: "Ahmad Ibnu Alwan",
      texts: {
        pembuka:
          "Markaz Turats memberikan penghargaan kepada mahasiswa berprestasi:",
        nama: "Ahmad Ibnu Alwan",
        keterangan:
          "sebagai Peringkat Satu dengan Predikat Istimewa pada program Marhalah 1",
        beasiswa:
          "sehingga berhak menerima beasiswa untuk program selanjutnya senilai Rp.425.000\n(masa berlaku 6 bulan sejak sertifikat ini diterbitkan).",
        tglCetak: `Diterbitkan di Pare, ${syahadahTpl.tgl_cetak_indo}`,
        jabatanMudir: jabatanMudirTurats,
        namaMudir: namaMudirTuratsIndo,
      },
      signatureUrl: mudirTurats.signatureUrl,
      stampUrl: "/images/stempel-turats.png",
      template,
    };
  }

  return null;
}

/** Data cetak SATUAN untuk semua jenis Syahadah Non-Kelas. */
export async function getNonKelasSinglePrintData(
  programKey: string,
  id: string,
): Promise<NonKelasPrintItem | null> {
  const [tpl, syahadahTpl, baseUrl] = await Promise.all([
    prisma.templateCetak.findUnique({ where: { programKey } }),
    getTemplateData(),
    getBaseUrl(),
  ]);

  if (programKey === "lajnah" || programKey === "osim") {
    const anggota =
      programKey === "lajnah"
        ? await prisma.anggotaLajnah.findUnique({
            where: { id },
            include: { santri: { select: { nama: true } } },
          })
        : await prisma.anggotaOsim.findUnique({
            where: { id },
            include: { santri: { select: { nama: true } } },
          });
    if (!anggota) return null;
    const itemId = `${programKey}-${anggota.id}`;
    const itemOverride = await prisma.templateCetak.findUnique({
      where: { programKey: nonKelasItemOverrideKey(itemId) },
    });
    const resolvedTpl = buildTemplatePayloadWithOverride(
      programKey,
      tpl,
      itemOverride,
    );
    const { periode, tglCetak } = await getTanggalSyahadahOrganisasi();
    return {
      id: itemId,
      programKey,
      group: "Organisasi",
      jenisLabel: programKey === "lajnah" ? "Lajnah" : "OSIM",
      nama: anggota.santri.nama || "-",
      singlePrintHref: `/cetak-template/${programKey}/${anggota.id}`,
      texts: {
        nama: anggota.santri.nama || "-",
        periode,
        tglCetak,
      },
      template: resolvedTpl.template,
      baseTemplate: resolvedTpl.baseTemplate,
      hasCustomLayout: resolvedTpl.hasCustomLayout,
    };
  }

  if (programKey === "nadi-hufadz") {
    const peserta = await prisma.nadiHufadzPeserta.findUnique({
      where: { id },
      include: {
        santri: { select: { nama: true } },
        tasmi: true,
      },
    });
    if (!peserta || !peserta.tasmi) return null;
    const itemId = `nadi-${peserta.id}`;
    const itemOverride = await prisma.templateCetak.findUnique({
      where: { programKey: nonKelasItemOverrideKey(itemId) },
    });
    const resolvedTpl = buildTemplatePayloadWithOverride(
      programKey,
      tpl,
      itemOverride,
    );
    const { periodeArab } = await getTanggalSyahadahOrganisasi();
    return {
      id: itemId,
      programKey,
      group: "Program Khusus",
      jenisLabel: "Nadi Hufadz",
      nama: peserta.santri.nama || "-",
      singlePrintHref: `/cetak-template/nadi-hufadz/${peserta.id}`,
      texts: {
        nama: peserta.santri.nama || "-",
        juz: formatJuzTeks(peserta.tasmi.juzTeks),
        predikat: peserta.tasmi.predikat,
        periode: periodeArab,
      },
      template: resolvedTpl.template,
      baseTemplate: resolvedTpl.baseTemplate,
      hasCustomLayout: resolvedTpl.hasCustomLayout,
    };
  }

  if (programKey.startsWith("tadrib-funun-")) {
    const peserta = await prisma.tadribFununPeserta.findUnique({
      where: { id },
      include: {
        santri: { select: { nama: true } },
        jenis: { select: { id: true, nama: true, minHadir: true } },
        hadir: { orderBy: { pertemuanKe: "asc" }, select: { tanggal: true } },
      },
    });
    if (!peserta) return null;
    if (tadribProgramKey(peserta.jenis.id) !== programKey) return null;
    if (peserta.hadir.length < resolveTadribFununMinHadir(peserta.jenis.minHadir)) {
      return null;
    }
    if (!peserta.syahadahDiterbitkanAt) return null;
    const itemId = `tadrib-${peserta.id}`;
    const itemOverride = await prisma.templateCetak.findUnique({
      where: { programKey: nonKelasItemOverrideKey(itemId) },
    });
    const resolvedTpl = buildTemplatePayloadWithOverride(
      programKey,
      tpl,
      itemOverride,
    );
    const { periodeArab } = await getTanggalSyahadahOrganisasi();
    return {
      id: itemId,
      programKey,
      group: "Tadrib Funun",
      jenisLabel: `Tadrib Funun — ${peserta.jenis.nama}`,
      nama: peserta.santri.nama || "-",
      singlePrintHref: `/cetak-template/${programKey}/${peserta.id}`,
      texts: {
        nama: peserta.santri.nama || "-",
        periode: periodeArab,
      },
      template: resolvedTpl.template,
      baseTemplate: resolvedTpl.baseTemplate,
      hasCustomLayout: resolvedTpl.hasCustomLayout,
    };
  }

  if (
    programKey === NON_KELAS_KEY_CAC ||
    programKey === NON_KELAS_KEY_MARTABAH_ARABIYAH ||
    programKey === NON_KELAS_KEY_MARTABAH_TURATS
  ) {
    const cert: any = await getCertificateData(id);
    if (!cert || !cert.riwayatSantri || !cert.program) return null;

    if (programKey === NON_KELAS_KEY_CAC) {
      const itemId = `cac-${cert.riwayatSantri.id}`;
      const [, itemOverride] = await Promise.all([
        // Tetap pastikan record verifikasi CAC ada di DB agar QR /cac/[id] valid
        ensureCacSerial(cert.riwayatSantri.id, syahadahTpl.tgl_cetak_indo),
        prisma.templateCetak.findUnique({
          where: { programKey: nonKelasItemOverrideKey(itemId) },
        }),
      ]);
      const resolvedTpl = buildTemplatePayloadWithOverride(
        programKey,
        tpl,
        itemOverride,
      );
      return {
        id: itemId,
        programKey,
        group: "Penghargaan",
        jenisLabel: "Sertifikat CAC",
        nama: cert.masterSantri?.nama || "-",
        subtitle: cert.program.nama_indo,
        singlePrintHref: `/admin/martabah-ula/${cert.riwayatSantri.id}/cetak-cac`,
        texts: {
          nama: (cert.masterSantri?.nama || "-").toUpperCase(),
          predikatMustawa: resolveCacMustawaPredikat(cert.program.nama_indo),
          tglCetak: `Issued in Pare\n${formatTanggalInggrisDariIndo(syahadahTpl.tgl_cetak_indo)}`,
        },
        qrUrl: `${baseUrl}/cac/${cert.riwayatSantri.id}`,
        template: resolvedTpl.template,
        baseTemplate: resolvedTpl.baseTemplate,
        hasCustomLayout: resolvedTpl.hasCustomLayout,
      };
    }

    if (programKey === NON_KELAS_KEY_MARTABAH_TURATS) {
      const isHufadzAward = (cert.program as any)?.kategori === "HUFADZ";
      const itemId = `${isHufadzAward ? "martabah-hufadz" : "martabah-turats"}-${cert.riwayatSantri.id}`;
      const itemOverride = await prisma.templateCetak.findUnique({
        where: { programKey: nonKelasItemOverrideKey(itemId) },
      });
      const resolvedTpl = buildTemplatePayloadWithOverride(
        programKey,
        tpl,
        itemOverride,
      );
      const mudir = resolveMudirForLembaga(
        syahadahTpl as any,
        isHufadzAward ? "HUFADZ" : "TURATS",
      );
      const namaMudirIndo = isHufadzAward
        ? (syahadahTpl as any).nama_mudir_hufadz_indo ||
          (syahadahTpl as any).nama_mudir_hufadz_arab ||
          "Direktur Markaz Hufadz"
        : (syahadahTpl as any).nama_mudir_turats ||
          "Ustadz Abdul Wahhab, M.Pd.";
      const jabatanMudir = isHufadzAward
        ? "Direktur Markaz Hufadz"
        : (syahadahTpl as any).jabatan_mudir_turats || "Direktur Markaz Turats";
      return {
        id: itemId,
        programKey,
        group: "Penghargaan",
        jenisLabel: isHufadzAward
          ? "Martabah Ula — Markaz Hufadz"
          : "Martabah Ula — Markaz Turats",
        nama: cert.masterSantri?.nama || "-",
        subtitle: cert.program.nama_indo,
        singlePrintHref: `/admin/martabah-ula/${cert.riwayatSantri.id}/cetak`,
        texts: {
          pembuka: isHufadzAward
            ? "Markaz Hufadz memberikan penghargaan kepada mahasiswa berprestasi:"
            : "Markaz Turats memberikan penghargaan kepada mahasiswa berprestasi:",
          nama: cert.masterSantri?.nama || "-",
          keterangan: `sebagai Peringkat Satu dengan Predikat Istimewa pada program ${cert.program.nama_indo}`,
          beasiswa:
            "sehingga berhak menerima beasiswa untuk program selanjutnya senilai Rp.425.000\n(masa berlaku 6 bulan sejak sertifikat ini diterbitkan).",
          tglCetak: `Diterbitkan di Pare, ${syahadahTpl.tgl_cetak_indo}`,
          jabatanMudir,
          namaMudir: namaMudirIndo,
        },
        signatureUrl: mudir.signatureUrl,
        stampUrl: isHufadzAward
          ? "/images/stamp.png"
          : "/images/stempel-turats.png",
        template: resolvedTpl.template,
        baseTemplate: resolvedTpl.baseTemplate,
        hasCustomLayout: resolvedTpl.hasCustomLayout,
      };
    }

    // Martabah Arabiyah
    const itemId = `martabah-arab-${cert.riwayatSantri.id}`;
    const itemOverride = await prisma.templateCetak.findUnique({
      where: { programKey: nonKelasItemOverrideKey(itemId) },
    });
    const resolvedTpl = buildTemplatePayloadWithOverride(
      programKey,
      tpl,
      itemOverride,
    );
    const mudirArab = resolveMudirForLembaga(syahadahTpl as any, "ARABIYAH");
    return {
      id: itemId,
      programKey,
      group: "Penghargaan",
      jenisLabel: "Martabah Ula — Markaz Arabiyah",
      nama: cert.masterSantri?.nama || "-",
      subtitle: cert.program.nama_indo,
      singlePrintHref: `/admin/martabah-ula/${cert.riwayatSantri.id}/cetak`,
      texts: {
        pembuka: "يقدم مركز العربية الجائزة إلى الطالب/ة المتفوق/ة:",
        nama: cert.masterSantri?.nama || "-",
        keterangan: `لحصوله/ها على الامتياز مع مرتبة الشرف الأولى في برنامج ${cert.program.nama_arab || cert.program.nama_indo}\nيحصل على المنحة الدراسية للبرنامج التالي بقيمة ٤٢٥.٠٠٠ روبية\n(تجري لمدة ٦ أشهر من صدرها)`,
        jabatanMudir: syahadahTpl.jabatan_mudir_arab || "مدير مركز العربية",
        namaMudir: mudirArab.namaArab,
        tglCetak: `${syahadahTpl.tgl_cetak_arab} م`,
      },
      signatureUrl: mudirArab.signatureUrl,
      stampUrl: "/images/stamp.png",
      template: resolvedTpl.template,
      baseTemplate: resolvedTpl.baseTemplate,
      hasCustomLayout: resolvedTpl.hasCustomLayout,
    };
  }

  return null;
}

/**
 * Cetak Bulk Syahadah Non-Kelas (F4 Landscape):
 * - jenisFilter = "ALL" / null -> Global SEMUA 6 jenis non-kelas sekaligus!
 * - jenisFilter = "nadi-hufadz" | "lajnah" | "osim" | "tadrib-funun" |
 *   "tadrib-funun-<jenisId>" | "cac" | "martabah-ula" |
 *   "martabah-arabiyah" | "martabah-turats" -> Bulk per jenis.
 */
export async function getNonKelasBulkPrintData(
  jenisFilter?: string | null,
): Promise<BulkNonKelasPrintResult> {
  const filter = (jenisFilter || "ALL").trim();
  const isAll = filter === "ALL" || filter === "";

  const [activeDufah, syahadahTpl, orgDates, templatesList, baseUrl] =
    await Promise.all([
      getActiveDufahName(),
      getTemplateData(),
      getTanggalSyahadahOrganisasi(),
      prisma.templateCetak.findMany(),
      getBaseUrl(),
    ]);

  const tplMap = new Map(templatesList.map((t) => [t.programKey, t]));
  const items: NonKelasPrintItem[] = [];

  const includeNadi =
    isAll || filter === "nadi-hufadz" || filter === "program-khusus";
  const includeLajnah =
    isAll || filter === "lajnah" || filter === "organisasi";
  const includeOsim = isAll || filter === "osim" || filter === "organisasi";
  const includeTadrib =
    isAll || filter === "tadrib-funun" || filter.startsWith("tadrib-funun-");
  const includeCac =
    isAll ||
    filter === "penghargaan" ||
    filter === "cac" ||
    filter === NON_KELAS_KEY_CAC;
  const includeMartabahArab =
    isAll ||
    filter === "penghargaan" ||
    filter === "martabah-ula" ||
    filter === "martabah-arabiyah" ||
    filter === NON_KELAS_KEY_MARTABAH_ARABIYAH;
  const includeMartabahTurats =
    isAll ||
    filter === "penghargaan" ||
    filter === "martabah-ula" ||
    filter === "martabah-turats" ||
    filter === NON_KELAS_KEY_MARTABAH_TURATS;

  // 1. Nadi Hufadz
  if (includeNadi) {
    const list = await prisma.nadiHufadzPeserta.findMany({
      where: {
        ...(activeDufah ? { dufahNama: activeDufah } : {}),
        tasmi: { isNot: null },
      },
      include: {
        santri: { select: { nama: true } },
        tasmi: true,
      },
      orderBy: { santri: { nama: "asc" } },
    });
    const baseTplRow = tplMap.get("nadi-hufadz");
    for (const p of list) {
      if (!p.tasmi) continue;
      const itemId = `nadi-${p.id}`;
      const resolvedTpl = buildTemplatePayloadWithOverride(
        "nadi-hufadz",
        baseTplRow,
        tplMap.get(nonKelasItemOverrideKey(itemId)),
      );
      items.push({
        id: itemId,
        programKey: "nadi-hufadz",
        group: "Program Khusus",
        jenisLabel: "Nadi Hufadz",
        nama: p.santri.nama || "-",
        subtitle: `Juz ${p.tasmi.juzTeks} · ${p.tasmi.predikat}`,
        singlePrintHref: `/cetak-template/nadi-hufadz/${p.id}`,
        texts: {
          nama: p.santri.nama || "-",
          juz: formatJuzTeks(p.tasmi.juzTeks),
          predikat: p.tasmi.predikat,
          periode: orgDates.periodeArab,
        },
        template: resolvedTpl.template,
        baseTemplate: resolvedTpl.baseTemplate,
        hasCustomLayout: resolvedTpl.hasCustomLayout,
      });
    }
  }

  // 2. Lajnah
  if (includeLajnah) {
    const list = await prisma.anggotaLajnah.findMany({
      where: activeDufah ? { dufahNama: activeDufah } : undefined,
      include: { santri: { select: { nama: true } } },
      orderBy: { santri: { nama: "asc" } },
    });
    const baseTplRow = tplMap.get("lajnah");
    for (const a of list) {
      const itemId = `lajnah-${a.id}`;
      const resolvedTpl = buildTemplatePayloadWithOverride(
        "lajnah",
        baseTplRow,
        tplMap.get(nonKelasItemOverrideKey(itemId)),
      );
      items.push({
        id: itemId,
        programKey: "lajnah",
        group: "Organisasi",
        jenisLabel: "Lajnah",
        nama: a.santri.nama || "-",
        subtitle: orgDates.periode,
        singlePrintHref: `/cetak-template/lajnah/${a.id}`,
        texts: {
          nama: a.santri.nama || "-",
          periode: orgDates.periode,
          tglCetak: orgDates.tglCetak,
        },
        template: resolvedTpl.template,
        baseTemplate: resolvedTpl.baseTemplate,
        hasCustomLayout: resolvedTpl.hasCustomLayout,
      });
    }
  }

  // 3. OSIM
  if (includeOsim) {
    const list = await prisma.anggotaOsim.findMany({
      where: activeDufah ? { dufahNama: activeDufah } : undefined,
      include: { santri: { select: { nama: true } } },
      orderBy: { santri: { nama: "asc" } },
    });
    const baseTplRow = tplMap.get("osim");
    for (const a of list) {
      const itemId = `osim-${a.id}`;
      const resolvedTpl = buildTemplatePayloadWithOverride(
        "osim",
        baseTplRow,
        tplMap.get(nonKelasItemOverrideKey(itemId)),
      );
      items.push({
        id: itemId,
        programKey: "osim",
        group: "Organisasi",
        jenisLabel: "OSIM",
        nama: a.santri.nama || "-",
        subtitle: orgDates.periode,
        singlePrintHref: `/cetak-template/osim/${a.id}`,
        texts: {
          nama: a.santri.nama || "-",
          periode: orgDates.periode,
          tglCetak: orgDates.tglCetak,
        },
        template: resolvedTpl.template,
        baseTemplate: resolvedTpl.baseTemplate,
        hasCustomLayout: resolvedTpl.hasCustomLayout,
      });
    }
  }

  // 4. Tadrib Funun
  if (includeTadrib) {
    const specificJenisId = filter.startsWith("tadrib-funun-")
      ? filter.replace("tadrib-funun-", "")
      : null;
    const list = await prisma.tadribFununPeserta.findMany({
      where: {
        ...(activeDufah ? { dufahNama: activeDufah } : {}),
        ...(specificJenisId ? { jenisId: specificJenisId } : {}),
        syahadahDiterbitkanAt: { not: null },
      },
      include: {
        santri: { select: { nama: true } },
        jenis: { select: { id: true, nama: true, minHadir: true } },
        hadir: { orderBy: { pertemuanKe: "asc" }, select: { tanggal: true } },
      },
      orderBy: [{ jenis: { nama: "asc" } }, { santri: { nama: "asc" } }],
    });
    for (const p of list) {
      const min = resolveTadribFununMinHadir(p.jenis.minHadir);
      if (p.hadir.length < min) continue;
      const pKey = tadribProgramKey(p.jenis.id);
      const itemId = `tadrib-${p.id}`;
      const resolvedTpl = buildTemplatePayloadWithOverride(
        pKey,
        tplMap.get(pKey),
        tplMap.get(nonKelasItemOverrideKey(itemId)),
      );
      items.push({
        id: itemId,
        programKey: pKey,
        group: "Tadrib Funun",
        jenisLabel: `Tadrib Funun — ${p.jenis.nama}`,
        nama: p.santri.nama || "-",
        subtitle: p.jenis.nama,
        singlePrintHref: `/cetak-template/${pKey}/${p.id}`,
        texts: {
          nama: p.santri.nama || "-",
          periode: orgDates.periodeArab,
        },
        template: resolvedTpl.template,
        baseTemplate: resolvedTpl.baseTemplate,
        hasCustomLayout: resolvedTpl.hasCustomLayout,
      });
    }
  }

  // 5 & 6. CAC & Martabah Ula
  if (includeCac || includeMartabahArab || includeMartabahTurats) {
    const tops = await getMartabahTopSantri();
    const certs = (
      await Promise.all(
        tops.map(async (s) => {
          const cert: any = await getCertificateData(s.id);
          if (!cert || !cert.riwayatSantri || !cert.program) return null;
          return cert;
        }),
      )
    ).filter((c): c is NonNullable<typeof c> => c !== null);

    // 5. CAC (Markaz Hufadz tidak mendapatkan CAC)
    if (includeCac) {
      const baseTplRow = tplMap.get(NON_KELAS_KEY_CAC);
      for (const cert of certs) {
        if ((cert.program as any)?.kategori === "HUFADZ") continue;
        const itemId = `cac-${cert.riwayatSantri.id}`;
        const resolvedTpl = buildTemplatePayloadWithOverride(
          NON_KELAS_KEY_CAC,
          baseTplRow,
          tplMap.get(nonKelasItemOverrideKey(itemId)),
        );
        // Tetap pastikan record verifikasi CAC ada di DB agar QR /cac/[id] valid
        await ensureCacSerial(
          cert.riwayatSantri.id,
          syahadahTpl.tgl_cetak_indo,
        );
        items.push({
          id: itemId,
          programKey: NON_KELAS_KEY_CAC,
          group: "Penghargaan",
          jenisLabel: "Sertifikat CAC",
          nama: cert.masterSantri?.nama || "-",
          subtitle: cert.program.nama_indo,
          singlePrintHref: `/admin/martabah-ula/${cert.riwayatSantri.id}/cetak-cac`,
          texts: {
            nama: (cert.masterSantri?.nama || "-").toUpperCase(),
            predikatMustawa: resolveCacMustawaPredikat(cert.program.nama_indo),
            tglCetak: `Issued in Pare\n${formatTanggalInggrisDariIndo(syahadahTpl.tgl_cetak_indo)}`,
          },
          qrUrl: `${baseUrl}/cac/${cert.riwayatSantri.id}`,
          template: resolvedTpl.template,
          baseTemplate: resolvedTpl.baseTemplate,
          hasCustomLayout: resolvedTpl.hasCustomLayout,
        });
      }
    }

    // 6a. Martabah Ula — Arabiyah
    if (includeMartabahArab) {
      const baseTplRow = tplMap.get(NON_KELAS_KEY_MARTABAH_ARABIYAH);
      const mudirArab = resolveMudirForLembaga(syahadahTpl as any, "ARABIYAH");
      for (const cert of certs) {
        const kat = (cert.program as any)?.kategori;
        if (kat === "TURATS" || kat === "HUFADZ") continue;
        const itemId = `martabah-arab-${cert.riwayatSantri.id}`;
        const resolvedTpl = buildTemplatePayloadWithOverride(
          NON_KELAS_KEY_MARTABAH_ARABIYAH,
          baseTplRow,
          tplMap.get(nonKelasItemOverrideKey(itemId)),
        );
        items.push({
          id: itemId,
          programKey: NON_KELAS_KEY_MARTABAH_ARABIYAH,
          group: "Penghargaan",
          jenisLabel: "Martabah Ula — Markaz Arabiyah",
          nama: cert.masterSantri?.nama || "-",
          subtitle: cert.program.nama_indo,
          singlePrintHref: `/admin/martabah-ula/${cert.riwayatSantri.id}/cetak`,
          texts: {
            pembuka: "يقدم مركز العربية الجائزة إلى الطالب/ة المتفوق/ة:",
            nama: cert.masterSantri?.nama || "-",
            keterangan: `لحصوله/ها على الامتياز مع مرتبة الشرف الأولى في برنامج ${cert.program.nama_arab || cert.program.nama_indo}\nيحصل على المنحة الدراسية للبرنامج التالي بقيمة ٤٢٥.٠٠٠ روبية\n(تجري لمدة ٦ أشهر من صدرها)`,
            jabatanMudir: syahadahTpl.jabatan_mudir_arab || "مدير مركز العربية",
            namaMudir: mudirArab.namaArab,
            tglCetak: `${syahadahTpl.tgl_cetak_arab} م`,
          },
          signatureUrl: mudirArab.signatureUrl,
          stampUrl: "/images/stamp.png",
          template: resolvedTpl.template,
          baseTemplate: resolvedTpl.baseTemplate,
          hasCustomLayout: resolvedTpl.hasCustomLayout,
        });
      }
    }

    // 6b. Martabah Ula — Turats & Markaz Hufadz (memakai desain Turats; Hufadz pakai TTD & nama Mudir Hufadz)
    if (includeMartabahTurats) {
      const baseTplRow = tplMap.get(NON_KELAS_KEY_MARTABAH_TURATS);
      const mudirTurats = resolveMudirForLembaga(syahadahTpl as any, "TURATS");
      const mudirHufadz = resolveMudirForLembaga(syahadahTpl as any, "HUFADZ");
      const namaMudirTuratsIndo =
        (syahadahTpl as any).nama_mudir_turats || "Ustadz Abdul Wahhab, M.Pd.";
      const jabatanMudirTurats =
        (syahadahTpl as any).jabatan_mudir_turats || "Direktur Markaz Turats";
      const namaMudirHufadzIndo =
        (syahadahTpl as any).nama_mudir_hufadz_indo ||
        (syahadahTpl as any).nama_mudir_hufadz_arab ||
        "Direktur Markaz Hufadz";
      for (const cert of certs) {
        const kat = (cert.program as any)?.kategori;
        if (kat !== "TURATS" && kat !== "HUFADZ") continue;
        const isHufadzAward = kat === "HUFADZ";
        const itemId = `${isHufadzAward ? "martabah-hufadz" : "martabah-turats"}-${cert.riwayatSantri.id}`;
        const resolvedTpl = buildTemplatePayloadWithOverride(
          NON_KELAS_KEY_MARTABAH_TURATS,
          baseTplRow,
          tplMap.get(nonKelasItemOverrideKey(itemId)),
        );
        items.push({
          id: itemId,
          programKey: NON_KELAS_KEY_MARTABAH_TURATS,
          group: "Penghargaan",
          jenisLabel: isHufadzAward
            ? "Martabah Ula — Markaz Hufadz"
            : "Martabah Ula — Markaz Turats",
          nama: cert.masterSantri?.nama || "-",
          subtitle: cert.program.nama_indo,
          singlePrintHref: `/admin/martabah-ula/${cert.riwayatSantri.id}/cetak`,
          texts: {
            pembuka: isHufadzAward
              ? "Markaz Hufadz memberikan penghargaan kepada mahasiswa berprestasi:"
              : "Markaz Turats memberikan penghargaan kepada mahasiswa berprestasi:",
            nama: cert.masterSantri?.nama || "-",
            keterangan: `sebagai Peringkat Satu dengan Predikat Istimewa pada program ${cert.program.nama_indo}`,
            beasiswa:
              "sehingga berhak menerima beasiswa untuk program selanjutnya senilai Rp.425.000\n(masa berlaku 6 bulan sejak sertifikat ini diterbitkan).",
            tglCetak: `Diterbitkan di Pare, ${syahadahTpl.tgl_cetak_indo}`,
            jabatanMudir: isHufadzAward
              ? "Direktur Markaz Hufadz"
              : jabatanMudirTurats,
            namaMudir: isHufadzAward ? namaMudirHufadzIndo : namaMudirTuratsIndo,
          },
          signatureUrl: isHufadzAward
            ? mudirHufadz.signatureUrl
            : mudirTurats.signatureUrl,
          stampUrl: isHufadzAward
            ? "/images/stamp.png"
            : "/images/stempel-turats.png",
          template: resolvedTpl.template,
          baseTemplate: resolvedTpl.baseTemplate,
          hasCustomLayout: resolvedTpl.hasCustomLayout,
        });
      }
    }
  }

  // Ringkasan jumlah per jenis
  const summaryMap = new Map<
    string,
    { programKey: string; label: string; count: number }
  >();
  for (const it of items) {
    const cur = summaryMap.get(it.programKey);
    if (cur) cur.count++;
    else {
      summaryMap.set(it.programKey, {
        programKey: it.programKey,
        label: it.jenisLabel,
        count: 1,
      });
    }
  }

  let scopeLabel = "Global Semua Syahadah Non-Kelas";
  if (!isAll) {
    if (filter === "program-khusus") scopeLabel = "Global Program Khusus (Nadi Hufadz)";
    else if (filter === "organisasi") scopeLabel = "Global Organisasi (Lajnah & OSIM)";
    else if (filter === "tadrib-funun") scopeLabel = "Global Semua Tadrib Funun";
    else if (filter === "penghargaan") scopeLabel = "Global Penghargaan (CAC & Martabah Ula)";
    else if (filter === "martabah-ula") scopeLabel = "Global Martabah Ula";
    else {
      const first = [...summaryMap.values()][0];
      scopeLabel = first ? first.label : `Non-Kelas (${filter})`;
    }
  }

  return {
    scopeLabel,
    jenisFilter: filter,
    items,
    summary: [...summaryMap.values()],
  };
}

/**
 * Data lengkap untuk halaman admin `/admin/syahadah-non-kelas`:
 * katalog seluruh kategori non-kelas + daftar seluruh penerima siap cetak
 * periode aktif untuk filter kategori, cetak global, dan cetak bulk per kategori.
 */
export async function getNonKelasDashboardData(): Promise<NonKelasDashboardData> {
  const [activeDufah, catalog, bulkAll] = await Promise.all([
    getActiveDufahName(),
    getNonKelasCatalog(),
    getNonKelasBulkPrintData("ALL"),
  ]);

  const filterByKey = new Map(catalog.map((c) => [c.programKey, c.bulkFilter]));

  const rows: NonKelasDashboardRow[] = bulkAll.items.map((item) => ({
    id: item.id,
    programKey: item.programKey,
    group: item.group || "Lainnya",
    jenisLabel: item.jenisLabel,
    bulkFilter: filterByKey.get(item.programKey) || item.programKey,
    nama: item.nama,
    detail: item.subtitle || "-",
    singlePrintHref: item.singlePrintHref || "#",
    hasCustomLayout: Boolean(item.hasCustomLayout),
  }));

  return {
    activeDufah,
    catalog,
    rows,
  };
}
