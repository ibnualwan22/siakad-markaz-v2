import prisma from "@/lib/prisma";
import { parseWibDateString } from "@/lib/absensi";
import { formatTanggalWa, sendWhatsAppMessage } from "@/lib/whatsapp";

export interface TaftisReportItem {
  santriNama: string;
  santriKelas: string | null;
  santriSakan: string | null;
  pelanggaran: string;
  fotoUrl?: string | null;
}

/**
 * Format pesan WhatsApp laporan harian Taftis Kerapian Atribut Santri.
 */
export function formatTaftisWaReport(
  tanggalStr: string,
  items: TaftisReportItem[]
): string {
  const lines: string[] = [
    "📋 *LAPORAN TAFTIS KERAPIAN ATRIBUT SANTRI*",
    formatTanggalWa(tanggalStr),
  ];

  if (items.length === 0) {
    lines.push("");
    lines.push("Alhamdulillah, tidak ada mukholif atribut hari ini (Nihil).");
    lines.push("");
    lines.push("_Dikirim oleh Sistem Taftis SIAKAD Markaz Arabiyah._");
    return lines.join("\n");
  }

  lines.push(`Total Mukholif: *${items.length} santri*`);
  lines.push("");

  items.forEach((item, idx) => {
    lines.push(`${idx + 1}. *${item.santriNama}*`);
    lines.push(`   • Kelas: ${item.santriKelas || "-"}`);
    lines.push(`   • Sakan: ${item.santriSakan || "-"}`);
    lines.push(`   • Pelanggaran: ${item.pelanggaran}`);
    if (item.fotoUrl) {
      lines.push(`   • Foto: ${item.fotoUrl}`);
    }
  });

  lines.push("");
  lines.push("_Dikirim oleh Sistem Taftis SIAKAD Markaz Arabiyah._");
  return lines.join("\n");
}

export interface SendTaftisWaResult {
  success: boolean;
  skipped?: boolean;
  alreadySent?: boolean;
  reason?: string;
  message?: string;
  error?: string;
  jumlahData?: number;
  waLog?: {
    id: string;
    tanggal: Date;
    triggerType: string;
    sentByNama: string | null;
    jumlahData: number;
    sendCount: number;
    sentAt: Date;
    lastSentAt: Date;
  } | null;
}

/**
 * Mengirim laporan Taftis harian ke Grup Koordinasi (WA_GROUP_ID)
 * menggunakan WA Session ID 2 (WA_SESSION_ID2).
 *
 * Aturan idempotensi:
 * - Untuk `triggerType === "AUTO"` (cron jam 10:00 WIB):
 *   Hanya mengirim maksimal 1x per hari. Bila sudah pernah dikirim MANUAL
 *   maupun AUTO di tanggal tersebut, otomatis dilewati (skipped).
 * - Untuk `triggerType === "MANUAL"`:
 *   Bila sudah pernah dikirim hari itu dan `forceResend !== true`, kembalikan
 *   `alreadySent: true` agar UI menampilkan konfirmasi kirim ulang.
 */
export async function sendTaftisWaReport(params: {
  tanggalStr: string;
  triggerType: "MANUAL" | "AUTO";
  sentById?: string | null;
  sentByNama?: string | null;
  forceResend?: boolean;
  allowEmptyManual?: boolean;
}): Promise<SendTaftisWaResult> {
  const {
    tanggalStr,
    triggerType,
    sentById = null,
    sentByNama = null,
    forceResend = false,
    allowEmptyManual = false,
  } = params;

  const groupId = process.env.WA_GROUP_ID;
  if (!groupId) {
    return {
      success: false,
      error: "WA_GROUP_ID (Grup Koordinasi) belum dikonfigurasi di server.",
    };
  }

  const sessionId2 = process.env.WA_SESSION_ID2;
  if (!sessionId2) {
    return {
      success: false,
      error: "WA_SESSION_ID2 (WA Session ID 2) belum dikonfigurasi di server.",
    };
  }

  const parsedDate = parseWibDateString(tanggalStr);

  // Cek log pengiriman hari ini
  const existingLog = await prisma.taftisWaLog.findUnique({
    where: { tanggal: parsedDate },
  });

  if (existingLog) {
    if (triggerType === "AUTO") {
      return {
        success: true,
        skipped: true,
        alreadySent: true,
        reason: "already_sent",
        message: `Laporan Taftis tanggal ${tanggalStr} sudah pernah dikirim (${existingLog.triggerType}), pengiriman otomatis dilewati.`,
        waLog: existingLog,
      };
    }

    if (!forceResend) {
      return {
        success: false,
        alreadySent: true,
        reason: "already_sent",
        error: `Laporan Taftis tanggal ${tanggalStr} sudah pernah dikirim (${existingLog.triggerType}).`,
        waLog: existingLog,
      };
    }
  }

  const entries = await prisma.taftisPelanggaran.findMany({
    where: { tanggal: parsedDate },
    orderBy: [{ santriSakan: "asc" }, { santriNama: "asc" }, { createdAt: "asc" }],
    select: {
      santriNama: true,
      santriKelas: true,
      santriSakan: true,
      pelanggaran: true,
      fotoUrl: true,
    },
  });

  if (entries.length === 0) {
    if (triggerType === "AUTO") {
      return {
        success: true,
        skipped: true,
        reason: "empty",
        message: `Tidak ada mukholif atribut pada ${tanggalStr}; pengiriman otomatis dilewati.`,
        jumlahData: 0,
      };
    }
    if (!allowEmptyManual) {
      return {
        success: false,
        reason: "empty",
        error: "Belum ada data mukholif atribut pada tanggal ini.",
        jumlahData: 0,
      };
    }
  }

  const textMessage = formatTaftisWaReport(tanggalStr, entries);

  // Kirim menggunakan WA Session ID 2 ke Grup Koordinasi (WA_GROUP_ID)
  const sendRes = await sendWhatsAppMessage(groupId, textMessage, sessionId2);

  if (!sendRes.success) {
    return {
      success: false,
      error: sendRes.detail || "Gagal mengirim pesan WA ke Grup Koordinasi.",
      jumlahData: entries.length,
    };
  }

  const now = new Date();
  const waLog = existingLog
    ? await prisma.taftisWaLog.update({
        where: { tanggal: parsedDate },
        data: {
          jumlahData: entries.length,
          sendCount: { increment: 1 },
          lastSentAt: now,
          sentById: sentById ?? existingLog.sentById,
          sentByNama: sentByNama ?? existingLog.sentByNama,
        },
      })
    : await prisma.taftisWaLog.create({
        data: {
          tanggal: parsedDate,
          triggerType,
          sentById,
          sentByNama: sentByNama || (triggerType === "AUTO" ? "Otomatis (10:00 WIB)" : null),
          jumlahData: entries.length,
          sendCount: 1,
          sentAt: now,
          lastSentAt: now,
        },
      });

  return {
    success: true,
    message: `Laporan Taftis (${entries.length} mukholif) berhasil dikirim ke Grup Koordinasi via WA Session 2.`,
    jumlahData: entries.length,
    waLog,
  };
}
