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
  const kelasId = searchParams.get("kelasId");
  if (!eventId) {
    return NextResponse.json({ error: "eventId wajib diisi." }, { status: 400 });
  }

  const santriList = await prisma.roadshowSantri.findMany({
    where: {
      eventId,
      ...(kelasId ? { kelasId } : {}),
    },
    orderBy: [{ nama: "asc" }],
    include: {
      kelas: {
        include: {
          program: { select: { id: true, namaIndo: true, namaArab: true } },
        },
      },
    },
  });

  return NextResponse.json({ santriList });
}

export async function POST(req: Request) {
  const auth = await getRoadshowSession(["roadshow_edit"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const eventId = String(body.eventId ?? "");
    if (!eventId) {
      return NextResponse.json({ error: "eventId wajib diisi." }, { status: 400 });
    }

    // Bulk import support
    if (Array.isArray(body.items)) {
      const kelasIdDefault = body.kelasId ? String(body.kelasId) : null;
      const validItems = (body.items as Array<Record<string, unknown>>)
        .map((item) => ({
          eventId,
          kelasId: item.kelasId ? String(item.kelasId) : kelasIdDefault,
          nama: String(item.nama ?? "").trim(),
          namaArab: item.namaArab ? String(item.namaArab).trim() : null,
          gender: item.gender === "BANAT" ? "BANAT" : "BANIN",
          tempatLahir: item.tempatLahir ? String(item.tempatLahir).trim() : null,
          tanggalLahir: item.tanggalLahir ? String(item.tanggalLahir).trim() : null,
          alamat: item.alamat ? String(item.alamat).trim() : null,
          noSyahadah: item.noSyahadah ? String(item.noSyahadah).trim() : null,
          statusSyahadah: item.statusSyahadah === "MUSYAROKAH" ? "MUSYAROKAH" : "LULUS",
        }))
        .filter((x) => x.nama.length > 0);

      if (validItems.length === 0) {
        return NextResponse.json(
          { error: "Tidak ada baris santri valid untuk diimpor." },
          { status: 400 }
        );
      }

      const result = await prisma.roadshowSantri.createMany({ data: validItems });
      return NextResponse.json({ createdCount: result.count });
    }

    const nama = String(body.nama ?? "").trim();
    if (!nama) {
      return NextResponse.json(
        { error: "Nama lengkap santri wajib diisi." },
        { status: 400 }
      );
    }

    const santri = await prisma.roadshowSantri.create({
      data: {
        eventId,
        kelasId: body.kelasId ? String(body.kelasId) : null,
        nama,
        namaArab: body.namaArab ? String(body.namaArab).trim() : null,
        gender: body.gender === "BANAT" ? "BANAT" : "BANIN",
        tempatLahir: body.tempatLahir ? String(body.tempatLahir).trim() : null,
        tanggalLahir: body.tanggalLahir ? String(body.tanggalLahir).trim() : null,
        alamat: body.alamat ? String(body.alamat).trim() : null,
        noSyahadah: body.noSyahadah ? String(body.noSyahadah).trim() : null,
        statusSyahadah: body.statusSyahadah === "MUSYAROKAH" ? "MUSYAROKAH" : "LULUS",
      },
    });

    return NextResponse.json({ santri });
  } catch (error) {
    console.error("Create roadshow santri error:", error);
    return NextResponse.json({ error: "Gagal menyimpan data santri." }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const auth = await getRoadshowSession(["roadshow_edit", "roadshow_syahadah"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const id = String(body.id ?? "");
    if (!id) {
      return NextResponse.json({ error: "ID santri wajib diisi." }, { status: 400 });
    }

    const santri = await prisma.roadshowSantri.update({
      where: { id },
      data: {
        ...(body.nama !== undefined ? { nama: String(body.nama).trim() } : {}),
        ...(body.namaArab !== undefined
          ? { namaArab: body.namaArab ? String(body.namaArab).trim() : null }
          : {}),
        ...(body.kelasId !== undefined
          ? { kelasId: body.kelasId ? String(body.kelasId) : null }
          : {}),
        ...(body.gender !== undefined
          ? { gender: body.gender === "BANAT" ? "BANAT" : "BANIN" }
          : {}),
        ...(body.tempatLahir !== undefined
          ? { tempatLahir: body.tempatLahir ? String(body.tempatLahir).trim() : null }
          : {}),
        ...(body.tanggalLahir !== undefined
          ? { tanggalLahir: body.tanggalLahir ? String(body.tanggalLahir).trim() : null }
          : {}),
        ...(body.alamat !== undefined
          ? { alamat: body.alamat ? String(body.alamat).trim() : null }
          : {}),
        ...(body.noSyahadah !== undefined
          ? { noSyahadah: body.noSyahadah ? String(body.noSyahadah).trim() : null }
          : {}),
        ...(body.statusSyahadah !== undefined
          ? {
              statusSyahadah:
                body.statusSyahadah === "MUSYAROKAH" ? "MUSYAROKAH" : "LULUS",
            }
          : {}),
      },
    });

    return NextResponse.json({ santri });
  } catch (error) {
    console.error("Update roadshow santri error:", error);
    return NextResponse.json({ error: "Gagal memperbarui santri." }, { status: 500 });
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
    await prisma.roadshowSantri.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Delete roadshow santri error:", error);
    return NextResponse.json({ error: "Gagal menghapus santri." }, { status: 500 });
  }
}
