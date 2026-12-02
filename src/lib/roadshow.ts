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
  mapels: Array<{ id: string; namaIndo: string; namaArab: string }>,
  nilaiRows: Array<{ mapelId: string; usbu: number; skor: number }>,
  jumlahUsbu: number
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
    const avg =
      scores.length > 0
        ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100
        : null;
    return {
      mapelId: m.id,
      nama_indo: m.namaIndo,
      nama_arab: m.namaArab,
      usbuScores,
      skor: avg,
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
        ? `برنامج رودشو مركز العربية في ${event.lembagaMitra}`
        : "برنامج رودشو مركز العربية",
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
    santri.event.jumlahUsbu
  );

  const eventLabel = santri.event.kota
    ? `${santri.event.nama} • ${santri.event.lembagaMitra} (${santri.event.kota})`
    : `${santri.event.nama} • ${santri.event.lembagaMitra}`;

  return {
    santriId: santri.id,
    eventId: santri.eventId,
    programId: program?.id ?? null,
    status: santri.statusSyahadah === "MUSYAROKAH" ? "MUSYAROKAH" : "LULUS",
    average: computed.average,
    averagePredikat: computed.averagePredikat,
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
      teks_dufah_arab: config.teksKegiatanArab || `رودشو ${santri.event.lembagaMitra}`,
      teks_dufah_akbarnas_arab: null,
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
