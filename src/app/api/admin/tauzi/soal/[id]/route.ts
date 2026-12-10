import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  const hasPermission = await checkPermission("tauzi_soal");
  if (!session || (!hasPermission && session.role !== 'ADMIN')) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const body = await request.json();
    const { pertanyaan, urutan, jawabanList, qiraahId, newQiraah } = body;

    if (!pertanyaan || !jawabanList || jawabanList.length === 0) {
      return NextResponse.json({ error: "Pertanyaan dan jawaban tidak boleh kosong" }, { status: 400 });
    }

    // Pertama, hapus jawaban lama dan replace dengan yang baru
    // Kita gunakan transaksi untuk atomic operation
    const result = await prisma.$transaction(async (tx) => {
      const existingSoal = await tx.soalTauzi.findUnique({
        where: { id },
        select: { sesiTauziId: true, programId: true },
      });
      if (!existingSoal) {
        throw new Error("Soal tidak ditemukan");
      }

      const qiraahPatch: { qiraahId?: string | null } = {};
      if (newQiraah && String(newQiraah.teks ?? "").trim()) {
        const count = await tx.qiraahTauzi.count({
          where: { sesiTauziId: existingSoal.sesiTauziId, programId: existingSoal.programId },
        });
        const createdQiraah = await tx.qiraahTauzi.create({
          data: {
            sesiTauziId: existingSoal.sesiTauziId,
            programId: existingSoal.programId,
            judul: String(newQiraah.judul ?? "").trim() || null,
            teks: String(newQiraah.teks).trim(),
            urutan: count + 1,
          },
        });
        qiraahPatch.qiraahId = createdQiraah.id;
      } else if (qiraahId !== undefined) {
        qiraahPatch.qiraahId = qiraahId ? String(qiraahId) : null;
      }

      await tx.jawabanTauzi.deleteMany({
        where: { soalId: id }
      });

      const updated = await tx.soalTauzi.update({
        where: { id },
        data: {
          pertanyaan,
          urutan,
          ...qiraahPatch,
          jawabanList: {
            create: jawabanList.map((j: { teks: string; isCorrect?: boolean; urutan?: number }, index: number) => ({
              teks: j.teks,
              isCorrect: j.isCorrect || false,
              urutan: j.urutan ?? index + 1
            }))
          }
        },
        include: {
          qiraah: { select: { id: true, judul: true, teks: true, urutan: true } },
          jawabanList: { orderBy: { urutan: 'asc' } }
        }
      });
      return updated;
    });

    return NextResponse.json(result);
  } catch (error: unknown) {
    console.error("Error updating soal:", error);
    const errObj = error as { code?: string; message?: string };
    if (errObj?.code === "P2002") {
      return NextResponse.json({ error: "Nomor urutan soal sudah dipakai di program & sesi ini." }, { status: 400 });
    }
    return NextResponse.json({ error: errObj?.message || "Gagal mengupdate soal" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  const hasPermission = await checkPermission("tauzi_soal");
  if (!session || (!hasPermission && session.role !== 'ADMIN')) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    await prisma.soalTauzi.delete({
      where: { id }
    });

    return NextResponse.json({ message: "Soal berhasil dihapus" });
  } catch (error) {
    console.error("Error deleting soal:", error);
    return NextResponse.json({ error: "Gagal menghapus soal" }, { status: 500 });
  }
}
