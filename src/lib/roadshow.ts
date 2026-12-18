import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getEffectivePermissions } from "@/lib/permission";
import { formatDateIndo, getPredikat, translateDateToArabic } from "@/lib/formatters";
import {
  getGlobalLayout,
  getMusyarokahLayout,
  mergeLayout,
  type LayoutData,
} from "@/lib/syahadah-layout";
import { DEFAULT_ROADSHOW_SYAHADAH_WORDING } from "@/lib/roadshow-constants";

export const ROADSHOW_ANY_PERMISSIONS = [
  "roadshow",
  "roadshow_edit",
  "roadshow_absensi",
  "roadshow_nilai",
  "roadshow_syahadah",
] as const;

export const HARI_ROADSHOW = [
  "SENIN",
  "SELASA",
  "RABU",
  "KAMIS",
  "JUMAT",
  "SABTU",
  "AHAD",
] as const;

export type RoadshowHari = (typeof HARI_ROADSHOW)[number];

export async function getRoadshowSession(requiredPerms?: string[]) {
  const session = await getSession();
  if (!session) return null;
  if (session.role === "ADMIN") {
    return { session, permissions: ["*"] };
  }
  const permissions = await getEffectivePermissions(session.userId, session.role);
  const target =
    requiredPerms && requiredPerms.length > 0
      ? requiredPerms
      : [...ROADSHOW_ANY_PERMISSIONS];
  const allowed = target.some((p) => permissions.includes(p));
  if (!allowed) return null;
  return { session, permissions };
}

export function canRoadshow(permissions: string[], ...needed: string[]): boolean {
  if (permissions.includes("*")) return true;
  if (needed.length === 0) {
    return ROADSHOW_ANY_PERMISSIONS.some((p) => permissions.includes(p));
  }
  return needed.some((p) => permissions.includes(p));
}

export function computeSantriMapelAverages(
  mapels: Array<{ id: string; namaIndo: string; namaArab: string; hasHarian?: boolean }>,
  nilaiRows: Array<{ mapelId: string; usbu: number; skor: number }>,
  jumlahUsbu: number,
  nilaiHarianRows?: Array<{ mapelId: string; skor: number }>
) {
  const byMapel = new Map<string, Map<number, number>>();
  for (const n of nilaiRows) {
    if (n.usbu < 1 || n.usbu > jumlahUsbu) continue;
    let m = byMapel.get(n.mapelId);
    if (!m) {
      m = new Map<number, number>();
      byMapel.set(n.mapelId, m);
    }
    m.set(n.usbu, n.skor);
  }

  const harianByMapel = new Map<string, number[]>();
  for (const h of nilaiHarianRows ?? []) {
    if (!Number.isFinite(h.skor)) continue;
    let arr = harianByMapel.get(h.mapelId);
    if (!arr) {
      arr = [];
      harianByMapel.set(h.mapelId, arr);
    }
    arr.push(h.skor);
  }

  const perMapel = mapels.map((m) => {
    const uMap = byMapel.get(m.id);
    const scores: number[] = [];
    const usbuScores: Record<number, number | null> = {};
    for (let u = 1; u <= jumlahUsbu; u++) {
      const v = uMap?.get(u);
      if (v !== undefined && Number.isFinite(v)) {
        usbuScores[u] = v;
        scores.push(v);
      } else {
        usbuScores[u] = null;
      }
    }
    const usbuAvg =
      scores.length > 0
        ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100
        : null;

    const hasHarian = Boolean(m.hasHarian);
    const hScores = hasHarian ? harianByMapel.get(m.id) ?? [] : [];
    const harianAvg =
      hasHarian && hScores.length > 0
        ? Math.round((hScores.reduce((a, b) => a + b, 0) / hScores.length) * 100) / 100
        : null;

    let finalSkor: number | null = usbuAvg;
    let rumus: "AKUMULASI_50_50" | "USBU_ONLY" | "HARIAN_ONLY" | "EMPTY" =
      usbuAvg !== null ? "USBU_ONLY" : "EMPTY";

    if (hasHarian) {
      if (harianAvg !== null && usbuAvg !== null) {
        finalSkor = Math.round((harianAvg * 0.5 + usbuAvg * 0.5) * 100) / 100;
        rumus = "AKUMULASI_50_50";
      } else if (usbuAvg !== null) {
        finalSkor = usbuAvg;
        rumus = "USBU_ONLY";
      } else if (harianAvg !== null) {
        finalSkor = harianAvg;
        rumus = "HARIAN_ONLY";
      } else {
        finalSkor = null;
        rumus = "EMPTY";
      }
    }

    return {
      mapelId: m.id,
      nama_indo: m.namaIndo,
      nama_arab: m.namaArab,
      hasHarian,
      usbuScores,
      usbuAvg,
      harianAvg,
      harianCount: hScores.length,
      skor: finalSkor,
      rumus,
    };
  });

  const filled = perMapel
    .map((r) => r.skor)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  const average =
    filled.length > 0
      ? Math.round((filled.reduce((a, b) => a + b, 0) / filled.length) * 100) / 100
      : 0;

  return {
    nilaiRows: perMapel,
    average,
    averagePredikat: getPredikat(average),
    filledCount: filled.length,
    totalMapel: mapels.length,
  };
}

