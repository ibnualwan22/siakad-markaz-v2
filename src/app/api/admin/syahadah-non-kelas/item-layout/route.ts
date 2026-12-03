import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { hasAnyPermission } from "@/lib/permission";
import { nonKelasItemOverrideKey } from "@/lib/syahadah-non-kelas";

export const dynamic = "force-dynamic";

async function isAuthorized() {
  const session = await getSession();
  if (!session) return false;
  return hasAnyPermission(
    "syahadah_non_kelas",
    "syahadah_non_kelas_edit",
    "data_syahadah",
    "layout_syahadah",
    "nadi_hufadz",
    "lajnah_syahadah",
    "osim_syahadah",
    "tadrib_funun",
    "martabah_ula",
  );
}

/**
 * PUT /api/admin/syahadah-non-kelas/item-layout
 * Simpan override posisi/ukuran field khusus 1 penerima syahadah non-kelas
 * tanpa mengubah template kategorinya.
 */
export async function PUT(request: Request) {
  if (!(await isAuthorized())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const itemId = String(body.itemId || "").trim();
    const fieldPositions = body.fieldPositions;
    const offsetX =
      body.offsetX !== undefined ? Number(body.offsetX) || 0 : undefined;
    const offsetY =
      body.offsetY !== undefined ? Number(body.offsetY) || 0 : undefined;

    if (!itemId) {
      return NextResponse.json(
        { error: "itemId wajib diisi" },
        { status: 400 },
      );
    }
    if (!fieldPositions || typeof fieldPositions !== "object") {
      return NextResponse.json(
        { error: "fieldPositions tidak valid" },
        { status: 400 },
      );
    }

    const programKey = nonKelasItemOverrideKey(itemId);
    const saved = await prisma.templateCetak.upsert({
      where: { programKey },
      update: {
        fieldPositions: { ...fieldPositions, units: "pct" },
        ...(offsetX !== undefined ? { offsetX } : {}),
        ...(offsetY !== undefined ? { offsetY } : {}),
      },
      create: {
        programKey,
        nama: `Override Syahadah Non-Kelas (${itemId})`,
        backgroundUrl: null,
        backgroundId: null,
        fieldPositions: { ...fieldPositions, units: "pct" },
        isActive: true,
        locked: false,
        offsetX: offsetX ?? 0,
        offsetY: offsetY ?? 0,
      },
    });

    return NextResponse.json({
      ok: true,
      programKey: saved.programKey,
      fieldPositions: saved.fieldPositions,
      offsetX: saved.offsetX,
      offsetY: saved.offsetY,
    });
  } catch (err) {
    console.error("Gagal menyimpan override layout non-kelas:", err);
    return NextResponse.json(
      { error: "Gagal menyimpan layout santri" },
      { status: 500 },
    );
  }
}

/**
 * DELETE /api/admin/syahadah-non-kelas/item-layout?itemId=...
 * Hapus override khusus 1 penerima agar kembali ke template kategori.
 */
export async function DELETE(request: Request) {
  if (!(await isAuthorized())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const itemId = (searchParams.get("itemId") || "").trim();
    if (!itemId) {
      return NextResponse.json(
        { error: "itemId wajib diisi" },
        { status: 400 },
      );
    }

    const programKey = nonKelasItemOverrideKey(itemId);
    await prisma.templateCetak.deleteMany({
      where: { programKey },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Gagal mereset override layout non-kelas:", err);
    return NextResponse.json(
      { error: "Gagal mereset layout santri" },
      { status: 500 },
    );
  }
}
