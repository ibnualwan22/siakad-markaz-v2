export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { hasAnyPermission } from "@/lib/permission";
import { getActiveDufahName, getTodayWibString } from "@/lib/absensi";

function isoDateOnly(d: Date): string {
  return d.toISOString().split("T")[0];
}

function sesiRank(s: string): number {
  if (s === "SESI_TAQWIM") return 0;
  const n = parseInt(s.replace("SESI_", ""), 10);
  return Number.isNaN(n) ? 999 : n;
}

/**
 * Hitung rentang tanggal Duf'ah aktif:
 * 1. Prioritas utama: tanggal usbu1..usbu3 pada record Dufah aktif di DB.
 * 2. Fallback: aturan periode Duf'ah tanggal 7 s/d tanggal 6 bulan berikutnya.
 */
function resolveDufahBounds(
  dufah: {
    usbu1StartDate: Date | null;
    usbu1EndDate: Date | null;
    usbu2StartDate: Date | null;
    usbu2EndDate: Date | null;
    usbu3StartDate: Date | null;
    usbu3EndDate: Date | null;
  } | null,
  todayStr: string
): { start: string; end: string } {
  if (dufah) {
    const starts = [dufah.usbu1StartDate, dufah.usbu2StartDate, dufah.usbu3StartDate]
      .filter((d): d is Date => Boolean(d))
      .map(isoDateOnly)
      .sort();
    const ends = [dufah.usbu1EndDate, dufah.usbu2EndDate, dufah.usbu3EndDate]
      .filter((d): d is Date => Boolean(d))
      .map(isoDateOnly)
      .sort();
    if (starts.length > 0 && ends.length > 0) {
      return { start: starts[0], end: ends[ends.length - 1] };
    }
  }

  // Fallback rentang 7 -> 6 bulan berikutnya berbasis tanggal WIB hari ini
  const [y, m, d] = todayStr.split("-").map(Number);
  const startDt =
    d >= 7 ? new Date(Date.UTC(y, m - 1, 7)) : new Date(Date.UTC(y, m - 2, 7));
  const endDt =
    d >= 7 ? new Date(Date.UTC(y, m, 6)) : new Date(Date.UTC(y, m - 1, 6));
  return { start: isoDateOnly(startDt), end: isoDateOnly(endDt) };
}

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.role !== "ADMIN") {
      const canView = await hasAnyPermission(
        "rekap_pengajar",
        "rekap_pengajar_edit"
      );
      if (!canView) {
        return NextResponse.json(
          { error: "Anda tidak memiliki izin mengakses Rekap Pengajar." },
          { status: 403 }
        );
      }
    }

    const todayStr = getTodayWibString();
    const activeDufahName = await getActiveDufahName();
    const activeDufah = activeDufahName
      ? await prisma.dufah.findUnique({ where: { nama: activeDufahName } })
      : null;

    const { start: dufahStart, end: dufahEnd } = resolveDufahBounds(
      activeDufah,
      todayStr
    );

    const { searchParams } = new URL(request.url);
    const reqDari = searchParams.get("dari");
    const reqSampai = searchParams.get("sampai");

    // Kunci rentang strictly di dalam periode Duf'ah aktif agar tidak tercampur duf'ah sebelumnya
    let dari = reqDari && /^\d{4}-\d{2}-\d{2}$/.test(reqDari) ? reqDari : dufahStart;
    let sampai =
      reqSampai && /^\d{4}-\d{2}-\d{2}$/.test(reqSampai)
        ? reqSampai
        : todayStr < dufahEnd
        ? todayStr
        : dufahEnd;

    if (dari < dufahStart) dari = dufahStart;
    if (dari > dufahEnd) dari = dufahEnd;
    if (sampai > dufahEnd) sampai = dufahEnd;
    if (sampai < dufahStart) sampai = dufahStart;
    if (dari > sampai) dari = sampai;

    // HANYA ambil absensi milik pengajar yang sedang login (tanpa pengajar lain & tanpa ALPHA)
    const [records, pengajarSesiProgramList, sesiTaqwimAktif, tanggalTaqwimList] =
      await Promise.all([
        prisma.absenPengajar.findMany({
          where: {
            userId: session.userId,
            tanggal: {
              gte: new Date(`${dari}T00:00:00Z`),
              lte: new Date(`${sampai}T23:59:59Z`),
            },
          },
          include: {
            user: { select: { id: true, nama: true, username: true, kelasId: true } },
            kelas: {
              select: {
                id: true,
                nama: true,
                program: { select: { id: true, nama_indo: true, kategori: true } },
              },
            },
            pengajarDigantikan: { select: { id: true, nama: true } },
            beritaAcara: true,
          },
        }),
        prisma.pengajarSesiProgram.findMany({
          where: { userId: session.userId },
          include: { program: { select: { id: true, nama_indo: true } } },
        }),
        prisma.sesiTaqwim.findFirst({ where: { isActive: true }, select: { id: true } }),
        prisma.tanggalTaqwim.findMany({ select: { tanggal: true } }),
      ]);

    const taqwimDateSet = sesiTaqwimAktif
      ? new Set(tanggalTaqwimList.map((t) => isoDateOnly(t.tanggal)))
      : new Set<string>();

    const formatted = records.map((r) => {
      const isProgramLevel = pengajarSesiProgramList.some(
        (psp) =>
          psp.userId === r.userId &&
          psp.programId === r.kelas.program?.id &&
          psp.sesi === r.sesi
      );
      const tglStr = isoDateOnly(r.tanggal);
      const isHufadzRecord = (r.kelas.program as any)?.kategori === "HUFADZ";
      const isTaqwimRecord =
        !isHufadzRecord && r.sesi === "SESI_1" && taqwimDateSet.has(tglStr);
      const isWaliKelas =
        Boolean((r.user as any).kelasId) && (r.user as any).kelasId === r.kelasId;

      return {
        id: r.id,
        pengajar: r.user.nama,
        kelas: isProgramLevel
          ? `Program ${r.kelas.program?.nama_indo}`
          : r.kelas.nama,
        tanggal: tglStr,
        sesi: isTaqwimRecord ? "SESI_TAQWIM" : r.sesi,
        isTaqwim: isTaqwimRecord,
        isWaliKelas,
        materi: r.materi || "-",
        waktuMulai: r.waktuMulai,
        waktuSelesai: r.waktuSelesai,
        status: "HADIR",
        isBadal: r.isBadal,
        isAsisten: r.isAsisten,
        pengajarDigantikan: r.pengajarDigantikan?.nama || null,
        atribut: {
          nametag: r.atributNametag,
          kopiah: r.atributKopiah,
          bros: r.atributBros,
        },
        kecerdasan: r.kecerdasan || null,
        terlambatMenit: r.terlambatMenit ?? 0,
        beritaAcara: r.beritaAcara
          ? {
              id: r.beritaAcara.id,
              konfirmasiHadir: r.beritaAcara.konfirmasiHadir,
              catatan: r.beritaAcara.catatan,
            }
          : null,
      };
    });

    // Urutkan terbaru ke terlama
    formatted.sort((a, b) => {
      if (a.tanggal !== b.tanggal) return b.tanggal.localeCompare(a.tanggal);
      return sesiRank(b.sesi) - sesiRank(a.sesi);
    });

    return NextResponse.json({
      activeDufah: activeDufahName || "Periode Aktif",
      dufahStart,
      dufahEnd,
      dari,
      sampai,
      records: formatted,
    });
  } catch (error) {
    console.error("Error GET /api/mobile/civitas/rekap-pengajar:", error);
    return NextResponse.json(
      { error: "Gagal memuat rekap pengajar" },
      { status: 500 }
    );
  }
}
