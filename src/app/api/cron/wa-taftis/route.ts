import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getTodayWibString, parseWibDateString } from "@/lib/absensi";
import { sendTaftisWaReport } from "@/lib/taftis";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function getCurrentWibHourMinute(): { hour: number; minute: number } {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(new Date());
  const hour = parseInt(parts.find((p) => p.type === "hour")?.value || "0", 10);
  const minute = parseInt(parts.find((p) => p.type === "minute")?.value || "0", 10);
  return { hour, minute };
}

/**
 * Cron otomatis pengiriman laporan Taftis harian setiap pukul 10:00 WIB.
 *
 * Jadwal cron disarankan (VPS / crontab):
 *   0 10 * * * curl -s "https://siakad.markazarabiyah.site/api/cron/wa-taftis?secret=$CRON_SECRET"
 *   (atau dalam UTC: `0 3 * * *`)
 *
 * Jaminan keamanan & idempotensi:
 * 1. Hanya jalan pada pukul >= 10:00 WIB (kecuali ?force=1 untuk pengujian).
 * 2. Otomatis skip jika hari ini adalah Hari Libur penuh (isSemuaSesi: true).
 * 3. Otomatis skip jika hari ini SUDAH pernah dikirim (baik MANUAL oleh petugas
 *    maupun AUTO sebelumnya) — maksimal 1x per hari untuk otomatisasi.
 * 4. Menggunakan WA Session ID 2 (WA_SESSION_ID2) ke Grup Koordinasi (WA_GROUP_ID).
 */
export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const secret =
    searchParams.get("secret") || request.headers.get("x-cron-secret");
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret || secret !== cronSecret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const force = searchParams.get("force") === "1";
    const { hour, minute } = getCurrentWibHourMinute();

    if (!force && hour < 10) {
      return NextResponse.json({
        success: true,
        skipped: true,
        reason: "before_schedule",
        message: `Belum pukul 10:00 WIB (saat ini ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")} WIB).`,
      });
    }

    const reqTanggal = searchParams.get("tanggal");
    const tanggalStr =
      reqTanggal && /^\d{4}-\d{2}-\d{2}$/.test(reqTanggal)
        ? reqTanggal
        : getTodayWibString();

    const parsedDate = parseWibDateString(tanggalStr);

    // Lewati otomatis jika hari libur penuh (kecuali ?force=1)
    if (!force) {
      const hariLibur = await prisma.hariLibur.findUnique({
        where: { tanggal: parsedDate },
        select: { nama: true, isSemuaSesi: true },
      });
      if (hariLibur?.isSemuaSesi) {
        return NextResponse.json({
          success: true,
          skipped: true,
          reason: "holiday",
          message: `Hari libur (${hariLibur.nama}), pengiriman otomatis Taftis dilewati.`,
        });
      }
    }

    const result = await sendTaftisWaReport({
      tanggalStr,
      triggerType: "AUTO",
      sentByNama: "Otomatis (10:00 WIB)",
    });

    if (!result.success) {
      return NextResponse.json(result, { status: 502 });
    }

    return NextResponse.json({
      ...result,
      tanggal: tanggalStr,
      wibTime: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    });
  } catch (error: unknown) {
    console.error("Error GET /api/cron/wa-taftis:", error);
    const msg = error instanceof Error ? error.message : "Gagal menjalankan cron WA Taftis";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
