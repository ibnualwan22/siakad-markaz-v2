import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";

export async function GET() {
  const session = await getSession();
  const hasPermission = await checkPermission("rpp");
  if (!session || !hasPermission) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const files = await prisma.rppFile.findMany({
      orderBy: [{ program: { nama_indo: "asc" } }, { namaFile: "asc" }],
      include: {
        program: { select: { nama_indo: true } },
        mapel: { select: { nama_indo: true } },
        stars: { where: { userId: session.userId }, select: { id: true } },
      },
    });
    return NextResponse.json(
      files.map((f) => ({ ...f, starred: f.stars.length > 0, stars: undefined }))
    );
  } catch {
    return NextResponse.json({ error: "Gagal memuat RPP" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const session = await getSession();
  const hasPermission = await checkPermission("rpp_edit");
  if (!session || !hasPermission) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = await req.json();
    const { namaFile, driveFileId, mimeType, programId, mapelId, mapelLabel, catatan } = body;
    if (!namaFile || !driveFileId || !programId) {
      return NextResponse.json({ error: "Nama file, Drive file ID, dan program wajib diisi" }, { status: 400 });
    }
    const file = await prisma.rppFile.create({
      data: {
        namaFile,
        driveFileId,
        mimeType: mimeType || "application/pdf",
        programId,
        mapelId: mapelId || null,
        mapelLabel: mapelLabel || "",
        catatan: catatan || null,
      },
    });
    return NextResponse.json(file, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Gagal menambah RPP" }, { status: 500 });
  }
}
