import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { hasAnyPermission } from "@/lib/permission";
import {
  offlineRiwayatKey,
  type HufadzSyahadahType,
} from "@/lib/syahadah-offline";

export const dynamic = "force-dynamic";

async function isAuthorized() {
  const session = await getSession();
  if (!session) return false;
  return hasAnyPermission("data_syahadah", "layout_syahadah");
}

/**
 * PUT /api/admin/syahadah-offline/riwayat-layout
 * Simpan override posisi/ukuran field khusus 1 santri (riwayatId) tanpa
 * mengubah template program maupun lembaga.
 */
export async function PUT(request: Request) {
  if (!(await isAuthorized())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const riwayatId = String(body.riwayatId || "").trim();
    const hufadzType: HufadzSyahadahType =
      body.hufadzType === "tahfidz" ? "tahfidz" : "program";
    const fieldPositions = body.fieldPositions;
    const offsetX =
      body.offsetX !== undefined ? Number(body.offsetX) || 0 : undefined;
    const offsetY =
      body.offsetY !== undefined ? Number(body.offsetY) || 0 : undefined;

    if (!riwayatId) {
      return NextResponse.json(
        { error: "riwayatId wajib diisi" },
        { status: 400 },
      );
    }
    if (!fieldPositions || typeof fieldPositions !== "object") {
      return NextResponse.json(
        { error: "fieldPositions tidak valid" },
        { status: 400 },
      );
    }

    const programKey = offlineRiwayatKey(riwayatId, hufadzType);
    const saved = await prisma.templateCetak.upsert({
      where: { programKey },
      update: {
        fieldPositions,
        ...(offsetX !== undefined ? { offsetX } : {}),
        ...(offsetY !== undefined ? { offsetY } : {}),
      },
      create: {
        programKey,
        nama: `Override Syahadah Offline (${riwayatId})`,
        backgroundUrl: null,
        backgroundId: null,
        fieldPositions,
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
    console.error("Gagal menyimpan override layout santri:", err);
    return NextResponse.json(
      { error: "Gagal menyimpan layout santri" },
      { status: 500 },
    );
  }
}

/**
 * DELETE /api/admin/syahadah-offline/riwayat-layout?riwayatId=...
 * Hapus override khusus santri agar kembali mengikuti template program/lembaga.
 */
export async function DELETE(request: Request) {
  if (!(await isAuthorized())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const riwayatId = (searchParams.get("riwayatId") || "").trim();
    const hufadzType: HufadzSyahadahType =
      searchParams.get("hufadzType") === "tahfidz" ? "tahfidz" : "program";
    if (!riwayatId) {
      return NextResponse.json(
        { error: "riwayatId wajib diisi" },
        { status: 400 },
      );
    }

    const programKey = offlineRiwayatKey(riwayatId, hufadzType);
    await prisma.templateCetak.deleteMany({
      where: { programKey },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Gagal menghapus override layout santri:", err);
    return NextResponse.json(
      { error: "Gagal mereset layout santri" },
      { status: 500 },
    );
  }
}
