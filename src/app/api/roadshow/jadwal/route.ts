import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getRoadshowSession, HARI_ROADSHOW } from "@/lib/roadshow";

export async function GET(req: Request) {
  const auth = await getRoadshowSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const eventId = searchParams.get("eventId");
  const kelasId = searchParams.get("kelasId");
  if (!eventId) {
    return NextResponse.json({ error: "eventId wajib diisi." }, { status: 400 });
  }

  const [pengajarList, jadwalList, sesiList, kelasList, siakadUsers] = await Promise.all([
    prisma.roadshowPengajar.findMany({
      where: { eventId },
      orderBy: { nama: "asc" },
    }),
    prisma.roadshowJadwal.findMany({
      where: { eventId, ...(kelasId ? { kelasId } : {}) },
      include: {
        kelas: { include: { program: { select: { id: true, namaIndo: true } } } },
        sesi: true,
        mapel: true,
        pengajar: true,
      },
      orderBy: [{ hari: "asc" }, { sesi: { nomorSesi: "asc" } }, { pengajar: { nama: "asc" } }],
    }),
    prisma.roadshowSesi.findMany({
      where: { eventId },
      orderBy: { nomorSesi: "asc" },
    }),
    prisma.roadshowKelas.findMany({
      where: { eventId },
      orderBy: { nama: "asc" },
      include: {
        program: {
          include: { mapelList: { orderBy: { urutan: "asc" } } },
        },
      },
    }),
    prisma.user.findMany({
      select: { id: true, name: true, username: true, role: true },
      orderBy: { name: "asc" },
    }),
  ]);

  return NextResponse.json({
    pengajarList,
    jadwalList,
    sesiList,
    kelasList,
    siakadUsers,
  });
}

export async function POST(req: Request) {
  const auth = await getRoadshowSession(["roadshow_edit"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const kind = body.kind as "pengajar" | "jadwal" | "set_cell";

    if (kind === "pengajar") {
      const eventId = String(body.eventId ?? "");
      const nama = String(body.nama ?? "").trim();
      const userId = body.userId ? String(body.userId) : null;
      const noHp = body.noHp ? String(body.noHp).trim() : null;
      const keterangan = body.keterangan ? String(body.keterangan).trim() : null;
      if (!eventId || !nama) {
        return NextResponse.json(
          { error: "eventId dan nama pengajar wajib diisi." },
          { status: 400 }
        );
      }
      const pengajar = await prisma.roadshowPengajar.create({
        data: { eventId, userId, nama, noHp, keterangan },
      });
      return NextResponse.json({ pengajar });
    }

    if (kind === "jadwal") {
      const eventId = String(body.eventId ?? "");
      const kelasId = String(body.kelasId ?? "");
      const hari = String(body.hari ?? "").toUpperCase();
      const sesiId = String(body.sesiId ?? "");
      const pengajarId = String(body.pengajarId ?? "");
      const mapelId = body.mapelId ? String(body.mapelId) : null;

      if (
        !eventId ||
        !kelasId ||
        !sesiId ||
        !pengajarId ||
        !(HARI_ROADSHOW as readonly string[]).includes(hari)
      ) {
        return NextResponse.json(
          { error: "Data jadwal tidak lengkap atau hari tidak valid." },
          { status: 400 }
        );
      }

      const jadwal = await prisma.roadshowJadwal.upsert({
        where: {
          kelasId_hari_sesiId_pengajarId: { kelasId, hari, sesiId, pengajarId },
        },
        update: { mapelId },
        create: { eventId, kelasId, hari, sesiId, pengajarId, mapelId },
      });
      return NextResponse.json({ jadwal });
    }

    // Set multiple pengajar + mapel for a single (kelasId, hari, sesiId) cell at once
    if (kind === "set_cell") {
      const eventId = String(body.eventId ?? "");
      const kelasId = String(body.kelasId ?? "");
      const hari = String(body.hari ?? "").toUpperCase();
      const sesiId = String(body.sesiId ?? "");
      const mapelId = body.mapelId ? String(body.mapelId) : null;
      const pengajarIds = Array.isArray(body.pengajarIds)
        ? (body.pengajarIds as string[]).filter(Boolean)
        : [];

      if (
        !eventId ||
        !kelasId ||
        !sesiId ||
        !(HARI_ROADSHOW as readonly string[]).includes(hari)
      ) {
        return NextResponse.json(
          { error: "Data sel jadwal tidak valid." },
          { status: 400 }
        );
      }

      await prisma.$transaction(async (tx) => {
        await tx.roadshowJadwal.deleteMany({
          where: { kelasId, hari, sesiId },
        });
        if (pengajarIds.length > 0) {
          await tx.roadshowJadwal.createMany({
            data: pengajarIds.map((pid) => ({
              eventId,
              kelasId,
              hari,
              sesiId,
              mapelId,
              pengajarId: pid,
            })),
            skipDuplicates: true,
          });
        }
      });

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "kind tidak valid." }, { status: 400 });
  } catch (error) {
    console.error("Save roadshow jadwal error:", error);
    return NextResponse.json({ error: "Gagal menyimpan jadwal." }, { status: 500 });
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
    if (kind === "pengajar") await prisma.roadshowPengajar.delete({ where: { id } });
    else if (kind === "jadwal") await prisma.roadshowJadwal.delete({ where: { id } });
    else return NextResponse.json({ error: "kind tidak valid." }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Delete roadshow jadwal/pengajar error:", error);
    return NextResponse.json({ error: "Gagal menghapus data." }, { status: 500 });
  }
}
