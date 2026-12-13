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

function sesiSortOrder(sesi: string): number {
  const n = parseInt(sesi.replace("SESI_", ""), 10);
  return Number.isNaN(n) ? 999 : n;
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
      globalSesiRaw,
      sesiTambahanRaw,
      taqwimConfig,
      taqwimTanggal,
      hariLibur,
      teachers,
      canEditPerm,
      hasKoreksiPerm,
    ] = await Promise.all([
      getProgramCatalog(),
      prisma.jadwalSesi.findMany({ where: { isActive: true } }),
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

    const globalSesi = [...globalSesiRaw].sort(
      (a, b) => sesiSortOrder(a.sesi) - sesiSortOrder(b.sesi)
    );
    const sesiTambahan = [...sesiTambahanRaw].sort(
      (a, b) => sesiSortOrder(a.sesi) - sesiSortOrder(b.sesi)
    );

    const isAdmin = session.role === "ADMIN";
    const canEdit = isAdmin || canEditPerm;
    const hasKoreksi = isAdmin || hasKoreksiPerm;
    const isTaqwimToday = Boolean(
      taqwimConfig?.isActive &&
        taqwimTanggal.some((t) => t.tanggal.toISOString().startsWith(todayStr))
    );

    const kelasNameMap = new Map<
      string,
      { nama: string; programId: string; programNama: string; kategori: string }
    >();
    const hufadzClassIds = new Set<string>();
    const hufadzProgramIds = new Set<string>();
    for (const prog of programList) {
      const kat = (prog as any).kategori || "REGULER";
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

    const isHufadzTs = (ts: { kelasId: string; programId?: string }) =>
      hufadzClassIds.has(ts.kelasId) ||
      (ts.programId ? hufadzProgramIds.has(ts.programId) : false);

    type TeacherSessionItem = {
      sesi: string;
      kelasId: string;
      kelasNama: string;
      isProgramLevel: boolean;
      isHufadz: boolean;
      programId?: string;
      programNama?: string;
    };

    let allowedClassIds: string[] | null = null;
    let teacherSessions: TeacherSessionItem[] = [];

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
          isHufadz: info?.kategori === "HUFADZ",
          programId: info?.programId,
          programNama: info?.programNama,
        };
      });

      for (const p of psp) {
        const isHufadz = (p.program as any).kategori === "HUFADZ";
        teacherSessions.push({
          sesi: p.sesi,
          kelasId: `PROGRAM_${p.programId}`,
          kelasNama: `Seluruh Program ${p.program.nama_indo}`,
          isProgramLevel: true,
          isHufadz,
          programId: p.programId,
          programNama: p.program.nama_indo,
        });
      }

      // Override Taqwim (hanya non-Hufadz; sesi Markaz Hufadz dipertahankan)
      if (isTaqwimToday) {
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
              isHufadz: info?.kategori === "HUFADZ",
              programId: info?.programId,
              programNama: info?.programNama,
            });
          }
        }
      }

      teacherSessions.sort(
        (a, b) =>
          sesiSortOrder(a.sesi) - sesiSortOrder(b.sesi) ||
          a.kelasId.localeCompare(b.kelasId)
      );
    }

    const hufadzSessions = teacherSessions.filter((ts) => ts.isHufadz);
    const regularSessions = teacherSessions.filter((ts) => !ts.isHufadz);
    const hasHufadzSchedule = !isAdmin && hufadzSessions.length > 0;
    const isPureHufadzTeacher = hasHufadzSchedule && regularSessions.length === 0;

    // Evaluasi jendela sesi aktif WIB (mendukung SESI_1..SESI_10+, sesiTambahan, & Taqwim)
    const curVal = getNowMinutesWib();

    const resolveWindowFor = (sesi: string, programId: string | null) => {
      const isHufadzProg = programId ? hufadzProgramIds.has(programId) : false;
      if (isTaqwimToday && taqwimConfig && sesi === "SESI_1" && !isHufadzProg) {
        return {
          sesi,
          label: "Sesi Taqwim",
          jamBuka: taqwimConfig.jamBuka,
          jamTutup: taqwimConfig.jamTutup,
          toleransiMenit: taqwimConfig.toleransiMenit,
        };
      }
      if (programId) {
        const st = sesiTambahan.find(
          (s) => s.sesi === sesi && s.programId === programId
        );
        if (st) {
          return {
            sesi,
            label: `Sesi ${sesi.replace("SESI_", "")}`,
            jamBuka: st.jamBuka,
            jamTutup: st.jamTutup,
            toleransiMenit: st.toleransiMenit,
          };
        }
      }
      const gs = globalSesi.find((g) => g.sesi === sesi);
      if (gs) {
        return {
          sesi,
          label: gs.label || `Sesi ${sesi.replace("SESI_", "")}`,
          jamBuka: gs.jamBuka,
          jamTutup: gs.jamTutup,
          toleransiMenit: gs.toleransiMenit,
        };
      }
      return null;
    };

    const isWindowActive = (w: {
      jamBuka: string;
      jamTutup: string;
      toleransiMenit: number;
    }) => {
      const bukaVal = timeToMinutes(w.jamBuka);
      const baseTutup = timeToMinutes(w.jamTutup);
      const tutupVal = baseTutup + (w.toleransiMenit || 0);
      const crossMidnight = baseTutup < bukaVal || tutupVal >= 1440;
      return crossMidnight
        ? curVal >= bukaVal || curVal <= tutupVal % 1440
        : curVal >= bukaVal && curVal <= tutupVal;
    };

    type EvalJadwal = {
      sesi: string;
      label: string;
      jamBuka: string;
      jamTutup: string;
      toleransiMenit: number;
      programId: string | null;
    };

    const relevantProgramIds = new Set<string>();
    regularSessions.forEach((ts) => {
      if (ts.programId) relevantProgramIds.add(ts.programId);
    });

    let evalList: EvalJadwal[] = [];
    if (relevantProgramIds.size === 0) {
      evalList = globalSesi.map((g) => ({
        sesi: g.sesi,
        label: g.label || `Sesi ${g.sesi.replace("SESI_", "")}`,
        jamBuka: g.jamBuka,
        jamTutup: g.jamTutup,
        toleransiMenit: g.toleransiMenit,
        programId: null,
      }));
      // Sertakan semua sesiTambahan aktif (termasuk Sesi 7-10+)
      sesiTambahan.forEach((t) => {
        evalList.push({
          sesi: t.sesi,
          label: `Sesi ${t.sesi.replace("SESI_", "")}`,
          jamBuka: t.jamBuka,
          jamTutup: t.jamTutup,
          toleransiMenit: t.toleransiMenit,
          programId: t.programId,
        });
      });
    } else {
      relevantProgramIds.forEach((pid) => {
        const progRows: EvalJadwal[] = globalSesi.map((g) => ({
          sesi: g.sesi,
          label: g.label || `Sesi ${g.sesi.replace("SESI_", "")}`,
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
      // Tambahkan sesiTambahan program lain (untuk Badal/Asisten pada sesi 7-10+)
      sesiTambahan
        .filter((s) => !relevantProgramIds.has(s.programId))
        .forEach((t) => {
          evalList.push({
            sesi: t.sesi,
            label: `Sesi ${t.sesi.replace("SESI_", "")}`,
            jamBuka: t.jamBuka,
            jamTutup: t.jamTutup,
            toleransiMenit: t.toleransiMenit,
            programId: t.programId,
          });
        });
    }

    if (isTaqwimToday && taqwimConfig) {
      evalList = evalList
        .filter((j) => j.sesi === "SESI_1")
        .map((j) => ({
          ...j,
          jamBuka: taqwimConfig.jamBuka,
          jamTutup: taqwimConfig.jamTutup,
          toleransiMenit: taqwimConfig.toleransiMenit,
          label: "Sesi Taqwim",
        }));
    }

    const activeSesisSet = new Set<string>();
    const activeSessionLabels: Record<string, string> = {};
    let nextSession: {
      sesi: string;
      label: string;
      jamBuka: string;
      jamTutup: string;
    } | null = null;
    let minDiff = Infinity;

    for (const j of evalList) {
      if (isWindowActive(j)) {
        activeSesisSet.add(j.sesi);
        activeSessionLabels[j.sesi] = j.label;
      } else {
        const bukaVal = timeToMinutes(j.jamBuka);
        if (bukaVal > curVal && bukaVal - curVal < minDiff) {
          minDiff = bukaVal - curVal;
          nextSession = {
            sesi: j.sesi,
            label: j.label,
            jamBuka: j.jamBuka,
            jamTutup: j.jamTutup,
          };
        }
      }
    }

    const activeSesis = Array.from(activeSesisSet).sort(
      (a, b) => sesiSortOrder(a) - sesiSortOrder(b)
    );
    const isResting =
      (hariLibur?.isSemuaSesi === true) ||
      (activeSesis.length === 0 && nextSession === null);

    // Cari penugasan reguler yang jendelanya sendiri sedang terbuka
    let initialRegularAssignment: TeacherSessionItem | null = null;
    if (!isAdmin && activeSesis.length > 0) {
      const candidates = regularSessions
        .filter((ts) => activeSesis.includes(ts.sesi))
        .filter((ts) => {
          const w = resolveWindowFor(ts.sesi, ts.programId || null);
          return w ? isWindowActive(w) : false;
        })
        .sort((a, b) => sesiSortOrder(a.sesi) - sesiSortOrder(b.sesi));
      if (candidates.length > 0) {
        initialRegularAssignment = candidates[0];
      }
    }

    const recommendedSesi = initialRegularAssignment
      ? initialRegularAssignment.sesi
      : activeSesis[0] || (isAdmin ? globalSesi[0]?.sesi || "SESI_1" : null);
    const recommendedKelasId = initialRegularAssignment
      ? initialRegularAssignment.kelasId
      : isAdmin
      ? programList[0]?.kelasList[0]?.id || null
      : null;

    return NextResponse.json({
      today: todayStr,
      nowMinutesWib: curVal,
      isAdmin,
      canEdit,
      hasKoreksi,
      isTaqwimToday,
      hasHufadzSchedule,
      isPureHufadzTeacher,
      hariLibur: hariLibur
        ? {
            nama: hariLibur.nama,
            isSemuaSesi: hariLibur.isSemuaSesi,
            sesiLibur: hariLibur.sesiLibur,
          }
        : null,
      allowedClassIds,
      teacherSessions,
      hufadzSessions,
      regularSessions,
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
          tanggalList: taqwimTanggal.map((t) =>
            t.tanggal.toISOString().split("T")[0]
          ),
        },
      },
      autoDetect: {
        activeSesis,
        activeSessionLabels,
        isResting,
        recommendedSesi,
        recommendedKelasId,
        initialRegularAssignment,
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
