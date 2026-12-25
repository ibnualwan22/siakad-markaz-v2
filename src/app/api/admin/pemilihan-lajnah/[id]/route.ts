import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";
import prisma from "@/lib/prisma";
import { hasilRahasia, kunciSesiPemilihan, parseRencanaTutup, PemilihanLajnahError, tutupPemilihanKedaluwarsa, waktuHasilTerbuka, waktuPemilihanHabis } from "@/lib/pemilihan-lajnah";

export const dynamic = "force-dynamic";

const PERMISSION = "lajnah_manage";

async function authorize() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await checkPermission(PERMISSION))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return null;
}

// GET /api/admin/pemilihan-lajnah/[id] — detail sesi + paslon + hasil.
// Perolehan per paslon bernilai null sampai pengumuman di layar acara selesai.
// Hanya layar acara (?untuk=layar) yang menerimanya lebih dulu, untuk mengirim
// surat ke kotak yang benar dan memutar pengumuman.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await authorize();
  if (denied) return denied;
  try {
    const { id } = await params;
    await tutupPemilihanKedaluwarsa(prisma, id);
    const sesi = await prisma.sesiPemilihanLajnah.findUnique({
      where: { id },
      include: {
        paslonList: {
          orderBy: { nomorUrut: "asc" },
          include: {
            santri1: { select: { id: true, nama: true } },
            santri2: { select: { id: true, nama: true } },
            _count: { select: { suaraList: true } },
          },
        },
      },
    });
    if (!sesi) return NextResponse.json({ error: "Sesi tidak ditemukan" }, { status: 404 });
    const now = new Date();
    const totalSuara = sesi.paslonList.reduce((total, p) => total + p._count.suaraList, 0);
    const hasilTerbukaAt = waktuHasilTerbuka(sesi, sesi.paslonList.length, totalSuara);
    const tahan = new URL(req.url).searchParams.get("untuk") !== "layar"
      && hasilRahasia(sesi.status, hasilTerbukaAt, now);
    return NextResponse.json({
      ...sesi,
      paslonList: tahan ? sesi.paslonList.map((p) => ({ ...p, _count: { suaraList: null } })) : sesi.paslonList,
      totalSuara,
      hasilTerbukaAt,
      serverNow: now.toISOString(),
    }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Gagal memuat sesi" }, { status: 500 });
  }
}

// PUT — ubah judul / rencana tutup (tidak bisa saat TUTUP)
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await authorize();
  if (denied) return denied;
  try {
    const { id } = await params;
    await tutupPemilihanKedaluwarsa(prisma, id);
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Data sesi tidak valid" }, { status: 400 });
    }
    const updated = await prisma.$transaction(async (tx) => {
      const sesi = await kunciSesiPemilihan(tx, id);
      if (!sesi) throw new PemilihanLajnahError("Sesi tidak ditemukan", 404);
      if (sesi.status === "TUTUP") {
        throw new PemilihanLajnahError("Sesi yang sudah ditutup tidak bisa diubah", 400);
      }
      // The deadline may have elapsed while this request waited for a vote's
      // lock. Do not let a late edit extend an already finished session.
      if (waktuPemilihanHabis(sesi)) return null;
      return tx.sesiPemilihanLajnah.update({
        where: { id },
        data: {
          ...(typeof body.judul === "string" && body.judul.trim() ? { judul: body.judul.trim() } : {}),
          ...("rencanaTutupAt" in body ? { rencanaTutupAt: parseRencanaTutup(body.rencanaTutupAt) } : {}),
        },
      });
    }, { isolationLevel: "ReadCommitted" });
    if (!updated) {
      await tutupPemilihanKedaluwarsa(prisma, id);
      return NextResponse.json({ error: "Waktu pemilihan sudah habis" }, { status: 400 });
    }
    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Gagal mengubah sesi" },
      { status: error instanceof PemilihanLajnahError ? error.status : 500 },
    );
  }
}

// DELETE — hapus sesi (hanya DRAFT)
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await authorize();
  if (denied) return denied;
  try {
    const { id } = await params;
    const sesi = await prisma.sesiPemilihanLajnah.findUnique({ where: { id } });
    if (!sesi) return NextResponse.json({ error: "Sesi tidak ditemukan" }, { status: 404 });
    // Semua status boleh dihapus (DRAFT/BUKA/TUTUP); paslon & suara ikut terhapus via onDelete: Cascade.
    // Konfirmasi tegas dilakukan di UI karena data suara yang terhapus tidak bisa dikembalikan.
    await prisma.sesiPemilihanLajnah.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Gagal menghapus sesi" }, { status: 500 });
  }
}
