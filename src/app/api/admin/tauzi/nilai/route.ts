import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";
import { validasiGantiProgram } from "@/lib/program-change";

export async function PUT(request: Request) {
  const session = await getSession();
  const hasPermission = await checkPermission("tauzi_nilai");
  const hasHasilEdit = await checkPermission("tauzi_hasil_edit");
  
  if (!session || (!hasPermission && !hasHasilEdit && session.role !== 'ADMIN')) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { id, nilaiMuqobalah, nilaiTahriri, programRekomendasiId, penyimakNama, santriId, sesiTauziId, programId } = body;

    if (!id) {
      return NextResponse.json({ error: "id peserta wajib dikirim" }, { status: 400 });
    }

    const cleanProgramRekomendasiId =
      typeof programRekomendasiId === "string" && programRekomendasiId.trim() !== ""
        ? programRekomendasiId.trim()
        : null;

    let targetSantriId = santriId as string | undefined;
    let targetDufahNama: string | null = null;

    if (id.startsWith("dummy_")) {
      if (!targetSantriId || !sesiTauziId) {
        return NextResponse.json(
          { error: "santriId dan sesiTauziId wajib diisi" },
          { status: 400 }
        );
      }
      const sesi = await prisma.sesiTauzi.findUnique({
        where: { id: sesiTauziId },
        select: { dufahNama: true },
      });
      if (!sesi) {
        return NextResponse.json({ error: "Sesi Tauzi' tidak ditemukan" }, { status: 404 });
      }
      targetDufahNama = sesi.dufahNama;
    } else {
      const existingPeserta = await prisma.pesertaTauzi.findUnique({
        where: { id },
        select: {
          santriId: true,
          sesiTauzi: { select: { dufahNama: true } },
        },
      });
      if (!existingPeserta) {
        return NextResponse.json({ error: "Data peserta tidak ditemukan" }, { status: 404 });
      }
      targetSantriId = existingPeserta.santriId;
      targetDufahNama = existingPeserta.sesiTauzi?.dufahNama ?? null;
    }

    if (cleanProgramRekomendasiId && targetSantriId && targetDufahNama) {
      const validation = await validasiGantiProgram({
        santriId: targetSantriId,
        dufahNama: targetDufahNama,
        targetProgramId: cleanProgramRekomendasiId,
      });
      if (!validation.ok) {
        return NextResponse.json({ error: validation.error }, { status: validation.status });
      }
    }

    // Mulai transaction agar RiwayatSantri juga ikut diupdate sesuai programRekomendasi yang dipilih pengajar!
    const updated = await prisma.$transaction(async (tx) => {
      let p;
      if (id.startsWith("dummy_")) {
        // Create new
        p = await tx.pesertaTauzi.create({
          data: {
            santriId,
            sesiTauziId,
            programId,
            sudahUjian: false,
            nilaiMuqobalah: nilaiMuqobalah !== undefined && nilaiMuqobalah !== null && nilaiMuqobalah !== "" ? Number(nilaiMuqobalah) : null,
            nilaiTahriri: nilaiTahriri !== undefined && nilaiTahriri !== null && nilaiTahriri !== "" ? Number(nilaiTahriri) : null,
            programRekomendasiId: cleanProgramRekomendasiId,
            penyimakNama: penyimakNama || null,
          },
          include: {
            programRekomendasi: { select: { nama_indo: true } },
            sesiTauzi: { select: { dufahNama: true } }
          }
        });
      } else {
        p = await tx.pesertaTauzi.update({
          where: { id },
          data: {
            nilaiMuqobalah: nilaiMuqobalah !== undefined && nilaiMuqobalah !== null && nilaiMuqobalah !== "" ? Number(nilaiMuqobalah) : null,
            nilaiTahriri: nilaiTahriri !== undefined ? Number(nilaiTahriri) : undefined,
            programRekomendasiId: cleanProgramRekomendasiId,
            penyimakNama: penyimakNama || null,
          },
          include: {
            programRekomendasi: { select: { nama_indo: true } },
            sesiTauzi: { select: { dufahNama: true } }
          }
        });
      }

      // Update RiwayatSantri di Dufah yang sama jika diberi rekomendasi program,
      // sekaligus reset kelasId jika kelas yang terlanjur terisi milik program lain.
      if (cleanProgramRekomendasiId && p.sesiTauzi?.dufahNama) {
        const riwayatList = await tx.riwayatSantri.findMany({
          where: { santriId: p.santriId, dufahNama: p.sesiTauzi.dufahNama },
          include: { kelas: { select: { programId: true } } },
        });

        for (const rw of riwayatList) {
          const kelasMismatched =
            rw.kelasId !== null && rw.kelas?.programId !== cleanProgramRekomendasiId;
          if (rw.programId !== cleanProgramRekomendasiId || kelasMismatched) {
            await tx.riwayatSantri.update({
              where: { id: rw.id },
              data: {
                programId: cleanProgramRekomendasiId,
                ...(kelasMismatched ? { kelasId: null } : {}),
              },
            });
          }
        }
      }

      return p;
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Error updating nilai peserta:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan nilai peserta" },
      { status: 500 }
    );
  }
}
