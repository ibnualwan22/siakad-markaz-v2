import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { ensureRoadshowSyahadahConfig, getRoadshowSession } from "@/lib/roadshow";

export async function GET() {
  const auth = await getRoadshowSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const events = await prisma.roadshowEvent.findMany({
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    include: {
      _count: {
        select: {
          programs: true,
          kelasList: true,
          santriList: true,
          sesiList: true,
          pengajarList: true,
          absenSesiList: true,
        },
      },
    },
  });

  return NextResponse.json({ events });
}

export async function POST(req: Request) {
  const auth = await getRoadshowSession(["roadshow_edit"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const nama = String(body.nama ?? "").trim();
    const lembagaMitra = String(body.lembagaMitra ?? "").trim();
    const kota = body.kota ? String(body.kota).trim() : null;
    const jumlahUsbu = Math.min(3, Math.max(1, Number(body.jumlahUsbu ?? 2)));
    const status = ["AKTIF", "SELESAI", "ARSIP"].includes(body.status)
      ? body.status
      : "AKTIF";
    const tanggalMulai = body.tanggalMulai ? new Date(body.tanggalMulai) : null;
    const tanggalSelesai = body.tanggalSelesai ? new Date(body.tanggalSelesai) : null;

    if (!nama || !lembagaMitra) {
      return NextResponse.json(
        { error: "Nama kegiatan dan lembaga mitra wajib diisi." },
        { status: 400 }
      );
    }

    const event = await prisma.roadshowEvent.create({
      data: {
        nama,
        lembagaMitra,
        kota,
        tanggalMulai:
          tanggalMulai && !Number.isNaN(tanggalMulai.getTime()) ? tanggalMulai : null,
        tanggalSelesai:
          tanggalSelesai && !Number.isNaN(tanggalSelesai.getTime())
            ? tanggalSelesai
            : null,
        jumlahUsbu,
        status,
      },
    });

    await ensureRoadshowSyahadahConfig(event.id);

    return NextResponse.json({ event });
  } catch (error) {
    console.error("Create roadshow event error:", error);
    return NextResponse.json(
      { error: "Gagal membuat kegiatan roadshow." },
      { status: 500 }
    );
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
      return NextResponse.json({ error: "ID kegiatan wajib diisi." }, { status: 400 });
    }

    const data: Record<string, unknown> = {};
    if (body.nama !== undefined) data.nama = String(body.nama).trim();
    if (body.lembagaMitra !== undefined)
      data.lembagaMitra = String(body.lembagaMitra).trim();
    if (body.kota !== undefined)
      data.kota = body.kota ? String(body.kota).trim() : null;
    if (body.jumlahUsbu !== undefined)
      data.jumlahUsbu = Math.min(3, Math.max(1, Number(body.jumlahUsbu)));
    if (body.status !== undefined && ["AKTIF", "SELESAI", "ARSIP"].includes(body.status))
      data.status = body.status;
    if (body.tanggalMulai !== undefined) {
      const d = body.tanggalMulai ? new Date(body.tanggalMulai) : null;
      data.tanggalMulai = d && !Number.isNaN(d.getTime()) ? d : null;
    }
    if (body.tanggalSelesai !== undefined) {
      const d = body.tanggalSelesai ? new Date(body.tanggalSelesai) : null;
      data.tanggalSelesai = d && !Number.isNaN(d.getTime()) ? d : null;
    }

    const event = await prisma.roadshowEvent.update({
      where: { id },
      data,
    });

    return NextResponse.json({ event });
  } catch (error) {
    console.error("Update roadshow event error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui kegiatan roadshow." },
      { status: 500 }
    );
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
    return NextResponse.json({ error: "ID wajib diisi." }, { status: 400 });
  }

  try {
    await prisma.roadshowEvent.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Delete roadshow event error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus kegiatan roadshow." },
      { status: 500 }
    );
  }
}
