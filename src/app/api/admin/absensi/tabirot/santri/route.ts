import { NextResponse } from "next/server";
import { getActiveRiwayatListForAbsen } from "@/lib/absensi";
import { getSession } from "@/lib/auth";
import { hasAnyPermission } from "@/lib/permission";

/**
 * Mengembalikan daftar santri aktif lintas semua Sakan untuk pencarian
 * penambahan anggota kelompok absensi Ta'birot.
 */
export async function GET(request: Request) {
  try {
    const session = await getSession();
    const hasAccess = await hasAnyPermission("absen_tabirot_edit", "absen_tabirot");
    if (!session || !hasAccess) {
      return NextResponse.json({ error: "Akses ditolak" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const query = (searchParams.get("q") || "").trim().toLowerCase();

    const activeSantriList = await getActiveRiwayatListForAbsen();
    const santriList = (query
      ? activeSantriList.filter(
          (s) =>
            s.nama.toLowerCase().includes(query) ||
            s.santriId.toLowerCase().includes(query)
        )
      : activeSantriList
    ).sort((a, b) => a.nama.localeCompare(b.nama, "id"));

    return NextResponse.json({ success: true, santriList });
  } catch (error) {
    console.error("Error searching santri for tabirot:", error);
    return NextResponse.json(
      { error: "Gagal mengambil daftar santri" },
      { status: 500 }
    );
  }
}
