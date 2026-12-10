import prisma from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { hasAnyPermission } from "@/lib/permission";
import { normalizeSiakadKategori } from "@/lib/program-sync";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getSession();
  
  const { searchParams } = new URL(req.url);
  const bypassFilter = searchParams.get("bypassFilter") === "true";
  
  // Periksa izin akses CBT / Divisi Tauzi' untuk bypass filter
  let hasCbtAccess = session?.role === "ADMIN";
  if (!hasCbtAccess && session && bypassFilter) {
    hasCbtAccess = await hasAnyPermission(
      "ujian_usbu",
      "tauzi_sesi",
      "tauzi_soal",
      "tauzi_hasil",
      "tauzi_nilai",
      "tauzi"
    );
  }

  // Jika dia bukan super admin (dan tidak punya izin bypass), filter program berdasarkan kewenangan mengajarnya
  let whereClause: any = {};
  if (session && !hasCbtAccess) {
    const orConditions = [];
    
    if (session.kelasId) {
      orConditions.push({ kelasList: { some: { id: session.kelasId } } });
    }
    
    // Check if they are teaching specific programs
    orConditions.push({ pengajarSesiProgramList: { some: { userId: session.userId } } });
    
    whereClause = { OR: orConditions };
  }

  const programs = await prisma.program.findMany({
    where: whereClause,
    include: {
      programMapels: {
        include: { mapel: true },
        orderBy: { urutan: "asc" },
      },
      _count: { select: { riwayatRecords: true } },
    },
    orderBy: { nama_indo: "asc" },
  });

  return NextResponse.json(programs);
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { nama_indo, nama_arab, kkm, kategori, durasiBulan } = body;

    if (!nama_indo?.trim() || !nama_arab?.trim() || kkm == null) {
      return NextResponse.json({ error: "Semua field wajib diisi." }, { status: 400 });
    }

    const existing = await prisma.program.findUnique({ where: { nama_indo: nama_indo.trim() } });
    if (existing) {
      return NextResponse.json({ error: "Nama program sudah digunakan." }, { status: 400 });
    }

    const parsedDurasi = durasiBulan != null ? Math.max(1, Number(durasiBulan) || 1) : 1;

    const program = await prisma.program.create({
      data: {
        nama_indo: nama_indo.trim(),
        nama_arab: nama_arab.trim(),
        kkm: Number(kkm),
        kategori: normalizeSiakadKategori(kategori),
        durasiBulan: parsedDurasi,
      },
    });

    return NextResponse.json({ success: true, program });
  } catch (error) {
    console.error("Error creating program:", error);
    return NextResponse.json({ error: "Gagal membuat program." }, { status: 500 });
  }
}
