import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";
import { getTodayWibString } from "@/lib/absensi";
import { sendTaftisWaReport } from "@/lib/taftis";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await getSession();
  const hasEdit = await checkPermission("taftis_edit");

  if (!session || (session.role !== "ADMIN" && !hasEdit)) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin mengirim laporan WA Taftis" },
      { status: 403 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const reqTanggal = typeof body?.tanggal === "string" ? body.tanggal : null;
    const tanggalStr =
      reqTanggal && /^\d{4}-\d{2}-\d{2}$/.test(reqTanggal)
        ? reqTanggal
        : getTodayWibString();

    const forceResend = Boolean(body?.forceResend);
    const allowEmptyManual = Boolean(body?.allowEmptyManual);

    const result = await sendTaftisWaReport({
      tanggalStr,
      triggerType: "MANUAL",
      sentById: session.userId,
      sentByNama: session.nama || session.username || "Admin",
      forceResend,
      allowEmptyManual,
    });

    if (!result.success) {
      const status = result.alreadySent ? 409 : result.reason === "empty" ? 400 : 502;
      return NextResponse.json(result, { status });
    }

    return NextResponse.json(result);
  } catch (error: unknown) {
    console.error("Error POST /api/admin/taftis/send-wa:", error);
    const msg = error instanceof Error ? error.message : "Gagal mengirim laporan WA Taftis";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
