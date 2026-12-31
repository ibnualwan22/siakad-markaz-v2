import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";

export async function POST(req: Request) {
  const session = await getSession();
  const hasPermission = await checkPermission("rpp");
  if (!session || !hasPermission) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const { rppFileId, starred } = await req.json();
    if (!rppFileId || typeof starred !== "boolean") {
      return NextResponse.json({ error: "rppFileId dan starred wajib diisi" }, { status: 400 });
    }
    if (starred) {
      await prisma.rppStar.upsert({
        where: { userId_rppFileId: { userId: session.userId, rppFileId } },
        create: { userId: session.userId, rppFileId },
        update: {},
      });
    } else {
      await prisma.rppStar.deleteMany({ where: { userId: session.userId, rppFileId } });
    }
    return NextResponse.json({ ok: true, starred });
  } catch {
    return NextResponse.json({ error: "Gagal menyimpan bintang" }, { status: 500 });
  }
}
