import prisma from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";
import { getActiveDufahName } from "@/lib/absensi";
import { cekBatasDurasiGantiProgram, getDurasiAsalRiwayat } from "@/lib/program-change";

export async function GET(request: Request) {
  const session = await getSession();
  // Any logged-in Admin/Teacher can view the class list for dropdowns
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const includeInactive = searchParams.get("includeInactive") === "true";

    const kelasList = await prisma.kelas.findMany({
      where: {
        isDeleted: false,
        ...(includeInactive ? {} : { isActive: true }),
      },
      orderBy: { nama: "asc" },
      include: {
        program: {
          select: { nama_indo: true },
        },
      },
    });
    return NextResponse.json(kelasList);
  } catch {
    return NextResponse.json({ error: "Gagal mengambil daftar kelas" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getSession();
  const hasPermission = await checkPermission("ruang_kelas_edit");
  if (!session || !hasPermission) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { nama, programId } = body;
    const trimmedNama = String(nama || "").trim();

    if (!trimmedNama || !programId) {
      return NextResponse.json({ error: "Nama dan Program wajib diisi." }, { status: 400 });
    }

    const existing = await prisma.kelas.findUnique({
      where: { nama: trimmedNama },
    });

    if (existing) {
      // Jika kelas dengan nama sama pernah di-soft-delete, aktifkan kembali secara bersih
      if (existing.isDeleted) {
        const restored = await prisma.kelas.update({
          where: { id: existing.id },
          data: { programId, isDeleted: false, isActive: true },
        });
        return NextResponse.json({ success: true, data: restored, restored: true });
      }
      return NextResponse.json({ error: "Nama kelas sudah digunakan." }, { status: 400 });
    }

    const newKelas = await prisma.kelas.create({
      data: {
        nama: trimmedNama,
        programId,
        isActive: true,
        isDeleted: false,
      },
    });

    return NextResponse.json({ success: true, data: newKelas });
  } catch (error) {
    console.error("Error creating kelas:", error);
    return NextResponse.json({ error: "Gagal membuat kelas." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const session = await getSession();
  const hasPermission = await checkPermission("ruang_kelas_edit");
  if (!session || !hasPermission) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { id, nama, programId, isActive } = body;
    const trimmedNama = String(nama || "").trim();

    if (!id || !trimmedNama || !programId) {
      return NextResponse.json({ error: "ID, Nama, dan Program wajib diisi." }, { status: 400 });
    }

    const existing = await prisma.kelas.findFirst({
      where: {
        nama: trimmedNama,
        id: { not: id },
      },
    });

    if (existing) {
      return NextResponse.json({ error: "Nama kelas sudah digunakan." }, { status: 400 });
    }

    const [currentKelas, targetProgram] = await Promise.all([
      prisma.kelas.findUnique({
        where: { id },
        select: { id: true, programId: true },
      }),
      prisma.program.findUnique({
        where: { id: programId },
        select: { id: true, nama_indo: true, durasiBulan: true },
      }),
    ]);

    if (!currentKelas) {
      return NextResponse.json({ error: "Kelas tidak ditemukan." }, { status: 404 });
    }
    if (!targetProgram) {
      return NextResponse.json({ error: "Program tujuan tidak ditemukan." }, { status: 404 });
    }

    const programChanged = currentKelas.programId !== programId;
    const activeDufahName = programChanged ? await getActiveDufahName() : null;
    let affectedRiwayats: Array<{
      id: string;
      santriId: string;
      ppdbProgramDurasi: number | null;
      santri: { nama: string | null } | null;
      program: { durasiBulan: number } | null;
    }> = [];

    if (programChanged && activeDufahName) {
      affectedRiwayats = await prisma.riwayatSantri.findMany({
        where: { kelasId: id, dufahNama: activeDufahName },
        select: {
          id: true,
          santriId: true,
          ppdbProgramDurasi: true,
          santri: { select: { nama: true } },
          program: { select: { durasiBulan: true } },
        },
      });

      for (const rw of affectedRiwayats) {
        const cek = cekBatasDurasiGantiProgram({
          durasiAsal: getDurasiAsalRiwayat(rw),
          durasiTujuan: targetProgram.durasiBulan,
          namaProgramTujuan: targetProgram.nama_indo,
        });
        if (!cek.ok) {
          return NextResponse.json(
            { error: `${rw.santri?.nama || rw.santriId}: ${cek.error}` },
            { status: 400 }
          );
        }
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const updatedKelas = await tx.kelas.update({
        where: { id },
        data: {
          nama: trimmedNama,
          programId,
          ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
        },
      });

      if (programChanged && activeDufahName && affectedRiwayats.length > 0) {
        await tx.riwayatSantri.updateMany({
          where: { id: { in: affectedRiwayats.map((r) => r.id) } },
          data: { programId },
        });

        const activeSesi = await tx.sesiTauzi.findFirst({
          where: { isActive: true, dufahNama: activeDufahName },
          select: { id: true },
        });
        if (activeSesi) {
          await tx.pesertaTauzi.updateMany({
            where: {
              sesiTauziId: activeSesi.id,
              santriId: { in: affectedRiwayats.map((r) => r.santriId) },
              sudahUjian: false,
            },
            data: { programId },
          });
        }
      }

      return updatedKelas;
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error("Error updating kelas:", error);
    return NextResponse.json({ error: "Gagal mengubah kelas." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const session = await getSession();
  const hasPermission = await checkPermission("ruang_kelas_edit");
  if (!session || !hasPermission) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { id, isActive } = body as { id?: string; isActive?: boolean };

    if (!id || typeof isActive !== "boolean") {
      return NextResponse.json(
        { error: "ID dan status isActive (boolean) wajib diisi." },
        { status: 400 }
      );
    }

    const updated = await prisma.kelas.update({
      where: { id },
      data: { isActive, isDeleted: false },
    });

    return NextResponse.json({
      success: true,
      data: updated,
      message: isActive
        ? `Kelas "${updated.nama}" berhasil diaktifkan.`
        : `Kelas "${updated.nama}" dinonaktifkan (disembunyikan dari Alokasi, Absen & Jadwal tanpa menghapus riwayat).`,
    });
  } catch (error) {
    console.error("Error toggling kelas active:", error);
    return NextResponse.json({ error: "Gagal mengubah status kelas." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const session = await getSession();
  const hasPermission = await checkPermission("ruang_kelas_edit");
  if (!session || !hasPermission) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "ID wajib disertakan." }, { status: 400 });
    }

    const kelas = await prisma.kelas.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            riwayatRecords: true,
            absenPengajarList: true,
            pengajarSesiList: true,
            ketuaKelasList: true,
          },
        },
      },
    });

    if (!kelas) {
      return NextResponse.json({ error: "Kelas tidak ditemukan." }, { status: 404 });
    }

    const hasHistory =
      kelas._count.riwayatRecords > 0 ||
      kelas._count.absenPengajarList > 0 ||
      kelas._count.pengajarSesiList > 0 ||
      kelas._count.ketuaKelasList > 0;

    if (hasHistory) {
      // Hapus aman (soft-delete): sembunyikan dari Manajemen Kelas & seluruh operasional
      // agar seluruh data RiwayatSantri, Nilai, Syahadah, dan AbsenPengajar lama tetap 100% utuh!
      await prisma.kelas.update({
        where: { id },
        data: { isActive: false, isDeleted: true },
      });

      return NextResponse.json({
        success: true,
        softDeleted: true,
        message: `Kelas "${kelas.nama}" dihapus dari daftar. Seluruh data riwayat santri (${kelas._count.riwayatRecords}) & absensi lama tetap aman utuh.`,
      });
    }

    await prisma.kelas.delete({ where: { id } });

    return NextResponse.json({
      success: true,
      softDeleted: false,
      message: `Kelas "${kelas.nama}" berhasil dihapus permanen.`,
    });
  } catch (error) {
    console.error("Error deleting kelas:", error);
    return NextResponse.json({ error: "Gagal menghapus kelas." }, { status: 500 });
  }
}
