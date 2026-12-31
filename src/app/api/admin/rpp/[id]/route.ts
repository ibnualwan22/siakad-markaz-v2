import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";

export async function PUT(req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  const hasPermission = await checkPermission("rpp_edit");
  if (!session || !hasPermission) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const { id } = await context.params;
    const body = await req.json();
    const { namaFile, driveFileId, mimeType, programId, mapelId, mapelLabel, catatan } = body;
    if (!namaFile || !driveFileId || !programId) {
      return NextResponse.json({ error: "Nama file, Drive file ID, dan program wajib diisi" }, { status: 400 });
    }
    const file = await prisma.rppFile.update({
      where: { id },
      data: {
        namaFile,
        driveFileId,
        ...(mimeType ? { mimeType } : {}),
        programId,
        mapelId: mapelId || null,
        mapelLabel: mapelLabel || "",
        catatan: catatan || null,
      },
    });
    return NextResponse.json(file);
  } catch {
    return NextResponse.json({ error: "Gagal memperbarui RPP" }, { status: 500 });
  }
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  const hasPermission = await checkPermission("rpp_edit");
  if (!session || !hasPermission) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const { id } = await context.params;
    await prisma.rppFile.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Gagal menghapus RPP" }, { status: 500 });
  }
}
