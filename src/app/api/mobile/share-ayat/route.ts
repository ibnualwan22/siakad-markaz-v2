import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import {
  normalizeShareAyatLayout,
  resolveGoogleFontFamily,
} from "@/lib/share-ayat";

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
        ukuranArab: true,
        ukuranTerjemah: true,
        ukuranReferensi: true,
        warnaTeks: true,
        warnaTerjemah: true,
        overlayGelap: true,
        posisiDefault: true,
        layoutConfig: true,
        urutan: true,
      },
    });

    const data = templates.map((t) => {
      const layoutConfig = normalizeShareAyatLayout(t.layoutConfig, t.posisiDefault, {
        ukuranArab: t.ukuranArab,
        ukuranTerjemah: t.ukuranTerjemah,
        ukuranReferensi: t.ukuranReferensi,
      });
      return {
        ...t,
        fontArabFamily: resolveGoogleFontFamily(t.fontArab, "Amiri"),
        fontTerjemahFamily: resolveGoogleFontFamily(t.fontTerjemah, "Plus Jakarta Sans"),
        ukuranArab: layoutConfig.arab.fontSize,
        ukuranTerjemah: layoutConfig.terjemah.fontSize,
        ukuranReferensi: layoutConfig.referensi.fontSize,
        layoutConfig,
      };
    });

    return NextResponse.json(
      { success: true, data },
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
