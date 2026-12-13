export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { checkPermission, hasAnyPermission } from "@/lib/permission";
import { getProgramCatalog } from "@/lib/app-data";
import { getTodayWibString, parseWibDateString } from "@/lib/absensi";

function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function getNowMinutesWib(): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const h = parseInt(parts.find((p) => p.type === "hour")?.value || "0", 10);
  const m = parseInt(parts.find((p) => p.type === "minute")?.value || "0", 10);
  return h * 60 + m;
}

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const canAccess = await hasAnyPermission(
      "absen_kelas",
      "absen_kelas_edit",
      "absen_kelas_koreksi"
    );
    if (!canAccess) {
      return NextResponse.json(
        { error: "Anda tidak memiliki izin mengakses Absen Kelas." },
        { status: 403 }
      );
    }

    const todayStr = getTodayWibString();
    const todayDate = parseWibDateString(todayStr);

    const [
      programList,
      globalSesi,
      sesiTambahan,
      taqwimConfig,
      taqwimTanggal,
      hariLibur,
      teachers,
      canEditPerm,
      hasKoreksiPerm,
    ] = await Promise.all([
      getProgramCatalog(),
      prisma.jadwalSesi.findMany({ where: { isActive: true }, orderBy: { sesi: "asc" } }),
      prisma.sesiTambahanProgram.findMany({ where: { isActive: true } }),
      prisma.sesiTaqwim.findFirst(),
      prisma.tanggalTaqwim.findMany({ orderBy: { tanggal: "asc" } }),
      prisma.hariLibur.findUnique({ where: { tanggal: todayDate } }),
      prisma.user.findMany({
        where: { isActive: true },
        select: { id: true, nama: true, role: true },
        orderBy: { nama: "asc" },
      }),
      checkPermission("absen_kelas_edit"),
      checkPermission("absen_kelas_koreksi"),
    ]);

    const isAdmin = session.role === "ADMIN";
    const canEdit = isAdmin || canEditPerm;
    const hasKoreksi = isAdmin || hasKoreksiPerm;
    const isTaqwimToday = Boolean(
      taqwimConfig?.isActive &&
        taqwimTanggal.some((t) => t.tanggal.toISOString().startsWith(todayStr))
    );

    const kelasNameMap = new Map<string, { nama: string; programId: string; programNama: string; kategori?: string }>();
    const hufadzClassIds = new Set<string>();
    const hufadzProgramIds = new Set<string>();
    for (const prog of programList) {
      const kat = (prog as any).kategori;
      if (kat === "HUFADZ") hufadzProgramIds.add(prog.id);
      for (const k of prog.kelasList) {
        kelasNameMap.set(k.id, {
          nama: k.nama,
          programId: prog.id,
          programNama: prog.nama_indo,
          kategori: kat,
        });
        if (kat === "HUFADZ") hufadzClassIds.add(k.id);
      }
    }

    let allowedClassIds: string[] | null = null;
    let teacherSessions: Array<{
      sesi: string;
      kelasId: string;
      kelasNama: string;
      isProgramLevel: boolean;
      programId?: string;
      programNama?: string;
    }> = [];

    if (!isAdmin) {
      const [ps, psp] = await Promise.all([
        prisma.pengajarSesi.findMany({
          where: { userId: session.userId },
          select: { kelasId: true, sesi: true },
        }),
        prisma.pengajarSesiProgram.findMany({
          where: { userId: session.userId },
          include: { program: { include: { kelasList: { select: { id: true } } } } },
        }),
      ]);

      if (ps.length > 0 || session.kelasId || psp.length > 0) {
        const allowed = new Set<string>(ps.map((p) => p.kelasId));
        if (session.kelasId) allowed.add(session.kelasId);
        for (const p of psp) {
          for (const k of p.program.kelasList) allowed.add(k.id);
        }
        allowedClassIds = Array.from(allowed);

        teacherSessions = ps.map((p) => {
          const info = kelasNameMap.get(p.kelasId);
          return {
            sesi: p.sesi,
            kelasId: p.kelasId,
            kelasNama: info?.nama || p.kelasId,
            isProgramLevel: false,
            programId: info?.programId,
            programNama: info?.programNama,
          };
        });

        for (const p of psp) {
          teacherSessions.push({
            sesi: p.sesi,
            kelasId: `PROGRAM_${p.programId}`,
            kelasNama: `Seluruh Program ${p.program.nama_indo}`,
            isProgramLevel: true,
            programId: p.programId,
            programNama: p.program.nama_indo,
          });
        }

        if (isTaqwimToday) {
          const isHufadzTs = (ts: { kelasId: string; programId?: string }) =>
            hufadzClassIds.has(ts.kelasId) ||
            (ts.programId ? hufadzProgramIds.has(ts.programId) : false);

          teacherSessions = teacherSessions.filter(
            (ts) => ts.sesi !== "SESI_1" || isHufadzTs(ts)
          );
          if (session.kelasId) {
            if (
              !teacherSessions.some(
                (ts) => ts.sesi === "SESI_1" && ts.kelasId === session.kelasId
              )
            ) {
              const info = kelasNameMap.get(session.kelasId);
              teacherSessions.push({
                sesi: "SESI_1",
                kelasId: session.kelasId,
                kelasNama: info?.nama || session.kelasId,
                isProgramLevel: false,
                programId: info?.programId,
                programNama: info?.programNama,
              });
            }
          }
        }
      }
    }

    // Auto-deteksi sesi & kelas aktif berdasarkan jam WIB sekarang
    const curVal = getNowMinutesWib();
    const activeSesisSet = new Set<string>();
    const activeSessionLabels: Record<string, string> = {};
    let nextSession: { sesi: string; label: string; jamBuka: string; jamTutup: string } | null = null;
    let minDiff = Infinity;

    const relevantProgramIds = new Set<string>();
    teacherSessions.forEach((ts) => {
      if (ts.programId) relevantProgramIds.add(ts.programId);
    });

    type EvalJadwal = {
      sesi: string;
      label: string;
      jamBuka: string;
      jamTutup: string;
      toleransiMenit: number;
      programId: string | null;
    };

    let evalList: EvalJadwal[] = [];
    if (relevantProgramIds.size === 0) {
      evalList = globalSesi.map((g) => ({
        sesi: g.sesi,
        label: g.label,
        jamBuka: g.jamBuka,
        jamTutup: g.jamTutup,
        toleransiMenit: g.toleransiMenit,
        programId: null,
      }));
    } else {
      relevantProgramIds.forEach((pid) => {
        const progRows: EvalJadwal[] = globalSesi.map((g) => ({
          sesi: g.sesi,
          label: g.label,
          jamBuka: g.jamBuka,
          jamTutup: g.jamTutup,
          toleransiMenit: g.toleransiMenit,
          programId: pid,
        }));
        sesiTambahan
          .filter((s) => s.programId === pid)
          .forEach((t) => {
            const idx = progRows.findIndex((r) => r.sesi === t.sesi);
            if (idx >= 0) {
              progRows[idx] = {
                ...progRows[idx],
                jamBuka: t.jamBuka,
                jamTutup: t.jamTutup,
                toleransiMenit: t.toleransiMenit,
              };
            } else {
              progRows.push({
                sesi: t.sesi,
                label: `Sesi ${t.sesi.replace("SESI_", "")}`,
                jamBuka: t.jamBuka,
                jamTutup: t.jamTutup,
                toleransiMenit: t.toleransiMenit,
                programId: pid,
              });
            }
          });
        evalList.push(...progRows);
      });
    }

    if (isTaqwimToday && taqwimConfig) {
      evalList = evalList
        .filter((j) => j.sesi === "SESI_1" || (j.programId && hufadzProgramIds.has(j.programId)))
        .map((j) =>
          j.sesi === "SESI_1" && (!j.programId || !hufadzProgramIds.has(j.programId))
            ? {
                ...j,
                jamBuka: taqwimConfig.jamBuka,
                jamTutup: taqwimConfig.jamTutup,
                toleransiMenit: taqwimConfig.toleransiMenit,
                label: "Sesi Taqwim",
              }
            : j
        );
    }

    for (const j of evalList) {
      const bukaVal = timeToMinutes(j.jamBuka);
      const baseTutup = timeToMinutes(j.jamTutup);
      const tutupVal = baseTutup + (j.toleransiMenit || 0);
      const crossMidnight = baseTutup < bukaVal || tutupVal >= 1440;
      const isActive = crossMidnight
        ? curVal >= bukaVal || curVal <= tutupVal % 1440
        : curVal >= bukaVal && curVal <= tutupVal;

      if (isActive) {
        activeSesisSet.add(j.sesi);
        activeSessionLabels[j.sesi] = j.label;
      } else if (bukaVal > curVal && bukaVal - curVal < minDiff) {
        minDiff = bukaVal - curVal;
        nextSession = {
          sesi: j.sesi,
          label: j.label,
          jamBuka: j.jamBuka,
          jamTutup: j.jamTutup,
        };
      }
    }

    const activeSesis = Array.from(activeSesisSet).sort(
      (a, b) =>
        parseInt(a.replace("SESI_", ""), 10) - parseInt(b.replace("SESI_", ""), 10)
    );

    let recommendedSesi: string | null = activeSesis[0] || null;
    let recommendedKelasId: string | null = null;

    if (!isAdmin && teacherSessions.length > 0) {
      // Cari sesi aktif yang cocok dengan penugasan pengajar
      const matched = activeSesis
        .map((s) => teacherSessions.find((ts) => ts.sesi === s))
        .find(Boolean);
      if (matched) {
        recommendedSesi = matched.sesi;
        recommendedKelasId = matched.kelasId;
      } else {
        recommendedSesi = recommendedSesi || teacherSessions[0].sesi;
        recommendedKelasId = teacherSessions[0].kelasId;
      }
    } else if (isAdmin) {
      recommendedSesi = recommendedSesi || globalSesi[0]?.sesi || "SESI_1";
      recommendedKelasId = programList[0]?.kelasList[0]?.id || null;
    }

    return NextResponse.json({
      today: todayStr,
      nowMinutesWib: curVal,
      isAdmin,
      canEdit,
      hasKoreksi,
      isTaqwimToday,
      hariLibur: hariLibur
        ? {
            nama: hariLibur.nama,
            isSemuaSesi: hariLibur.isSemuaSesi,
            sesiLibur: hariLibur.sesiLibur,
          }
        : null,
      allowedClassIds,
      teacherSessions,
      teachers,
      programs: programList.map((p) => ({
        id: p.id,
        nama_indo: p.nama_indo,
        kategori: (p as any).kategori || "REGULER",
        kelasList: p.kelasList.map((k) => ({ id: k.id, nama: k.nama })),
      })),
      jadwalConfig: {
        globalSesi,
        sesiTambahan,
        taqwim: {
          config: taqwimConfig,
          tanggalList: taqwimTanggal.map((t) => t.tanggal.toISOString().split("T")[0]),
        },
      },
      autoDetect: {
        activeSesis,
        activeSessionLabels,
        recommendedSesi,
        recommendedKelasId,
        nextSession,
      },
    });
  } catch (error) {
    console.error("Error GET /api/mobile/civitas/absensi/kelas/context:", error);
    return NextResponse.json(
      { error: "Gagal memuat konteks Absen Kelas" },
      { status: 500 }
    );
  }
}
