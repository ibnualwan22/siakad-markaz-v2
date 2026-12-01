import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";
import { getTodayWibString, parseWibDateString } from "@/lib/absensi";
import { deleteFotoTaftis, uploadFotoTaftis } from "@/lib/cloudinary-taftis";

export const dynamic = "force-dynamic";

function isValidDateString(val: string | null): val is string {
  return Boolean(val && /^\d{4}-\d{2}-\d{2}$/.test(val));
}

export async function GET(request: Request) {
  const session = await getSession();
  const [hasView, hasEdit] = await Promise.all([
    checkPermission("taftis"),
    checkPermission("taftis_edit"),
  ]);

  if (!session || (session.role !== "ADMIN" && !hasView && !hasEdit)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const canEdit = session.role === "ADMIN" || hasEdit;

  const { searchParams } = new URL(request.url);
  const reqTanggal = searchParams.get("tanggal");
  const tanggal = isValidDateString(reqTanggal) ? reqTanggal : getTodayWibString();
  const parsedDate = parseWibDateString(tanggal);

  try {
    const [entries, waLog, activeSantris] = await Promise.all([
      prisma.taftisPelanggaran.findMany({
        where: { tanggal: parsedDate },
        orderBy: { createdAt: "desc" },
      }),
      prisma.taftisWaLog.findUnique({
        where: { tanggal: parsedDate },
      }),
      prisma.santriInternal.findMany({
        where: { isAktif: true },
        select: {
          id: true,
          nama: true,
          sakan: true,
          kamar: true,
          dufahNama: true,
          gender: true,
          riwayatRecords: {
            orderBy: { id: "desc" },
            take: 3,
            select: {
              dufahNama: true,
              kelas: { select: { nama: true } },
              program: { select: { nama_indo: true } },
            },
          },
        },
        orderBy: { nama: "asc" },
      }),
    ]);

    const santriOptions = activeSantris.map((s) => {
      const matchedRw =
        s.riwayatRecords.find((rw) => s.dufahNama && rw.dufahNama === s.dufahNama) ||
        s.riwayatRecords[0] ||
        null;
      const kelasNama =
        matchedRw?.kelas?.nama || matchedRw?.program?.nama_indo || "-";
      return {
        id: s.id,
        nama: s.nama || s.id,
        kelas: kelasNama,
        sakan: s.sakan && s.sakan !== "-" ? s.sakan : "-",
        kamar: s.kamar && s.kamar !== "-" ? s.kamar : null,
        gender: s.gender || null,
      };
    });

    return NextResponse.json({
      tanggal,
      entries,
      waLog,
      santriOptions,
      canEdit,
      waConfigured: {
        hasGroupId: Boolean(process.env.WA_GROUP_ID),
        hasSession2: Boolean(process.env.WA_SESSION_ID2),
      },
    });
  } catch (error) {
    console.error("Error GET /api/admin/taftis:", error);
    return NextResponse.json(
      { error: "Gagal mengambil data Taftis" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const session = await getSession();
  const hasEdit = await checkPermission("taftis_edit");

  if (!session || (session.role !== "ADMIN" && !hasEdit)) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin menambah mukholif Taftis" },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const { tanggal: reqTanggal, santriId, pelanggaran, fotoBase64 } = body as {
      tanggal?: string;
      santriId?: string;
      pelanggaran?: string;
      fotoBase64?: string | null;
    };

    const tanggal = isValidDateString(reqTanggal || null)
      ? reqTanggal!
      : getTodayWibString();
    const cleanPelanggaran = String(pelanggaran || "").trim();

    if (!santriId || !santriId.trim()) {
      return NextResponse.json(
        { error: "Nama santri wajib dipilih" },
        { status: 400 }
      );
    }

    if (!cleanPelanggaran) {
      return NextResponse.json(
        { error: "Jenis pelanggaran wajib diisi" },
        { status: 400 }
      );
    }

    const santri = await prisma.santriInternal.findUnique({
      where: { id: santriId.trim() },
      include: {
        riwayatRecords: {
          orderBy: { id: "desc" },
          take: 3,
          include: {
            kelas: { select: { nama: true } },
            program: { select: { nama_indo: true } },
          },
        },
      },
    });

    if (!santri) {
      return NextResponse.json(
        { error: "Data santri tidak ditemukan" },
        { status: 404 }
      );
    }

    const matchedRw =
      santri.riwayatRecords.find(
        (rw) => santri.dufahNama && rw.dufahNama === santri.dufahNama
      ) ||
      santri.riwayatRecords[0] ||
      null;

    const santriKelas =
      matchedRw?.kelas?.nama || matchedRw?.program?.nama_indo || "-";
    const santriSakan =
      santri.sakan && santri.sakan !== "-" ? santri.sakan : "-";

    let fotoUrl: string | null = null;
    let fotoPublicId: string | null = null;

    if (fotoBase64 && typeof fotoBase64 === "string" && fotoBase64.startsWith("data:image/")) {
      const uploaded = await uploadFotoTaftis(fotoBase64);
      fotoUrl = uploaded.url;
      fotoPublicId = uploaded.publicId;
    }

    const parsedDate = parseWibDateString(tanggal);

    const entry = await prisma.taftisPelanggaran.create({
      data: {
        tanggal: parsedDate,
        santriId: santri.id,
        santriNama: santri.nama || santri.id,
        santriKelas,
        santriSakan,
        pelanggaran: cleanPelanggaran,
        fotoUrl,
        fotoPublicId,
        dicatatOlehId: session.userId,
        dicatatOleh: session.nama || session.username || "Admin",
      },
    });

    return NextResponse.json({ success: true, entry }, { status: 201 });
  } catch (error: unknown) {
    console.error("Error POST /api/admin/taftis:", error);
    const msg =
      error instanceof Error ? error.message : "Gagal menyimpan data mukholif Taftis";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const session = await getSession();
  const hasEdit = await checkPermission("taftis_edit");

  if (!session || (session.role !== "ADMIN" && !hasEdit)) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin menghapus data Taftis" },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Parameter id wajib diisi" }, { status: 400 });
    }

    const existing = await prisma.taftisPelanggaran.findUnique({
      where: { id },
      select: { id: true, fotoPublicId: true },
    });

    if (!existing) {
      return NextResponse.json({ error: "Data Taftis tidak ditemukan" }, { status: 404 });
    }

    await prisma.taftisPelanggaran.delete({ where: { id } });

    if (existing.fotoPublicId) {
      await deleteFotoTaftis(existing.fotoPublicId);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error DELETE /api/admin/taftis:", error);
    return NextResponse.json(
      { error: "Gagal menghapus data Taftis" },
      { status: 500 }
    );
  }
}
