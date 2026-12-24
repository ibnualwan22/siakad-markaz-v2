import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";
import { getActiveDufahName } from "@/lib/absensi";
import prisma from "@/lib/prisma";
import {
  TIPE_SOAL_LABELS,
  evaluateMapelRegulasi,
  type QismEvalResult,
} from "@/lib/regulasi-soal-usbu";

export const dynamic = "force-dynamic";

type QcMapelStatus =
  | "SESUAI"
  | "KOSONG"
  | "KURANG"
  | "OVER"
  | "TIDAK_SESUAI"
  | "DI_LUAR_PANDUAN";

type QcMapelRow = {
  mapelId: string;
  mapelNama: string;
  hasRegulasi: boolean;
  totalSoal: number;
  targetTotalSoal: number;
  totalBobot: number;
  targetTotalBobot: number;
  status: QcMapelStatus;
  issues: string[];
  qisms: QismEvalResult[];
  extraSoals: { tipeSoal: string; tipeLabel: string; count: number; bobot: number }[];
};

type QcProgramRow = {
  programId: string;
  programNama: string;
  kategori: string;
  isAkbarnas: boolean;
  bulanKe: number;
  isCompliant: boolean;
  totalMapel: number;
  mapelSesuaiCount: number;
  mapelBelumSesuaiCount: number;
  totalSoal: number;
  targetTotalSoal: number;
  totalBobot: number;
  targetTotalBobot: number;
  mapels: QcMapelRow[];
};

function matchesUsbu(usbuBerlaku: string | null | undefined, targetUsbu: number): boolean {
  const allowed = (usbuBerlaku || "1,2")
    .split(",")
    .map((x) => Number(x.trim()));
  return allowed.includes(targetUsbu);
}

function fmtNum(n: number): string {
  return Number.isInteger(n) ? String(n) : Number(n.toFixed(2)).toString();
}

function toIsoDate(d: Date | null | undefined): string | null {
  if (!d) return null;
  return new Date(d).toISOString().slice(0, 10);
}

