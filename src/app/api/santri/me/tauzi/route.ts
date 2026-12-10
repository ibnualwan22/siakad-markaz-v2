import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSantriSession } from "@/lib/santri-auth";
import {
  getDurasiAsalRiwayat,
  resolveActiveRiwayatSantri,
  validasiGantiProgram,
} from "@/lib/program-change";

export async function GET() {
  const session = await getSantriSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const [activeRiwayat, activeSesi, programs] = await Promise.all([
      resolveActiveRiwayatSantri(session.santriId),
      prisma.sesiTauzi.findFirst({
        where: { isActive: true },
        select: { id: true, nama: true, dufahNama: true },
      }),
      prisma.program.findMany({
        select: { id: true, nama_indo: true, durasiBulan: true, kategori: true },
        orderBy: { nama_indo: "asc" },
      }),
    ]);

    const durasiAsal = getDurasiAsalRiwayat(activeRiwayat);

    return NextResponse.json({
      aktif: true,
      tauziAktif: Boolean(activeSesi),
      sesiTauzi: activeSesi || null,
      durasiAsal,
      riwayat: activeRiwayat || null,
      programs,
    });
  } catch (error) {
    console.error("Error fetching program status:", error);
    return NextResponse.json({ error: "Terjadi kesalahan sistem" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getSantriSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const activeSesi = await prisma.sesiTauzi.findFirst({
      where: { isActive: true },
      select: { id: true, dufahNama: true },
    });

    if (!activeSesi) {
      return NextResponse.json(
        { error: "Pemilihan atau perubahan program sedang ditutup oleh admin." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { programId } = body;
    if (!programId) {
      return NextResponse.json({ error: "Program tujuan wajib dipilih" }, { status: 400 });
    }

    const activeRiwayat = await resolveActiveRiwayatSantri(session.santriId);
    if (!activeRiwayat) {
      return NextResponse.json(
        { error: "Data riwayat tidak ditemukan, tidak bisa set program" },
        { status: 400 }
      );
    }

    const validation = await validasiGantiProgram({
      santriId: session.santriId,
      dufahNama: activeRiwayat.dufahNama,
      targetProgramId: programId,
    });

    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: validation.status });
    }

    const programChanged = activeRiwayat.programId !== programId;

    const updated = await prisma.$transaction(async (tx) => {
      const updatedRiwayat = await tx.riwayatSantri.update({
        where: { id: activeRiwayat.id },
        data: {
          programId,
          ...(programChanged ? { kelasId: null } : {}),
        },
        include: { program: true },
      });

      await tx.pesertaTauzi.upsert({
        where: {
          sesiTauziId_santriId: {
            sesiTauziId: activeSesi.id,
            santriId: session.santriId,
          },
        },
        update: { programId },
        create: {
          sesiTauziId: activeSesi.id,
          santriId: session.santriId,
          programId,
        },
      });

      return updatedRiwayat;
    });

    return NextResponse.json({ success: true, riwayat: updated });
  } catch (error) {
    console.error("Error in Pilih program:", error);
    return NextResponse.json({ error: "Terjadi kesalahan sistem" }, { status: 500 });
  }
}
