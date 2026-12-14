import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getRoadshowSession } from "@/lib/roadshow";

export async function GET(req: Request) {
  const auth = await getRoadshowSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const eventId = searchParams.get("eventId");
  if (!eventId) {
    return NextResponse.json({ error: "eventId wajib diisi." }, { status: 400 });
  }

  const sesiList = await prisma.roadshowSesi.findMany({
    where: { eventId },
    orderBy: { nomorSesi: "asc" },
  });

  return NextResponse.json({ sesiList });
}

export async function POST(req: Request) {
  const auth = await getRoadshowSession(["roadshow_edit"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const eventId = String(body.eventId ?? "");
    const nomorSesi = Number(body.nomorSesi);
    const nama = String(body.nama ?? "").trim() || `Sesi ${nomorSesi}`;
    const jamMulai = String(body.jamMulai ?? "").trim();
    const jamSelesai = String(body.jamSelesai ?? "").trim();

    if (!eventId || !Number.isInteger(nomorSesi) || nomorSesi < 1 || !jamMulai || !jamSelesai) {
      return NextResponse.json(
        { error: "eventId, nomor sesi, jam mulai, dan jam selesai wajib diisi." },
        { status: 400 }
      );
    }

    const sesi = await prisma.roadshowSesi.upsert({
      where: { eventId_nomorSesi: { eventId, nomorSesi } },
      update: { nama, jamMulai, jamSelesai },
      create: { eventId, nomorSesi, nama, jamMulai, jamSelesai },
    });

    return NextResponse.json({ sesi });
  } catch (error) {
    console.error("Save roadshow sesi error:", error);
    return NextResponse.json({ error: "Gagal menyimpan sesi." }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const auth = await getRoadshowSession(["roadshow_edit"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const id = String(body.id ?? "");
    if (!id) {
      return NextResponse.json({ error: "ID sesi wajib diisi." }, { status: 400 });
    }

    const sesi = await prisma.roadshowSesi.update({
      where: { id },
      data: {
        ...(body.nomorSesi !== undefined ? { nomorSesi: Number(body.nomorSesi) } : {}),
        ...(body.nama !== undefined ? { nama: String(body.nama).trim() } : {}),
        ...(body.jamMulai !== undefined ? { jamMulai: String(body.jamMulai).trim() } : {}),
        ...(body.jamSelesai !== undefined ? { jamSelesai: String(body.jamSelesai).trim() } : {}),
      },
    });

    return NextResponse.json({ sesi });
  } catch (error: any) {
    console.error("Update roadshow sesi error:", error);
    if (error?.code === "P2002") {
      return NextResponse.json(
        { error: "Nomor sesi tersebut sudah dipakai pada kegiatan ini." },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: "Gagal memperbarui sesi." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const auth = await getRoadshowSession(["roadshow_edit"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "ID sesi wajib diisi." }, { status: 400 });
  }

  try {
    await prisma.roadshowSesi.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Delete roadshow sesi error:", error);
    return NextResponse.json({ error: "Gagal menghapus sesi." }, { status: 500 });
  }
}
