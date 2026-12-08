import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

export async function GET() {
  try {
    const templates = await prisma.shareAyatTemplate.findMany({
      where: { isActive: true },
      orderBy: [{ urutan: "asc" }, { createdAt: "desc" }],
      select: {
        id: true,
        nama: true,
        backgroundUrl: true,
        fontArab: true,
        fontTerjemah: true,
        warnaTeks: true,
        warnaTerjemah: true,
        overlayGelap: true,
        posisiDefault: true,
        urutan: true,
      },
    });

    return NextResponse.json(
      { success: true, data: templates },
      { status: 200, headers: CORS_HEADERS },
    );
  } catch {
    return NextResponse.json(
      { success: false, message: "Gagal memuat desain Share Ayat" },
      { status: 500, headers: CORS_HEADERS },
    );
  }
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: CORS_HEADERS });
}
