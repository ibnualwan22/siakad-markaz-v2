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

  const [programs, kelasList] = await Promise.all([
    prisma.roadshowProgram.findMany({
      where: { eventId },
      orderBy: [{ urutan: "asc" }, { createdAt: "asc" }],
      include: {
        mapelList: { orderBy: [{ urutan: "asc" }, { createdAt: "asc" }] },
        kelasList: {
          orderBy: { nama: "asc" },
          include: { _count: { select: { santriList: true } } },
        },
      },
    }),
    prisma.roadshowKelas.findMany({
      where: { eventId },
      orderBy: { nama: "asc" },
      include: {
        program: { select: { id: true, namaIndo: true, namaArab: true } },
        _count: { select: { santriList: true } },
      },
    }),
  ]);

  return NextResponse.json({ programs, kelasList });
}

export async function POST(req: Request) {
  const auth = await getRoadshowSession(["roadshow_edit"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const kind = body.kind as "program" | "mapel" | "kelas";

    if (kind === "program") {
      const eventId = String(body.eventId ?? "");
      const namaIndo = String(body.namaIndo ?? "").trim();
      const namaArab = String(body.namaArab ?? "").trim() || namaIndo;
      const kkm = Number(body.kkm ?? 60);
      if (!eventId || !namaIndo) {
        return NextResponse.json(
          { error: "eventId dan nama program wajib diisi." },
          { status: 400 }
        );
      }
      const count = await prisma.roadshowProgram.count({ where: { eventId } });
      const program = await prisma.roadshowProgram.create({
        data: { eventId, namaIndo, namaArab, kkm: Number.isFinite(kkm) ? kkm : 60, urutan: count },
      });
      return NextResponse.json({ program });
    }

    if (kind === "mapel") {
      const programId = String(body.programId ?? "");
      const namaIndo = String(body.namaIndo ?? "").trim();
      const namaArab = String(body.namaArab ?? "").trim() || namaIndo;
      if (!programId || !namaIndo) {
        return NextResponse.json(
          { error: "programId dan nama mapel wajib diisi." },
          { status: 400 }
        );
      }
      const count = await prisma.roadshowMapel.count({ where: { programId } });
      const hasHarian = Boolean(body.hasHarian);
      const mapel = await prisma.roadshowMapel.create({
        data: { programId, namaIndo, namaArab, urutan: count, hasHarian },
      });
      return NextResponse.json({ mapel });
    }

    if (kind === "kelas") {
      const eventId = String(body.eventId ?? "");
      const programId = String(body.programId ?? "");
      const nama = String(body.nama ?? "").trim();
      const waliKelas = body.waliKelas ? String(body.waliKelas).trim() : null;
      if (!eventId || !programId || !nama) {
        return NextResponse.json(
          { error: "eventId, programId, dan nama kelas wajib diisi." },
          { status: 400 }
        );
      }
      const kelas = await prisma.roadshowKelas.create({
        data: { eventId, programId, nama, waliKelas },
      });
      return NextResponse.json({ kelas });
    }

    return NextResponse.json({ error: "kind tidak valid." }, { status: 400 });
  } catch (error) {
    console.error("Create roadshow program/mapel/kelas error:", error);
    return NextResponse.json({ error: "Gagal menyimpan data." }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const auth = await getRoadshowSession(["roadshow_edit"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const kind = body.kind as "program" | "mapel" | "kelas" | "reorder_mapel";

    if (kind === "program") {
      const id = String(body.id ?? "");
      const namaIndo = body.namaIndo !== undefined ? String(body.namaIndo).trim() : undefined;
      const namaArab = body.namaArab !== undefined ? String(body.namaArab).trim() : undefined;
      if (!id || (namaIndo !== undefined && !namaIndo)) {
        return NextResponse.json({ error: "ID dan nama program wajib diisi." }, { status: 400 });
      }
      const program = await prisma.roadshowProgram.update({
        where: { id },
        data: {
          ...(namaIndo !== undefined ? { namaIndo } : {}),
          ...(namaArab !== undefined ? { namaArab: namaArab || namaIndo || "" } : {}),
          ...(body.kkm !== undefined && Number.isFinite(Number(body.kkm)) ? { kkm: Number(body.kkm) } : {}),
        },
      });
      return NextResponse.json({ program });
    }

    if (kind === "mapel") {
      const id = String(body.id ?? "");
      const namaIndo = body.namaIndo !== undefined ? String(body.namaIndo).trim() : undefined;
      const namaArab = body.namaArab !== undefined ? String(body.namaArab).trim() : undefined;
      if (!id || (namaIndo !== undefined && !namaIndo)) {
        return NextResponse.json({ error: "ID dan nama mapel wajib diisi." }, { status: 400 });
      }
      const mapel = await prisma.roadshowMapel.update({
        where: { id },
        data: {
          ...(namaIndo !== undefined ? { namaIndo } : {}),
          ...(namaArab !== undefined ? { namaArab: namaArab || namaIndo || "" } : {}),
          ...(body.urutan !== undefined ? { urutan: Number(body.urutan) } : {}),
          ...(body.hasHarian !== undefined ? { hasHarian: Boolean(body.hasHarian) } : {}),
        },
      });
      return NextResponse.json({ mapel });
    }

    if (kind === "reorder_mapel" && Array.isArray(body.ids)) {
      await prisma.$transaction(
        (body.ids as string[]).map((id, idx) =>
          prisma.roadshowMapel.update({ where: { id }, data: { urutan: idx } })
        )
      );
      return NextResponse.json({ ok: true });
    }

    if (kind === "kelas") {
      const id = String(body.id ?? "");
      const nama = body.nama !== undefined ? String(body.nama).trim() : undefined;
      if (!id || (nama !== undefined && !nama)) {
        return NextResponse.json({ error: "ID dan nama kelas wajib diisi." }, { status: 400 });
      }
      const kelas = await prisma.roadshowKelas.update({
        where: { id },
        data: {
          ...(nama !== undefined ? { nama } : {}),
          ...(body.programId !== undefined ? { programId: String(body.programId) } : {}),
          ...(body.waliKelas !== undefined
            ? { waliKelas: body.waliKelas ? String(body.waliKelas).trim() : null }
            : {}),
        },
      });
      return NextResponse.json({ kelas });
    }

    return NextResponse.json({ error: "kind tidak valid." }, { status: 400 });
  } catch (error) {
    console.error("Update roadshow program/mapel/kelas error:", error);
    return NextResponse.json({ error: "Gagal memperbarui data." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const auth = await getRoadshowSession(["roadshow_edit"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const kind = searchParams.get("kind");
  const id = searchParams.get("id");
  if (!kind || !id) {
    return NextResponse.json({ error: "kind dan id wajib diisi." }, { status: 400 });
  }

  try {
    if (kind === "program") await prisma.roadshowProgram.delete({ where: { id } });
    else if (kind === "mapel") await prisma.roadshowMapel.delete({ where: { id } });
    else if (kind === "kelas") await prisma.roadshowKelas.delete({ where: { id } });
    else return NextResponse.json({ error: "kind tidak valid." }, { status: 400 });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Delete roadshow program/mapel/kelas error:", error);
    return NextResponse.json({ error: "Gagal menghapus data." }, { status: 500 });
  }
}
