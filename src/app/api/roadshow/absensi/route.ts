import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getRoadshowSession } from "@/lib/roadshow";

const DAY_INDEX_TO_HARI = [
  "AHAD",
  "SENIN",
  "SELASA",
  "RABU",
  "KAMIS",
  "JUMAT",
  "SABTU",
] as const;

function dateToHari(tanggal: string): string {
  const parts = tanggal.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return "SENIN";
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return DAY_INDEX_TO_HARI[d.getUTCDay()] ?? "SENIN";
}

function getCurrentWibInfo() {
  const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const y = nowWib.getUTCFullYear();
  const m = String(nowWib.getUTCMonth() + 1).padStart(2, "0");
  const d = String(nowWib.getUTCDate()).padStart(2, "0");
  const hh = nowWib.getUTCHours();
  const mm = nowWib.getUTCMinutes();
  return {
    date: `${y}-${m}-${d}`,
    hari: DAY_INDEX_TO_HARI[nowWib.getUTCDay()] ?? "SENIN",
    time: `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`,
    minutes: hh * 60 + mm,
  };
}

function parseTimeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return -1;
  return h * 60 + m;
}

export async function GET(req: Request) {
  const auth = await getRoadshowSession(["roadshow", "roadshow_edit", "roadshow_absensi"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const eventId = searchParams.get("eventId");
  const kelasId = searchParams.get("kelasId");
  const sesiId = searchParams.get("sesiId");
  const tanggal = searchParams.get("tanggal");

  if (!eventId) {
    return NextResponse.json({ error: "eventId wajib diisi." }, { status: 400 });
  }

  const wibInfo = getCurrentWibInfo();
  const effectiveDate = tanggal || wibInfo.date;
  const effectiveHari = dateToHari(effectiveDate);

  const [programs, kelasList, sesiList, sesiMapelList, linkedPengajar] = await Promise.all([
    prisma.roadshowProgram.findMany({
      where: { eventId },
      orderBy: [{ urutan: "asc" }, { namaIndo: "asc" }],
      select: { id: true, namaIndo: true, namaArab: true },
    }),
    prisma.roadshowKelas.findMany({
      where: { eventId },
      orderBy: { nama: "asc" },
      include: { program: { select: { id: true, namaIndo: true } } },
    }),
    prisma.roadshowSesi.findMany({
      where: { eventId },
      orderBy: { nomorSesi: "asc" },
    }),
    prisma.roadshowKelasSesiMapel.findMany({
      where: { eventId },
      include: { mapel: { select: { namaIndo: true } } },
    }),
    prisma.roadshowPengajar.findFirst({
      where: { eventId, userId: auth.session.userId },
      select: { id: true, nama: true },
    }),
  ]);

  const sesiMapelLookup = new Map<string, string>();
  for (const sm of sesiMapelList) {
    if (sm.mapel?.namaIndo) {
      sesiMapelLookup.set(`${sm.kelasId}__${sm.sesiId}`, sm.mapel.namaIndo);
    }
  }

  // Deteksi sesi aktif berdasarkan jam WIB saat ini (untuk fallback admin/non-pengajar)
  const currentActiveSesi =
    sesiList.find((s) => {
      const start = parseTimeToMinutes(s.jamMulai);
      const end = parseTimeToMinutes(s.jamSelesai);
      return start >= 0 && end >= 0 && wibInfo.minutes >= start && wibInfo.minutes <= end;
    }) ??
    sesiList.find((s) => {
      const start = parseTimeToMinutes(s.jamMulai);
      return start > wibInfo.minutes;
    }) ??
    sesiList[0] ??
    null;

  // Deteksi jadwal mengajar pengajar yang login (User SIAKAD)
  let teacherAutoSelect: {
    programId: string;
    programNama: string;
    kelasId: string;
    kelasNama: string;
    sesiId: string;
    sesiNama: string;
    jamMulai: string;
    jamSelesai: string;
    mapelNama: string | null;
    hari: string;
    matchType: "CURRENT_SESSION" | "UPCOMING_SESSION" | "RECENT_SESSION" | "OTHER_DAY";
  } | null = null;

  let teacherSchedulesToday: Array<{
    jadwalId: string;
    programId: string;
    programNama: string;
    kelasId: string;
    kelasNama: string;
    sesiId: string;
    sesiNama: string;
    nomorSesi: number;
    jamMulai: string;
    jamSelesai: string;
    mapelNama: string | null;
    isNow: boolean;
  }> = [];

  if (linkedPengajar) {
    const allTeacherSchedules = await prisma.roadshowJadwal.findMany({
      where: { eventId, pengajarId: linkedPengajar.id },
      include: {
        kelas: {
          include: { program: { select: { id: true, namaIndo: true } } },
        },
        sesi: true,
        mapel: { select: { namaIndo: true } },
      },
      orderBy: [{ sesi: { nomorSesi: "asc" } }],
    });

    const todaySlots = allTeacherSchedules.filter((j) => j.hari === effectiveHari);

    teacherSchedulesToday = todaySlots.map((j) => {
      const start = parseTimeToMinutes(j.sesi.jamMulai);
      const end = parseTimeToMinutes(j.sesi.jamSelesai);
      const isNow =
        effectiveDate === wibInfo.date &&
        start >= 0 &&
        end >= 0 &&
        wibInfo.minutes >= start &&
        wibInfo.minutes <= end;
      return {
        jadwalId: j.id,
        programId: j.kelas.program.id,
        programNama: j.kelas.program.namaIndo,
        kelasId: j.kelasId,
        kelasNama: j.kelas.nama,
        sesiId: j.sesiId,
        sesiNama: j.sesi.nama,
        nomorSesi: j.sesi.nomorSesi,
        jamMulai: j.sesi.jamMulai,
        jamSelesai: j.sesi.jamSelesai,
        mapelNama:
          sesiMapelLookup.get(`${j.kelasId}__${j.sesiId}`) ?? j.mapel?.namaIndo ?? null,
        isNow,
      };
    });

    if (todaySlots.length > 0) {
      // 1. Tepat pada jam sesi saat ini
      const exact = todaySlots.find((j) => {
        const start = parseTimeToMinutes(j.sesi.jamMulai);
        const end = parseTimeToMinutes(j.sesi.jamSelesai);
        return start >= 0 && end >= 0 && wibInfo.minutes >= start && wibInfo.minutes <= end;
      });
      // 2. Sesi terdekat yang akan datang hari ini
      const upcoming = todaySlots.find((j) => {
        const start = parseTimeToMinutes(j.sesi.jamMulai);
        return start > wibInfo.minutes;
      });
      // 3. Sesi terakhir yang sudah lewat hari ini
      const recent = todaySlots[todaySlots.length - 1];

      const chosen = exact ?? upcoming ?? recent;
      const matchType = exact
        ? "CURRENT_SESSION"
        : upcoming
          ? "UPCOMING_SESSION"
          : "RECENT_SESSION";

      teacherAutoSelect = {
        programId: chosen.kelas.program.id,
        programNama: chosen.kelas.program.namaIndo,
        kelasId: chosen.kelasId,
        kelasNama: chosen.kelas.nama,
        sesiId: chosen.sesiId,
        sesiNama: chosen.sesi.nama,
        jamMulai: chosen.sesi.jamMulai,
        jamSelesai: chosen.sesi.jamSelesai,
        mapelNama: chosen.mapel?.namaIndo ?? null,
        hari: chosen.hari,
        matchType,
      };
    } else if (allTeacherSchedules.length > 0) {
      const chosen = allTeacherSchedules[0];
      teacherAutoSelect = {
        programId: chosen.kelas.program.id,
        programNama: chosen.kelas.program.namaIndo,
        kelasId: chosen.kelasId,
        kelasNama: chosen.kelas.nama,
        sesiId: chosen.sesiId,
        sesiNama: chosen.sesi.nama,
        jamMulai: chosen.sesi.jamMulai,
        jamSelesai: chosen.sesi.jamSelesai,
        mapelNama: chosen.mapel?.namaIndo ?? null,
        hari: chosen.hari,
        matchType: "OTHER_DAY",
      };
    }
  }

  if (!kelasId || !sesiId || !tanggal) {
    return NextResponse.json({
      programs,
      kelasList,
      sesiList,
      wibInfo,
      currentActiveSesiId: currentActiveSesi?.id ?? null,
      teacherProfile: linkedPengajar,
      teacherAutoSelect,
      teacherSchedulesToday,
      detail: null,
    });
  }

  const hari = dateToHari(tanggal);

  const [santriList, scheduledJadwal, existingSesi] = await Promise.all([
    prisma.roadshowSantri.findMany({
      where: { eventId, kelasId },
      orderBy: { nama: "asc" },
    }),
    prisma.roadshowJadwal.findMany({
      where: { kelasId, sesiId, hari },
      include: { pengajar: true, mapel: true },
    }),
    prisma.roadshowAbsenSesi.findUnique({
      where: { kelasId_sesiId_tanggal: { kelasId, sesiId, tanggal } },
      include: {
        absenSantri: true,
      },
    }),
  ]);

  const santriStatusMap = new Map(
    (existingSesi?.absenSantri ?? []).map((a) => [a.santriId, a])
  );

  return NextResponse.json({
    programs,
    kelasList,
    sesiList,
    wibInfo,
    currentActiveSesiId: currentActiveSesi?.id ?? null,
    teacherProfile: linkedPengajar,
    teacherAutoSelect,
    teacherSchedulesToday,
    detail: {
      hari,
      alreadySaved: Boolean(existingSesi),
      catatan: existingSesi?.catatan ?? "",
      updatedAt: existingSesi?.updatedAt ?? null,
      sesiMapelNama: sesiMapelLookup.get(`${kelasId}__${sesiId}`) ?? scheduledJadwal[0]?.mapel?.namaIndo ?? null,
      jadwalInfo: scheduledJadwal.map((j) => ({
        pengajarNama: j.pengajar.nama,
        mapelNama:
          sesiMapelLookup.get(`${kelasId}__${sesiId}`) ?? j.mapel?.namaIndo ?? null,
      })),
      santriRows: santriList.map((s) => {
        const rec = santriStatusMap.get(s.id);
        return {
          santriId: s.id,
          nama: s.nama,
          gender: s.gender,
          // Default NULL (tombol Hadir TIDAK tertekan) saat belum disimpan
          status: rec?.status ?? null,
          keterangan: rec?.keterangan ?? "",
        };
      }),
    },
  });
}

// Simpan absensi santri saja (manual, TANPA auto-submit, TANPA absen pengajar).
export async function POST(req: Request) {
  const auth = await getRoadshowSession(["roadshow_edit", "roadshow_absensi"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const eventId = String(body.eventId ?? "");
    const kelasId = String(body.kelasId ?? "");
    const sesiId = String(body.sesiId ?? "");
    const tanggal = String(body.tanggal ?? "");
    const catatan = body.catatan ? String(body.catatan).trim() : null;
    const santriRows = Array.isArray(body.santriRows)
      ? (body.santriRows as Array<{
          santriId: string;
          status: string | null;
          keterangan?: string;
        }>)
      : [];

    if (!eventId || !kelasId || !sesiId || !tanggal) {
      return NextResponse.json(
        { error: "eventId, kelasId, sesiId, dan tanggal wajib diisi." },
        { status: 400 }
      );
    }

    const VALID_SANTRI = new Set(["HADIR", "SAKIT", "IZIN", "ALPHA"]);
    const selectedRows = santriRows.filter(
      (r) => r.santriId && r.status && VALID_SANTRI.has(r.status)
    );

    if (selectedRows.length === 0) {
      return NextResponse.json(
        { error: "Pilih status kehadiran minimal 1 santri sebelum menyimpan." },
        { status: 400 }
      );
    }

    const absenSesi = await prisma.$transaction(async (tx) => {
      const header = await tx.roadshowAbsenSesi.upsert({
        where: { kelasId_sesiId_tanggal: { kelasId, sesiId, tanggal } },
        update: { catatan, updatedById: auth.session.userId },
        create: {
          eventId,
          kelasId,
          sesiId,
          tanggal,
          catatan,
          updatedById: auth.session.userId,
        },
      });

      await tx.roadshowAbsenSantri.deleteMany({ where: { absenSesiId: header.id } });
      await tx.roadshowAbsenSantri.createMany({
        data: selectedRows.map((r) => ({
          absenSesiId: header.id,
          santriId: r.santriId,
          status: r.status as string,
          keterangan: r.keterangan?.trim() || null,
        })),
        skipDuplicates: true,
      });

      return header;
    });

    return NextResponse.json({
      ok: true,
      id: absenSesi.id,
      savedCount: selectedRows.length,
    });
  } catch (error) {
    console.error("Save roadshow absensi error:", error);
    return NextResponse.json({ error: "Gagal menyimpan absensi." }, { status: 500 });
  }
}
