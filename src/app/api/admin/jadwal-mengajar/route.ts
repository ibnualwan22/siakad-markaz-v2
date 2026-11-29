import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";

export async function POST(request: Request) {
  const session = await getSession();
  const hasPermission = await checkPermission("jadwal_mengajar_edit");
  if (!session || !hasPermission) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { kelasId, sesi, userId, userIds } = body;

    if (!kelasId || !sesi) {
      return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
    }

    const targetUserIds: string[] = Array.isArray(userIds)
      ? Array.from(new Set(userIds.filter((u: unknown): u is string => typeof u === "string" && u.trim() !== "")))
      : userId
        ? [userId]
        : [];

    // Gunakan transaction (mendukung 1 atau multi pengajar untuk semua sesi)
    await prisma.$transaction(async (tx) => {
      // 1. Bersihkan assignment lama pada TARGET kelasId & sesi
      await tx.pengajarSesi.deleteMany({
        where: { kelasId, sesi }
      });

      if (targetUserIds.length > 0) {
        // 2. Lepas pengajar terpilih dari kelas LAIN di sesi yang sama agar tidak bentrok
        await tx.pengajarSesi.deleteMany({
          where: { userId: { in: targetUserIds }, sesi }
        });

        // 3. Buat assignment baru (bisa multi pengajar)
        await tx.pengajarSesi.createMany({
          data: targetUserIds.map((uid) => ({
            kelasId,
            sesi,
            userId: uid,
          })),
          skipDuplicates: true,
        });
      }
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Plotting error:", error);
    return NextResponse.json({ error: "Gagal menyimpan jadwal" }, { status: 500 });
  }
}
