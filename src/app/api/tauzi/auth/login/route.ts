import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { createTauziSession } from "@/lib/tauzi-auth";
import { resolveActiveRiwayatSantri } from "@/lib/program-change";
import { buildProgramMaps, resolveProgramSiakad } from "@/lib/program-resolve";
import { syncProgramsFromPpdb } from "@/lib/program-sync";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { nis } = body;

    if (!nis) {
      return NextResponse.json({ error: "NIS wajib diisi" }, { status: 400 });
    }

    const cleanNis = nis.trim();

    // 1. Cari santri internal
    const santri = await prisma.santriInternal.findUnique({
      where: { id: cleanNis },
    });

    if (!santri) {
      return NextResponse.json({ error: "Santri dengan NIS tersebut tidak ditemukan" }, { status: 404 });
    }

    // 2. Cek apakah ada sesi tauzi yang aktif
    const activeSesiList = await prisma.sesiTauzi.findMany({
      where: { isActive: true },
      take: 1,
    });

    if (activeSesiList.length === 0) {
      return NextResponse.json(
        { error: "Belum ada sesi tes tauzi yang dibuka saat ini" },
        { status: 403 }
      );
    }

    const sesiTauzi = activeSesiList[0];
    let programId: string | undefined;

    // Cek apakah sudah pernah membuat peserta tauzi di database
    let peserta = await prisma.pesertaTauzi.findUnique({
      where: {
        sesiTauziId_santriId: {
          sesiTauziId: sesiTauzi.id,
          santriId: santri.id,
        },
      },
    });

    if (peserta) {
      programId = peserta.programId;
    } else {
      // Prioritaskan riwayat aktif di SIAKAD (urut nomor Duf'ah, bukan lexicographical)
      const latestRiwayat = await resolveActiveRiwayatSantri(santri.id);
      if (latestRiwayat?.programId) {
        programId = latestRiwayat.programId;
      }

      // Fallback: ambil & resolve langsung dari PPDB bila lokal belum punya programId
      if (!programId) {
        try {
          const PPDB_BASE_URL = process.env.PPDB_BASE_URL || "https://ppdb.markazarabiyah.site";
          const PPDB_API_KEY = process.env.PPDB_SIAKAD_API_KEY || "";

          const ppdbRes = await fetch(
            `${PPDB_BASE_URL}/api/integrasi/siakad/status?nis=${encodeURIComponent(santri.id)}`,
            {
              method: "GET",
              headers: { "x-api-key": PPDB_API_KEY, Accept: "application/json" },
              signal: AbortSignal.timeout(5000),
            }
          );

          if (ppdbRes.ok) {
            const ppdbData = await ppdbRes.json();
            const progName = ppdbData?.data?.programAktif;
            const siakadProgName = ppdbData?.data?.siakadProgramNama;
            const kategoriProgram = ppdbData?.data?.kategoriProgram;
            if (progName || siakadProgName || kategoriProgram) {
              let allProgs = await prisma.program.findMany({
                select: { id: true, nama_indo: true, kategori: true },
              });
              let resolved = resolveProgramSiakad(
                buildProgramMaps(allProgs),
                progName,
                kategoriProgram,
                siakadProgName
              );
              if (!resolved && (progName || siakadProgName)) {
                await syncProgramsFromPpdb();
                allProgs = await prisma.program.findMany({
                  select: { id: true, nama_indo: true, kategori: true },
                });
                resolved = resolveProgramSiakad(
                  buildProgramMaps(allProgs),
                  progName,
                  kategoriProgram,
                  siakadProgName
                );
              }
              if (resolved) programId = resolved;
            }
          }
        } catch (e) {
          console.error("Gagal konek PPDB saat login tauzi:", e);
        }
      }
    }

    // Jika final programId kosong, santri ditolak masuk karena belum tentukan pilihan
    if (!programId) {
      return NextResponse.json(
        {
          error:
            "Program belum ditentukan. Silakan login ke Portal Siakad Santri untuk memilih Program Tes Tauzi` Anda.",
        },
        { status: 403 }
      );
    }

    // Auto assign peserta jika blm ada
    if (!peserta) {
      peserta = await prisma.pesertaTauzi.create({
        data: {
          sesiTauziId: sesiTauzi.id,
          santriId: santri.id,
          programId,
        },
      });
    }

    await createTauziSession({
      santriId: santri.id,
      nama: santri.nama || "Santri Baru",
      sesiTauziId: sesiTauzi.id,
      pesertaId: peserta.id,
      programId,
    });

    return NextResponse.json({
      success: true,
      requiresProgramSelection: false,
      redirect: "/tauzi/ujian",
    });
  } catch (error) {
    console.error("Error in Tauzi login:", error);
    return NextResponse.json({ error: "Terjadi kesalahan sistem" }, { status: 500 });
  }
}
