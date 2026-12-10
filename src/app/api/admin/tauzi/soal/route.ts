import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";

export async function GET(request: Request) {
  const session = await getSession();
  const hasPermission = await checkPermission("tauzi_soal");
  if (!session || (!hasPermission && session.role !== 'ADMIN')) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const sesiTauziId = searchParams.get("sesiTauziId");
  const programId = searchParams.get("programId");

  if (!sesiTauziId || !programId) {
    return NextResponse.json({ error: "sesiTauziId dan programId param wajib ada" }, { status: 400 });
  }

  try {
    const soalList = await prisma.soalTauzi.findMany({
      where: { sesiTauziId, programId },
      include: {
        qiraah: {
          select: { id: true, judul: true, teks: true, urutan: true }
        },
        jawabanList: {
          orderBy: { urutan: 'asc' }
        }
      },
      orderBy: { urutan: 'asc' }
    });
    return NextResponse.json(soalList);
  } catch (error) {
    console.error("Error fetching soal:", error);
    return NextResponse.json({ error: "Gagal mengambil soal" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getSession();
  const hasPermission = await checkPermission("tauzi_soal");
  if (!session || (!hasPermission && session.role !== 'ADMIN')) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { sesiTauziId, programId, pertanyaan, urutan, jawabanList, qiraahId, newQiraah } = body;

    // jawabanList = [{ teks: string, isCorrect: boolean, urutan: number }]

    if (!sesiTauziId || !programId || !pertanyaan || !jawabanList || jawabanList.length === 0) {
      return NextResponse.json({ error: "Data wajib diisi (termasuk jawaban)" }, { status: 400 });
    }

    const newSoal = await prisma.$transaction(async (tx) => {
      let resolvedQiraahId: string | null = qiraahId ? String(qiraahId) : null;

      if (newQiraah && String(newQiraah.teks ?? "").trim()) {
        const count = await tx.qiraahTauzi.count({
          where: { sesiTauziId, programId },
        });
        const createdQiraah = await tx.qiraahTauzi.create({
          data: {
            sesiTauziId,
            programId,
            judul: String(newQiraah.judul ?? "").trim() || null,
            teks: String(newQiraah.teks).trim(),
            urutan: count + 1,
          },
        });
        resolvedQiraahId = createdQiraah.id;
      } else if (resolvedQiraahId) {
        const existingQ = await tx.qiraahTauzi.findFirst({
          where: { id: resolvedQiraahId, sesiTauziId, programId },
          select: { id: true },
        });
        if (!existingQ) {
          throw new Error("Teks Qiraah tidak ditemukan untuk sesi & program ini.");
        }
      }

      return tx.soalTauzi.create({
        data: {
          sesiTauziId,
          programId,
          qiraahId: resolvedQiraahId,
          pertanyaan,
          urutan: urutan || 1,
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
    });

    return NextResponse.json(newSoal, { status: 201 });
  } catch (error: unknown) {
    console.error("Error creating soal:", error);
    const errObj = error as { code?: string; message?: string };
    if (errObj?.code === "P2002") {
      return NextResponse.json({ error: "Nomor urutan soal sudah dipakai di program & sesi ini." }, { status: 400 });
    }
    return NextResponse.json({ error: errObj?.message || "Gagal membuat soal" }, { status: 500 });
  }
}
