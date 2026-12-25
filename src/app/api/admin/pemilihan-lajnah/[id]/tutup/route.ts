import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";
import prisma from "@/lib/prisma";
import { PemilihanLajnahError, tutupPemilihanLajnah } from "@/lib/pemilihan-lajnah";
import { jadwalkanBroadcast } from "@/lib/pemilihan-lajnah-hub";

const PERMISSION = "lajnah_manage";

async function authorize() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await checkPermission(PERMISSION))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return null;
}

// POST /api/admin/pemilihan-lajnah/[id]/tutup — tutup sesi & tetapkan pemenang.
// Seluruh paslon pada sesi ini otomatis menjadi AnggotaLajnah.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await authorize();
  if (denied) return denied;
  try {
    const { id } = await params;
    const { totalSuara } = await tutupPemilihanLajnah(prisma, id);
    // Dorong status TUTUP agar pengumuman langsung mulai di layar acara.
    jadwalkanBroadcast(id);
    // Pemenang sengaja tidak dikirim: hasil diumumkan lebih dulu di layar acara.
    return NextResponse.json({ success: true, totalSuara });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Gagal menutup pemilihan" },
      { status: error instanceof PemilihanLajnahError ? error.status : 500 },
    );
  }
}
