export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { checkPermission, hasAnyPermission } from "@/lib/permission";
import { getTodayWibString, parseWibDateString } from "@/lib/absensi";

function shiftWibDateString(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().split("T")[0];
}

function sesiOrder(sesi: string): number {
  const n = parseInt(sesi.replace("SESI_", ""), 10);
  return Number.isNaN(n) ? 999 : n;
}

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const canAccess = await hasAnyPermission("jadwal_saya", "jadwal_saya_edit");
    if (!canAccess) {
      return NextResponse.json(
        { error: "Anda tidak memiliki izin mengakses Jadwal Saya." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const daysCount = Math.min(14, Math.max(1, parseInt(searchParams.get("days") || "7", 10) || 7));

    const todayWibStr = getTodayWibString();
    const dateStrings: string[] = [];
    for (let i = 0; i < daysCount; i++) {
      dateStrings.push(shiftWibDateString(todayWibStr, i));
    }
    const startDate = parseWibDateString(dateStrings[0]);
    const endDate = parseWibDateString(dateStrings[dateStrings.length - 1]);

    const [
      globalSesi,
      pengajarSesi,
      pengajarSesiProgram,
      waliKelasData,
      allTaqwimDates,
      taqwimConfig,
      hariLiburList,
      canEdit,
    ] = await Promise.all([
      prisma.jadwalSesi.findMany({
        where: { isActive: true },
        orderBy: { sesi: "asc" },
      }),
      prisma.pengajarSesi.findMany({
        where: { userId: session.userId },
        include: {
          kelas: {
            include: { program: true },
          },
        },
      }),
      prisma.pengajarSesiProgram.findMany({
        where: { userId: session.userId },
        include: { program: true },
      }),
      session.kelasId
        ? prisma.kelas.findUnique({
            where: { id: session.kelasId },
            include: { program: true },
          })
        : Promise.resolve(null),
      prisma.tanggalTaqwim.findMany({ orderBy: { tanggal: "asc" } }),
      prisma.sesiTaqwim.findFirst(),
      prisma.hariLibur.findMany({
        where: { tanggal: { gte: startDate, lte: endDate } },
      }),
      checkPermission("jadwal_saya_edit"),
    ]);

    const programIds = new Set<string>();
    pengajarSesi.forEach((p) => {
      if (p.kelas?.programId) programIds.add(p.kelas.programId);
    });
    pengajarSesiProgram.forEach((p) => programIds.add(p.programId));
    if (waliKelasData?.programId) programIds.add(waliKelasData.programId);

    const sesiTambahan =
      programIds.size > 0
        ? await prisma.sesiTambahanProgram.findMany({
            where: {
              programId: { in: Array.from(programIds) },
              isActive: true,
            },
          })
        : [];

    const taqwimDateSet = new Set(
      allTaqwimDates.map((t) => t.tanggal.toISOString().split("T")[0])
    );
    const liburByDate = new Map(
      hariLiburList.map((h) => [h.tanggal.toISOString().split("T")[0], h])
    );

    const allSesiKeys = new Set<string>(globalSesi.map((s) => s.sesi));
    sesiTambahan.forEach((s) => allSesiKeys.add(s.sesi));
    pengajarSesi.forEach((p) => allSesiKeys.add(p.sesi));
    pengajarSesiProgram.forEach((p) => allSesiKeys.add(p.sesi));
    const sortedSesiKeys = Array.from(allSesiKeys).sort(
      (a, b) => sesiOrder(a) - sesiOrder(b)
    );

    const days = dateStrings.map((dateStr) => {
      const taqwimHariIni = Boolean(taqwimConfig?.isActive && taqwimDateSet.has(dateStr));
      const liburRecord = liburByDate.get(dateStr) || null;
      const isSesiLiburOnDay = (sesi: string) => {
        if (!liburRecord) return false;
        if (liburRecord.isSemuaSesi) return true;
        return liburRecord.sesiLibur.includes(sesi as any);
      };

      const slots: Array<{
        sesi: string;
        label: string;
        jamBuka: string;
        jamTutup: string;
        toleransiMenit: number;
        kelasId: string | null;
        kelasNama: string | null;
        programId: string | null;
        programNama: string | null;
        isProgramLevel: boolean;
        isAssigned: boolean;
        isTaqwim: boolean;
        isLibur: boolean;
        keterangan: string | null;
      }> = [];

      for (const sesi of sortedSesiKeys) {
        const liburFlag = isSesiLiburOnDay(sesi);
        const gs = globalSesi.find((g) => g.sesi === sesi);
        const defaultLabel = gs?.label || `Sesi ${sesi.replace("SESI_", "")}`;

        const matchedPs = pengajarSesi.filter((p) => p.sesi === sesi);
        const matchedPsp = pengajarSesiProgram.filter((p) => p.sesi === sesi);

        // Hari Taqwim: SESI_1 non-Hufadz diganti Sesi Taqwim untuk Wali Kelas
        if (sesi === "SESI_1" && taqwimHariIni && taqwimConfig) {
          // Pertahankan sesi Hufadz bila ada
          const hufadzPs = matchedPs.filter(
            (p) => (p.kelas?.program as any)?.kategori === "HUFADZ"
          );
          const hufadzPsp = matchedPsp.filter(
            (p) => (p.program as any)?.kategori === "HUFADZ"
          );

          for (const hp of hufadzPs) {
            const st = sesiTambahan.find(
              (s) => s.sesi === sesi && s.programId === hp.kelas.programId
            );
            slots.push({
              sesi,
              label: defaultLabel,
              jamBuka: st?.jamBuka || gs?.jamBuka || "",
              jamTutup: st?.jamTutup || gs?.jamTutup || "",
              toleransiMenit: st?.toleransiMenit ?? gs?.toleransiMenit ?? 15,
              kelasId: hp.kelasId,
              kelasNama: hp.kelas.nama,
              programId: hp.kelas.programId,
              programNama: hp.kelas.program?.nama_indo || null,
              isProgramLevel: false,
              isAssigned: true,
              isTaqwim: false,
              isLibur: liburFlag,
              keterangan: liburFlag ? `Libur: ${liburRecord?.nama}` : null,
            });
          }

          for (const hpp of hufadzPsp) {
            const st = sesiTambahan.find(
              (s) => s.sesi === sesi && s.programId === hpp.programId
            );
            slots.push({
              sesi,
              label: defaultLabel,
              jamBuka: st?.jamBuka || gs?.jamBuka || "",
              jamTutup: st?.jamTutup || gs?.jamTutup || "",
              toleransiMenit: st?.toleransiMenit ?? gs?.toleransiMenit ?? 15,
              kelasId: `PROGRAM_${hpp.programId}`,
              kelasNama: `Seluruh Program ${hpp.program.nama_indo}`,
              programId: hpp.programId,
              programNama: hpp.program.nama_indo,
              isProgramLevel: true,
              isAssigned: true,
              isTaqwim: false,
              isLibur: liburFlag,
              keterangan: liburFlag ? `Libur: ${liburRecord?.nama}` : null,
            });
          }

          if (waliKelasData) {
            slots.push({
              sesi,
              label: "Sesi Taqwim",
              jamBuka: taqwimConfig.jamBuka,
              jamTutup: taqwimConfig.jamTutup,
              toleransiMenit: taqwimConfig.toleransiMenit,
              kelasId: waliKelasData.id,
              kelasNama: waliKelasData.nama,
              programId: waliKelasData.programId,
              programNama: waliKelasData.program?.nama_indo || null,
              isProgramLevel: false,
              isAssigned: true,
              isTaqwim: true,
              isLibur: liburFlag,
              keterangan: liburFlag
                ? `Libur: ${liburRecord?.nama}`
                : "Otomatis ditugaskan (Wali Kelas)",
            });
          } else if (hufadzPs.length === 0 && hufadzPsp.length === 0) {
            slots.push({
              sesi,
              label: "Sesi Taqwim",
              jamBuka: taqwimConfig.jamBuka,
              jamTutup: taqwimConfig.jamTutup,
              toleransiMenit: taqwimConfig.toleransiMenit,
              kelasId: null,
              kelasNama: null,
              programId: null,
              programNama: null,
              isProgramLevel: false,
              isAssigned: false,
              isTaqwim: true,
              isLibur: liburFlag,
              keterangan: "Ditiadakan (Hari Taqwim)",
            });
          }
          continue;
        }

        // Sesi normal: ambil SEMUA penugasan kelas + level program
        let addedForSesi = 0;

        for (const ps of matchedPs) {
          const st = sesiTambahan.find(
            (s) => s.sesi === sesi && s.programId === ps.kelas.programId
          );
          const jamBuka = st?.jamBuka || gs?.jamBuka || "";
          const jamTutup = st?.jamTutup || gs?.jamTutup || "";
          const toleransiMenit = st?.toleransiMenit ?? gs?.toleransiMenit ?? 15;
          if (!jamBuka || !jamTutup) continue;

          slots.push({
            sesi,
            label: defaultLabel,
            jamBuka,
            jamTutup,
            toleransiMenit,
            kelasId: ps.kelasId,
            kelasNama: ps.kelas.nama,
            programId: ps.kelas.programId,
            programNama: ps.kelas.program?.nama_indo || null,
            isProgramLevel: false,
            isAssigned: true,
            isTaqwim: false,
            isLibur: liburFlag,
            keterangan: liburFlag ? `Libur: ${liburRecord?.nama}` : null,
          });
          addedForSesi++;
        }

        for (const psp of matchedPsp) {
          const st = sesiTambahan.find(
            (s) => s.sesi === sesi && s.programId === psp.programId
          );
          const jamBuka = st?.jamBuka || gs?.jamBuka || "";
          const jamTutup = st?.jamTutup || gs?.jamTutup || "";
          const toleransiMenit = st?.toleransiMenit ?? gs?.toleransiMenit ?? 15;
          if (!jamBuka || !jamTutup) continue;

          slots.push({
            sesi,
            label: defaultLabel,
            jamBuka,
            jamTutup,
            toleransiMenit,
            kelasId: `PROGRAM_${psp.programId}`,
            kelasNama: `Seluruh Program ${psp.program.nama_indo}`,
            programId: psp.programId,
            programNama: psp.program.nama_indo,
            isProgramLevel: true,
            isAssigned: true,
            isTaqwim: false,
            isLibur: liburFlag,
            keterangan: liburFlag ? `Libur: ${liburRecord?.nama}` : null,
          });
          addedForSesi++;
        }

        // Jika tidak ada kelas di sesi global, tetap tampilkan sebagai slot kosong (untuk tampilan Jadwal Saya)
        if (addedForSesi === 0 && gs) {
          slots.push({
            sesi,
            label: defaultLabel,
            jamBuka: gs.jamBuka,
            jamTutup: gs.jamTutup,
            toleransiMenit: gs.toleransiMenit,
            kelasId: null,
            kelasNama: null,
            programId: null,
            programNama: null,
            isProgramLevel: false,
            isAssigned: false,
            isTaqwim: false,
            isLibur: liburFlag,
            keterangan: liburFlag ? `Libur: ${liburRecord?.nama}` : null,
          });
        }
      }

      return {
        tanggal: dateStr,
        isTaqwim: taqwimHariIni,
        hariLibur: liburRecord
          ? {
              nama: liburRecord.nama,
              isSemuaSesi: liburRecord.isSemuaSesi,
              sesiLibur: liburRecord.sesiLibur,
            }
          : null,
        slots,
      };
    });

    const taqwimInfo =
      waliKelasData && taqwimConfig
        ? {
            isActive: taqwimConfig.isActive,
            jamBuka: taqwimConfig.jamBuka,
            jamTutup: taqwimConfig.jamTutup,
            kelasId: waliKelasData.id,
            kelasNama: waliKelasData.nama,
            dates: allTaqwimDates.map((d) => d.tanggal.toISOString().split("T")[0]),
          }
        : null;

    return NextResponse.json({
      today: todayWibStr,
      canEdit: session.role === "ADMIN" || canEdit,
      waliKelas: waliKelasData
        ? {
            id: waliKelasData.id,
            nama: waliKelasData.nama,
            programNama: waliKelasData.program?.nama_indo || null,
          }
        : null,
      taqwimInfo,
      days,
    });
  } catch (error) {
    console.error("Error GET /api/mobile/civitas/jadwal-saya:", error);
    return NextResponse.json(
      { error: "Gagal memuat jadwal mengajar" },
      { status: 500 }
    );
  }
}