/**
 * Menentukan status syahadah Roadshow secara konsisten:
 * - Otomatis "MUSYAROKAH" bila santri sudah memiliki nilai dan ada nilai mapel
 *   atau rata-rata yang di bawah KKM program (mengikuti aturan SIAKAD reguler).
 * - Tetap menghormati override manual "MUSYAROKAH" yang tersimpan di DB.
 */
export function resolveRoadshowSyahadahStatus(params: {
  storedStatus: string | null | undefined;
  nilaiRows: Array<{ skor: number | null }>;
  average: number;
  filledCount: number;
  kkm: number | null | undefined;
}): {
  status: "LULUS" | "MUSYAROKAH";
  isAutoMusyarokah: boolean;
  hasMapelBelowKkm: boolean;
  isAverageBelowKkm: boolean;
  kkm: number;
} {
  const kkm =
    typeof params.kkm === "number" && Number.isFinite(params.kkm)
      ? params.kkm
      : 60;
  const filledScores = params.nilaiRows
    .map((r) => r.skor)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  const hasMapelBelowKkm =
    params.filledCount > 0 && filledScores.some((skor) => skor < kkm);
  const isAverageBelowKkm = params.filledCount > 0 && params.average < kkm;
  const isAutoMusyarokah = hasMapelBelowKkm || isAverageBelowKkm;

  const status: "LULUS" | "MUSYAROKAH" =
    isAutoMusyarokah || params.storedStatus === "MUSYAROKAH"
      ? "MUSYAROKAH"
      : "LULUS";

  return {
    status,
    isAutoMusyarokah,
    hasMapelBelowKkm,
    isAverageBelowKkm,
    kkm,
  };
}

export async function ensureRoadshowSyahadahConfig(eventId: string) {
  const existing = await prisma.roadshowSyahadahConfig.findUnique({
    where: { eventId },
  });
  if (existing) return existing;

  const [event, regularTemplate] = await Promise.all([
    prisma.roadshowEvent.findUnique({ where: { id: eventId } }),
    prisma.syahadahTemplate.findFirst(),
  ]);

  const nowDate = new Date();
  const tglCetakDate = event?.tanggalSelesai ?? nowDate;
  const tglMulaiDate = event?.tanggalMulai ?? null;
  const tglSelesaiDate = event?.tanggalSelesai ?? null;

  return prisma.roadshowSyahadahConfig.create({
    data: {
      eventId,
      tglCetakIndo: formatDateIndo(tglCetakDate),
      tglCetakArab: translateDateToArabic(tglCetakDate),
      tglMulaiIndo: tglMulaiDate ? formatDateIndo(tglMulaiDate) : regularTemplate?.tgl_mulai_indo ?? null,
      tglMulaiArab: tglMulaiDate ? translateDateToArabic(tglMulaiDate) : regularTemplate?.tgl_mulai_arab ?? null,
      tglSelesaiIndo: tglSelesaiDate ? formatDateIndo(tglSelesaiDate) : regularTemplate?.tgl_selesai_indo ?? null,
      tglSelesaiArab: tglSelesaiDate ? translateDateToArabic(tglSelesaiDate) : regularTemplate?.tgl_selesai_arab ?? null,
      namaMudirIndo: regularTemplate?.nama_mudir_indo ?? "",
      namaMudirArab: regularTemplate?.nama_mudir_arab ?? "",
      jabatanMudirIndo: regularTemplate?.jabatan_mudir_indo ?? "Direktur Markaz Arabiyah",
      jabatanMudirArab: regularTemplate?.jabatan_mudir_arab ?? "مدير مركز العربية",
      teksKegiatanArab: event
        ? event.lembagaMitra
        : "المؤسسة الشريكة",
      paragrafPembukaArab: DEFAULT_ROADSHOW_SYAHADAH_WORDING.paragrafPembukaArab,
      teksPengantarKegiatanArab: DEFAULT_ROADSHOW_SYAHADAH_WORDING.teksPengantarKegiatanArab,
      teksPeriodeArab: DEFAULT_ROADSHOW_SYAHADAH_WORDING.teksPeriodeArab,
      doaPenutupArab: DEFAULT_ROADSHOW_SYAHADAH_WORDING.doaPenutupArab,
      ttdUrl: regularTemplate?.ttd_mudir_arabiyah_url ?? null,
    },
  });
}

