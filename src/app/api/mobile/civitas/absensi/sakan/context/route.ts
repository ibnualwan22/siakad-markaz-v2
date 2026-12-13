export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { checkPermission, hasAnyPermission } from "@/lib/permission";
import { getMasterSantriList } from "@/lib/santri-api";
import { getTodayWibString } from "@/lib/absensi";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const canAccess = await hasAnyPermission("absen_sakan", "absen_sakan_edit");
    if (!canAccess) {
      return NextResponse.json(
        { error: "Anda tidak memiliki izin mengakses Absen Sakan." },
        { status: 403 }
      );
    }

    const [masterSantri, canEditPerm] = await Promise.all([
      getMasterSantriList(),
      checkPermission("absen_sakan_edit"),
    ]);

    const sakanSet = new Set<string>();
    masterSantri.forEach((s) => {
      if (s.sakan && s.sakan !== "-") sakanSet.add(s.sakan);
    });
    const sakanList = Array.from(sakanSet).sort();

    return NextResponse.json({
      today: getTodayWibString(),
      isAdmin: session.role === "ADMIN",
      defaultSakan: session.sakan || null,
      lockSakan: session.role !== "ADMIN" && Boolean(session.sakan),
      sakanList,
      canEdit: session.role === "ADMIN" || canEditPerm,
    });
  } catch (error) {
    console.error("Error GET /api/mobile/civitas/absensi/sakan/context:", error);
    return NextResponse.json(
      { error: "Gagal memuat konteks Absen Sakan" },
      { status: 500 }
    );
  }
}
