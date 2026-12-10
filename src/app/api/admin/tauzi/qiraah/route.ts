import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";

async function authorize() {
  const session = await getSession();
  const hasPermission = await checkPermission("tauzi_soal");
  if (!session || (!hasPermission && session.role !== "ADMIN")) {
    return null;
  }
  return session;
}

export async function GET(request: Request) {
  if (!(await authorize())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const sesiTauziId = searchParams.get("sesiTauziId");
  const programId = searchParams.get("programId");

  if (!sesiTauziId || !programId) {
    return NextResponse.json(
      { error: "sesiTauziId dan programId param wajib ada" },
      { status: 400 },
    );
  }

  try {
    const list = await prisma.qiraahTauzi.findMany({
      where: { sesiTauziId, programId },
      include: {
        _count: { select: { soalList: true } },
      },
      orderBy: [{ urutan: "asc" }, { createdAt: "asc" }],
    });
    return NextResponse.json(list);
  } catch (error) {
    console.error("Error fetching qiraah tauzi:", error);
    return NextResponse.json({ error: "Gagal mengambil teks qiraah" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!(await authorize())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { sesiTauziId, programId, judul, teks, urutan } = body;

    if (!sesiTauziId || !programId || !String(teks ?? "").trim()) {
      return NextResponse.json(
        { error: "Sesi, program, dan teks qiraah wajib diisi" },
        { status: 400 },
      );
    }

    let nextUrutan = Number(urutan);
    if (!Number.isFinite(nextUrutan) || nextUrutan < 1) {
      const count = await prisma.qiraahTauzi.count({
        where: { sesiTauziId, programId },
      });
      nextUrutan = count + 1;
    }

    const created = await prisma.qiraahTauzi.create({
      data: {
        sesiTauziId,
        programId,
        judul: String(judul ?? "").trim() || null,
        teks: String(teks).trim(),
        urutan: nextUrutan,
      },
      include: { _count: { select: { soalList: true } } },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("Error creating qiraah tauzi:", error);
    return NextResponse.json({ error: "Gagal membuat teks qiraah" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  if (!(await authorize())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { id, judul, teks, urutan } = body;

    if (!id || !String(teks ?? "").trim()) {
      return NextResponse.json(
        { error: "ID dan teks qiraah wajib diisi" },
        { status: 400 },
      );
    }

    const updated = await prisma.qiraahTauzi.update({
      where: { id },
      data: {
        judul: judul !== undefined ? String(judul ?? "").trim() || null : undefined,
        teks: String(teks).trim(),
        urutan: Number.isFinite(Number(urutan)) && Number(urutan) >= 1 ? Number(urutan) : undefined,
      },
      include: { _count: { select: { soalList: true } } },
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Error updating qiraah tauzi:", error);
    return NextResponse.json({ error: "Gagal memperbarui teks qiraah" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  if (!(await authorize())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "ID teks qiraah wajib diisi" }, { status: 400 });
    }

    await prisma.qiraahTauzi.delete({ where: { id } });
    return NextResponse.json({ message: "Teks qiraah berhasil dihapus" });
  } catch (error) {
    console.error("Error deleting qiraah tauzi:", error);
    return NextResponse.json({ error: "Gagal menghapus teks qiraah" }, { status: 500 });
  }
}