export async function getRoadshowSyahadahLayout(params: {
  eventId: string;
  programId?: string | null;
  santriId?: string | null;
  isMusyarokah?: boolean;
}): Promise<LayoutData> {
  const { eventId, programId, santriId, isMusyarokah = false } = params;

  if (santriId) {
    const perSantri = await prisma.roadshowSyahadahLayoutOverride.findUnique({
      where: { santriId },
    });
    const raw = isMusyarokah
      ? perSantri?.musyarokahLayoutData ?? perSantri?.layoutData
      : perSantri?.layoutData;
    if (raw) return mergeLayout(raw as Partial<LayoutData>);
  }

  if (programId) {
    const perProgram = await prisma.roadshowSyahadahLayoutOverride.findUnique({
      where: { programId },
    });
    const raw = isMusyarokah
      ? perProgram?.musyarokahLayoutData ?? perProgram?.layoutData
      : perProgram?.layoutData;
    if (raw) return mergeLayout(raw as Partial<LayoutData>);
  }

  const config = await prisma.roadshowSyahadahConfig.findUnique({
    where: { eventId },
  });
  const raw = isMusyarokah
    ? config?.musyarokahLayoutData ?? config?.layoutData
    : config?.layoutData;
  if (raw) return mergeLayout(raw as Partial<LayoutData>);

  // Fallback ke layout global SIAKAD reguler agar posisi awal langsung rapi
  return isMusyarokah ? getMusyarokahLayout(null) : getGlobalLayout();
}

