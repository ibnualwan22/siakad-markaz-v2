export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { checkPermission, hasAnyPermission } from "@/lib/permission";
import { getActiveRiwayatListForAbsen, getTodayWibString } from "@/lib/absensi";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const [canHarian, canHarianEdit, canTabirot, canTabirotEdit] =
      await Promise.all([
        hasAnyPermission("perizinan_harian", "perizinan_harian_edit"),
        checkPermission("perizinan_harian_edit"),
        hasAnyPermission("perizinan_tabirot", "perizinan_tabirot_edit"),
        checkPermission("perizinan_tabirot_edit"),
      ]);

    const isAdmin = session.role === "ADMIN";
    if (!isAdmin && !canHarian && !canTabirot) {
      return NextResponse.json(
        { error: "Anda tidak memiliki izin mengakses Perizinan Harian." },
        { status: 403 }
      );
    }

    const activeSantri = await getActiveRiwayatListForAbsen("ALL");
    const santriOptions = activeSantri
      .filter((s) => !s.isCheckedOut)
      .map((s) => ({
        riwayatId: s.riwayatId,
        santriId: s.santriId,
        nama: s.nama,
        kelasNama: s.kelasNama || "-",
        sakan: s.sakan && s.sakan !== "-" ? s.sakan : "-",
        kamar: s.kamar && s.kamar !== "-" ? s.kamar : null,
      }))
      .sort((a, b) => a.nama.localeCompare(b.nama));

    return NextResponse.json({
      today: getTodayWibString(),
      canHarian: isAdmin || canHarian,
      canHarianEdit: isAdmin || canHarianEdit,
      canTabirot: isAdmin || canTabirot,
      canTabirotEdit: isAdmin || canTabirotEdit,
      santriOptions,
    });
  } catch (error) {
    console.error("Error GET /api/mobile/civitas/perizinan/context:", error);
    return NextResponse.json(
      { error: "Gagal memuat konteks Perizinan Harian" },
      { status: 500 }
    );
  }
}