export async function GET(req: Request) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!(await checkPermission("ujian_usbu"))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const filterProgramId = searchParams.get("programId") || "ALL";
    const usbuParam = searchParams.get("usbuKe");

    // 1. Baca konteks Duf'ah & Usbu' aktif dari admin/dufah
    const activeDufahName = await getActiveDufahName();
    const dufah = activeDufahName
      ? await prisma.dufah.findUnique({ where: { nama: activeDufahName } })
      : null;

    const akbarnasBulan: 1 | 2 = dufah?.akbarnasBulan === 1 ? 1 : 2;
    const now = Date.now();

    const isWindowActive = (
      startDay: Date | null | undefined,
      endDay: Date | null | undefined,
      active: boolean | undefined,
    ) => {
      if (!active) return false;
      const start = startDay ? new Date(startDay).getTime() : 0;
      const end = endDay ? new Date(endDay).getTime() + 86399999 : Infinity;
      return now >= start && now <= end;
    };

    let activeUsbuFromDufah = 0;
    let activeUsbuLabel = "Di Luar Jadwal Usbu'";

    if (dufah) {
      if (isWindowActive(dufah.usbu1StartDate, dufah.usbu1EndDate, dufah.usbu1Active)) {
        activeUsbuFromDufah = 1;
        activeUsbuLabel = "Usbu' 1";
      } else if (isWindowActive(dufah.usbu2StartDate, dufah.usbu2EndDate, dufah.usbu2Active)) {
        activeUsbuFromDufah = 2;
        activeUsbuLabel = "Usbu' 2";
      } else if (isWindowActive(dufah.usbu3StartDate, dufah.usbu3EndDate, dufah.usbu3Active)) {
        activeUsbuFromDufah = 3;
        activeUsbuLabel = "Usbu' 3 (Nihai)";
      }
    }

    // Fallback default bila saat ini sedang jeda antar-usbu': pilih usbu aktif terdekat berikutnya
    let defaultUsbu = activeUsbuFromDufah;
    if (defaultUsbu === 0 && dufah) {
      const candidates: { usbu: number; start: number; active: boolean }[] = [
        { usbu: 1, start: dufah.usbu1StartDate ? new Date(dufah.usbu1StartDate).getTime() : 0, active: dufah.usbu1Active },
        { usbu: 2, start: dufah.usbu2StartDate ? new Date(dufah.usbu2StartDate).getTime() : 0, active: dufah.usbu2Active },
        { usbu: 3, start: dufah.usbu3StartDate ? new Date(dufah.usbu3StartDate).getTime() : 0, active: dufah.usbu3Active },
      ].filter((c) => c.active);

      const upcoming = candidates.find((c) => c.start >= now);
      if (upcoming) {
        defaultUsbu = upcoming.usbu;
      } else if (candidates.length > 0) {
        defaultUsbu = candidates[candidates.length - 1].usbu;
      }
    }
    if (defaultUsbu !== 1 && defaultUsbu !== 2 && defaultUsbu !== 3) {
      defaultUsbu = 1;
    }

    const parsedUsbu = usbuParam && usbuParam !== "AUTO" ? Number(usbuParam) : defaultUsbu;
    const selectedUsbu =
      parsedUsbu === 1 || parsedUsbu === 2 || parsedUsbu === 3 ? parsedUsbu : defaultUsbu;

    // 2. Ambil data Program, Regulasi Panduan, Soal Tercentang pada selectedUsbu, dan Orphan Soals
    const progWhere = filterProgramId !== "ALL" ? { id: filterProgramId } : undefined;

    const [programs, allRegulasi, assignedSoals, orphanSoalsRaw] = await Promise.all([
      prisma.program.findMany({
        where: progWhere,
        include: {
          programMapels: {
            include: { mapel: { select: { id: true, nama_indo: true } } },
            orderBy: { urutan: "asc" },
          },
        },
        orderBy: [{ kategori: "asc" }, { nama_indo: "asc" }],
      }),
      prisma.regulasiSoalUsbu.findMany({
        where: filterProgramId !== "ALL" ? { programId: filterProgramId } : undefined,
        include: { mapel: { select: { id: true, nama_indo: true } } },
        orderBy: [{ urutanQism: "asc" }],
      }),
      prisma.bankSoalUsbu.findMany({
        where: {
          ...(filterProgramId !== "ALL" ? { programId: filterProgramId } : {}),
          usbuAssignments: { some: { usbuKe: selectedUsbu } },
        },
        select: {
          id: true,
          programId: true,
          mapelId: true,
          tipeSoal: true,
          bobot: true,
          bulanKe: true,
          mapel: { select: { id: true, nama_indo: true } },
        },
      }),
      prisma.bankSoalUsbu.findMany({
        where: {
          jenisSoalId: null,
          ...(filterProgramId !== "ALL" ? { programId: filterProgramId } : {}),
        },
        include: {
          mapel: { select: { nama_indo: true, nama_arab: true } },
          program: { select: { nama_indo: true } },
          usbuAssignments: true,
        },
      }),
    ]);

    // Indeksasi regulasi & soal per program
    const regByProg = new Map<string, typeof allRegulasi>();
    for (const r of allRegulasi) {
      const list = regByProg.get(r.programId) || [];
      list.push(r);
      regByProg.set(r.programId, list);
    }

    const soalsByProg = new Map<string, typeof assignedSoals>();
    for (const s of assignedSoals) {
      const list = soalsByProg.get(s.programId) || [];
      list.push(s);
      soalsByProg.set(s.programId, list);
    }

    const programRows: QcProgramRow[] = [];
    const programsWithoutGuide: { programId: string; programNama: string }[] = [];

    for (const prog of programs) {
      const isAkbarnas = prog.nama_indo.toLowerCase().includes("akbarnas");
      const effBulan = isAkbarnas ? akbarnasBulan : 1;

      const progRegsBulan = (regByProg.get(prog.id) || []).filter(
        (r) => r.bulanKe === effBulan,
      );
      const progActiveRegs = progRegsBulan.filter((r) =>
        matchesUsbu(r.usbuBerlaku, selectedUsbu),
      );
      const progSoals = soalsByProg.get(prog.id) || [];

      // Lewati program non-CBT (tidak punya panduan & tidak punya soal tercentang di usbu ini)
      if (progActiveRegs.length === 0 && progSoals.length === 0) {
        if (progRegsBulan.length > 0) {
          programsWithoutGuide.push({ programId: prog.id, programNama: prog.nama_indo });
        }
        continue;
      }

      // Peta urutan & nama mapel dari ProgramMapel
      const mapelOrder = new Map<string, number>();
      const mapelNames = new Map<string, string>();
      prog.programMapels.forEach((pm, idx) => {
        mapelOrder.set(pm.mapelId, pm.urutan ?? idx);
        mapelNames.set(pm.mapelId, pm.mapel.nama_indo);
      });

      const regByMapel = new Map<string, typeof progActiveRegs>();
      for (const r of progActiveRegs) {
        const list = regByMapel.get(r.mapelId) || [];
        list.push(r);
        regByMapel.set(r.mapelId, list);
        if (!mapelNames.has(r.mapelId)) {
          mapelNames.set(r.mapelId, r.mapel.nama_indo);
        }
      }

      const soalsByMapel = new Map<string, typeof progSoals>();
      for (const s of progSoals) {
        const list = soalsByMapel.get(s.mapelId) || [];
        list.push(s);
        soalsByMapel.set(s.mapelId, list);
        if (!mapelNames.has(s.mapelId)) {
          mapelNames.set(s.mapelId, s.mapel.nama_indo);
        }
      }

      const mapelIds = Array.from(
        new Set<string>([...regByMapel.keys(), ...soalsByMapel.keys()]),
      ).sort((a, b) => {
        // Prioritaskan mapel yang punya panduan di atas, lalu urutan ProgramMapel, lalu nama
        const aHas = regByMapel.has(a) ? 0 : 1;
        const bHas = regByMapel.has(b) ? 0 : 1;
        if (aHas !== bHas) return aHas - bHas;
        const oa = mapelOrder.get(a) ?? 999;
        const ob = mapelOrder.get(b) ?? 999;
        if (oa !== ob) return oa - ob;
        return (mapelNames.get(a) || "").localeCompare(mapelNames.get(b) || "");
      });

      const mapelRows: QcMapelRow[] = mapelIds.map((mapelId) => {
        const mapelNama = mapelNames.get(mapelId) || "Unknown";
        const rules = regByMapel.get(mapelId) || [];
        const soals = soalsByMapel.get(mapelId) || [];

        if (rules.length === 0) {
          // Mapel punya soal tercentang di Usbu' ini padahal tidak ada di panduan Usbu' ini
          const byType = new Map<string, { count: number; bobot: number }>();
          let totalBobot = 0;
          for (const s of soals) {
            const b = Number(s.bobot) || 0;
            totalBobot += b;
            const cur = byType.get(s.tipeSoal) || { count: 0, bobot: 0 };
            cur.count += 1;
            cur.bobot = Math.round((cur.bobot + b) * 100) / 100;
            byType.set(s.tipeSoal, cur);
          }
          totalBobot = Math.round(totalBobot * 100) / 100;
          const extraSoals = Array.from(byType.entries()).map(([tipeSoal, v]) => ({
            tipeSoal,
            tipeLabel: TIPE_SOAL_LABELS[tipeSoal] || tipeSoal,
            count: v.count,
            bobot: v.bobot,
          }));

          return {
            mapelId,
            mapelNama,
            hasRegulasi: false,
            totalSoal: soals.length,
            targetTotalSoal: 0,
            totalBobot,
            targetTotalBobot: 0,
            status: "DI_LUAR_PANDUAN",
            issues: [
              `Mapel ini tidak ada dalam panduan Usbu' ${selectedUsbu}, tetapi terdapat ${soals.length} soal tercentang (${fmtNum(totalBobot)} poin)`,
            ],
            qisms: [],
            extraSoals,
          };
        }

        const evalRes = evaluateMapelRegulasi(rules, soals);
        const issues: string[] = [];

        if (evalRes.totalSoal === 0) {
          issues.push(
            `Belum ada soal tercentang (target ${evalRes.targetTotalSoal} soal / ${fmtNum(evalRes.targetTotalBobot)} poin)`,
          );
        } else {
          for (const q of evalRes.qisms) {
            if (q.terpilihJumlah < q.targetJumlah) {
              issues.push(
                `Q${q.urutanQism} ${q.tipeLabel}: kurang (${q.terpilihJumlah}/${q.targetJumlah} soal)`,
              );
            } else if (q.terpilihJumlah > q.targetJumlah) {
              issues.push(
                `Q${q.urutanQism} ${q.tipeLabel}: melebihi target (${q.terpilihJumlah}/${q.targetJumlah} soal)`,
              );
            }
            if (q.bobotMismatchCount > 0) {
              issues.push(
                `Q${q.urutanQism} ${q.tipeLabel}: ${q.bobotMismatchCount} soal bobot beda dari panduan (@${fmtNum(q.targetBobot)}pt)`,
              );
            }
          }
          for (const e of evalRes.extraSoals) {
            issues.push(
              `${TIPE_SOAL_LABELS[e.tipeSoal] || e.tipeSoal}: ${e.count} soal di luar tipe panduan (${fmtNum(e.bobot)}pt)`,
            );
          }
          if (evalRes.isOver100) {
            issues.push(`Total bobot melebihi 100 (${fmtNum(evalRes.totalBobot)} poin)`);
          } else if (evalRes.totalBobot < evalRes.targetTotalBobot - 0.01) {
            issues.push(
              `Total bobot kurang (${fmtNum(evalRes.totalBobot)}/${fmtNum(evalRes.targetTotalBobot)} poin)`,
            );
          }
        }

        const allQismExact = evalRes.qisms.every(
          (q) => q.status === "PAS" && q.bobotMismatchCount === 0,
        );
        const isTargetBobotExact =
          Math.abs(evalRes.totalBobot - evalRes.targetTotalBobot) < 0.01 &&
          !evalRes.isOver100;

        let status: QcMapelStatus = "TIDAK_SESUAI";
        if (allQismExact && isTargetBobotExact && evalRes.extraSoals.length === 0) {
          status = "SESUAI";
        } else if (evalRes.totalSoal === 0) {
          status = "KOSONG";
        } else if (evalRes.isOver100 || evalRes.qisms.some((q) => q.status === "LEBIH")) {
          status = "OVER";
        } else if (
          evalRes.totalBobot < evalRes.targetTotalBobot - 0.01 ||
          evalRes.qisms.some((q) => q.status === "KURANG")
        ) {
          status = "KURANG";
        }

        return {
          mapelId,
          mapelNama,
          hasRegulasi: true,
          totalSoal: evalRes.totalSoal,
          targetTotalSoal: evalRes.targetTotalSoal,
          totalBobot: evalRes.totalBobot,
          targetTotalBobot: evalRes.targetTotalBobot,
          status,
          issues,
          qisms: evalRes.qisms,
          extraSoals: evalRes.extraSoals.map((e) => ({
            ...e,
            tipeLabel: TIPE_SOAL_LABELS[e.tipeSoal] || e.tipeSoal,
          })),
        };
      });

      const mapelSesuaiCount = mapelRows.filter((m) => m.status === "SESUAI").length;
      const mapelBelumSesuaiCount = mapelRows.length - mapelSesuaiCount;
      const totalSoal = mapelRows.reduce((acc, m) => acc + m.totalSoal, 0);
      const targetTotalSoal = mapelRows.reduce((acc, m) => acc + m.targetTotalSoal, 0);
      const totalBobot =
        Math.round(mapelRows.reduce((acc, m) => acc + m.totalBobot, 0) * 100) / 100;
      const targetTotalBobot =
        Math.round(mapelRows.reduce((acc, m) => acc + m.targetTotalBobot, 0) * 100) / 100;

      programRows.push({
        programId: prog.id,
        programNama: prog.nama_indo,
        kategori: prog.kategori,
        isAkbarnas,
        bulanKe: effBulan,
        isCompliant: mapelRows.length > 0 && mapelBelumSesuaiCount === 0,
        totalMapel: mapelRows.length,
        mapelSesuaiCount,
        mapelBelumSesuaiCount,
        totalSoal,
        targetTotalSoal,
        totalBobot,
        targetTotalBobot,
        mapels: mapelRows,
      });
    }

    // Urutkan: Program BELUM sesuai di atas (yang paling banyak masalah duluan), lalu yang sudah sesuai
    programRows.sort((a, b) => {
      if (a.isCompliant !== b.isCompliant) return a.isCompliant ? 1 : -1;
      if (a.mapelBelumSesuaiCount !== b.mapelBelumSesuaiCount) {
        return b.mapelBelumSesuaiCount - a.mapelBelumSesuaiCount;
      }
      return a.programNama.localeCompare(b.programNama);
    });

    const orphanSoals = orphanSoalsRaw.map((s) => ({
      id: s.id,
      pertanyaan:
        (s.pertanyaan || "").replace(/<[^>]*>/g, " ").trim().substring(0, 80) +
        ((s.pertanyaan || "").length > 80 ? "..." : ""),
      programNama: s.program?.nama_indo || "Unknown",
      mapelNama: s.mapel?.nama_indo || s.mapel?.nama_arab || "Unknown",
      tipeSoal: s.tipeSoal,
      usbuAssignments: s.usbuAssignments?.map((u) => u.usbuKe) || [],
    }));

    const totalPrograms = programRows.length;
    const compliantProgramsCount = programRows.filter((p) => p.isCompliant).length;
    const nonCompliantProgramsCount = totalPrograms - compliantProgramsCount;
    const totalMapels = programRows.reduce((a, p) => a + p.totalMapel, 0);
    const compliantMapelsCount = programRows.reduce((a, p) => a + p.mapelSesuaiCount, 0);

    return NextResponse.json({
      context: {
        activeDufah: activeDufahName,
        akbarnasBulan,
        activeUsbuFromDufah,
        activeUsbuLabel,
        selectedUsbu,
        schedule: dufah
          ? {
              1: {
                active: dufah.usbu1Active,
                start: toIsoDate(dufah.usbu1StartDate),
                end: toIsoDate(dufah.usbu1EndDate),
              },
              2: {
                active: dufah.usbu2Active,
                start: toIsoDate(dufah.usbu2StartDate),
                end: toIsoDate(dufah.usbu2EndDate),
              },
              3: {
                active: dufah.usbu3Active,
                start: toIsoDate(dufah.usbu3StartDate),
                end: toIsoDate(dufah.usbu3EndDate),
              },
            }
          : null,
      },
      summary: {
        totalPrograms,
        compliantProgramsCount,
        nonCompliantProgramsCount,
        totalMapels,
        compliantMapelsCount,
        nonCompliantMapelsCount: totalMapels - compliantMapelsCount,
      },
      programs: programRows,
      programsWithoutGuide,
      orphanSoals,
    });
  } catch (err: unknown) {
    console.error("GET QC Bank Soal Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat data QC" },
      { status: 500 },
    );
  }
}