export async function buildRoadshowCertificateData(santriId: string) {
  const santri = await prisma.roadshowSantri.findUnique({
    where: { id: santriId },
    include: {
      event: true,
      kelas: {
        include: {
          program: {
            include: {
              mapelList: { orderBy: { urutan: "asc" } },
            },
          },
        },
      },
      nilaiList: true,
      nilaiHarianList: true,
    },
  });

  if (!santri) return null;

  const config = await ensureRoadshowSyahadahConfig(santri.eventId);
  const program = santri.kelas?.program ?? null;
  const mapels = program?.mapelList ?? [];

  const computed = computeSantriMapelAverages(
    mapels,
    santri.nilaiList.map((n) => ({
      mapelId: n.mapelId,
      usbu: n.usbu,
      skor: n.skor,
    })),
    santri.event.jumlahUsbu,
    santri.nilaiHarianList.map((h) => ({
      mapelId: h.mapelId,
      skor: h.skor,
    }))
  );

  const resolvedStatus = resolveRoadshowSyahadahStatus({
    storedStatus: santri.statusSyahadah,
    nilaiRows: computed.nilaiRows,
    average: computed.average,
    filledCount: computed.filledCount,
    kkm: program?.kkm,
  });

  // Martabah Ula: rata-rata tertinggi per program dalam event yang sama,
  // hanya untuk santri LULUS (bukan Musyarokah), predikatnya sama seperti syahadah offline.
  let averagePredikat: { indo: string; arab: string } = computed.averagePredikat;
  if (program && computed.average > 0 && resolvedStatus.status !== "MUSYAROKAH") {
    const peers = await prisma.roadshowSantri.findMany({
      where: { eventId: santri.eventId, kelas: { programId: program.id } },
      include: { nilaiList: true, nilaiHarianList: true },
    });
    const eligiblePeerAverages = peers
      .map((peer) => {
        const peerComputed = computeSantriMapelAverages(
          mapels,
          peer.nilaiList.map((n) => ({ mapelId: n.mapelId, usbu: n.usbu, skor: n.skor })),
          santri.event.jumlahUsbu,
          peer.nilaiHarianList.map((h) => ({ mapelId: h.mapelId, skor: h.skor }))
        );
        const peerStatus = resolveRoadshowSyahadahStatus({
          storedStatus: peer.statusSyahadah,
          nilaiRows: peerComputed.nilaiRows,
          average: peerComputed.average,
          filledCount: peerComputed.filledCount,
          kkm: program.kkm,
        });
        return peerStatus.status === "LULUS" ? peerComputed.average : null;
      })
      .filter((v): v is number => v !== null && v > 0);
    if (
      eligiblePeerAverages.length > 0 &&
      computed.average >= Math.max(...eligiblePeerAverages)
    ) {
      averagePredikat = { indo: "Martabah Ula", arab: "الامتياز مع مرتبة الشرف الأولى" };
    }
  }

  const eventLabel = santri.event.kota
    ? `${santri.event.nama} • ${santri.event.lembagaMitra} (${santri.event.kota})`
    : `${santri.event.nama} • ${santri.event.lembagaMitra}`;

  return {
    santriId: santri.id,
    eventId: santri.eventId,
    programId: program?.id ?? null,
    status: resolvedStatus.status,
    kkm: resolvedStatus.kkm,
    isAutoMusyarokah: resolvedStatus.isAutoMusyarokah,
    average: computed.average,
    averagePredikat,
    masterSantri: {
      nama: santri.nama,
      dufahNama: eventLabel,
    },
    santriInternal: {
      tempat_lahir: santri.tempatLahir ?? "",
      tanggal_lahir: santri.tanggalLahir ?? "",
      alamat: santri.alamat ?? "",
    },
    program: {
      nama_indo: program?.namaIndo ?? "Program Roadshow",
      nama_arab: program?.namaArab ?? "برنامج الرودشو",
    },
    template: {
      tgl_cetak_indo: config.tglCetakIndo,
      tgl_cetak_arab: config.tglCetakArab,
      tgl_mulai_indo: config.tglMulaiIndo,
      tgl_mulai_arab: config.tglMulaiArab,
      tgl_selesai_indo: config.tglSelesaiIndo,
      tgl_selesai_arab: config.tglSelesaiArab,
      jabatan_mudir_indo: config.jabatanMudirIndo,
      jabatan_mudir_arab: config.jabatanMudirArab,
      nama_mudir_indo: config.namaMudirIndo,
      nama_mudir_arab: config.namaMudirArab,
      teks_dufah_arab: config.teksKegiatanArab || santri.event.lembagaMitra,
      teks_dufah_akbarnas_arab: null,
      paragraf_pembuka_arab:
        config.paragrafPembukaArab || DEFAULT_ROADSHOW_SYAHADAH_WORDING.paragrafPembukaArab,
      teks_pengantar_kegiatan_arab:
        config.teksPengantarKegiatanArab ||
        DEFAULT_ROADSHOW_SYAHADAH_WORDING.teksPengantarKegiatanArab,
      teks_periode_arab:
        config.teksPeriodeArab || DEFAULT_ROADSHOW_SYAHADAH_WORDING.teksPeriodeArab,
      doa_penutup_arab:
        config.doaPenutupArab || DEFAULT_ROADSHOW_SYAHADAH_WORDING.doaPenutupArab,
      ttdUrl: config.ttdUrl ?? null,
      bgUrl: config.bgUrl ?? null,
    },
    dufahNamaArab: config.teksKegiatanArab || `رودشو ${santri.event.lembagaMitra}`,
    nilaiRows: computed.nilaiRows,
    event: {
      id: santri.event.id,
      nama: santri.event.nama,
      lembagaMitra: santri.event.lembagaMitra,
      kota: santri.event.kota,
      jumlahUsbu: santri.event.jumlahUsbu,
    },
    kelasNama: santri.kelas?.nama ?? null,
    noSyahadah: santri.noSyahadah ?? null,
  };
}
