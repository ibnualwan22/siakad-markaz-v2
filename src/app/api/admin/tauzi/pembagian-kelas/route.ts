import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";
import { calcAkumulatif } from "@/lib/grade-calculator";
import type { TauziSantriItem } from "@/lib/tauzi-plotting";
import {
  cekBatasDurasiGantiProgram,
  getDurasiAsalRiwayat,
  validasiGantiProgram,
} from "@/lib/program-change";

function parseDufahNum(nama: string): number {
  const m = String(nama || "").match(/(\d+)\s*$/);
  return m ? parseInt(m[1], 10) : 0;
}

export async function GET(request: Request) {
  const session = await getSession();
  const [hasHasil, hasNilai, hasAlokasi, hasHasilEdit, hasRuangKelas] = await Promise.all([
    checkPermission("tauzi_hasil"),
    checkPermission("tauzi_nilai"),
    checkPermission("alokasi_kelas"),
    checkPermission("tauzi_hasil_edit"),
    checkPermission("ruang_kelas"),
  ]);

  const canRead =
    Boolean(session) &&
    (session!.role === "ADMIN" || hasHasil || hasNilai || hasAlokasi);
  if (!canRead) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const canExecute =
    session!.role === "ADMIN" || hasHasilEdit || hasAlokasi || hasRuangKelas;

  const { searchParams } = new URL(request.url);
  const reqSesiId = searchParams.get("sesiTauziId");
  const reqDufahNama = searchParams.get("dufahNama");

  try {
    const [dufahListRaw, sesiList, programs] = await Promise.all([
      prisma.dufah.findMany({
        select: {
          nama: true,
          akbarnasBulan: true,
          usbu1StartDate: true,
        },
      }),
      prisma.sesiTauzi.findMany({
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          nama: true,
          dufahNama: true,
          isActive: true,
          createdAt: true,
        },
      }),
      prisma.program.findMany({
        orderBy: { nama_indo: "asc" },
        select: {
          id: true,
          nama_indo: true,
          nama_arab: true,
          kategori: true,
          kelasList: {
            where: { isDeleted: false },
            orderBy: { nama: "asc" },
            select: {
              id: true,
              nama: true,
              isActive: true,
              is_akbarnas_b2: true,
            },
          },
        },
      }),
    ]);

    const dufahList = dufahListRaw
      .slice()
      .sort((a, b) => {
        const numDiff = parseDufahNum(b.nama) - parseDufahNum(a.nama);
        if (numDiff !== 0) return numDiff;
        const da = a.usbu1StartDate ? new Date(a.usbu1StartDate).getTime() : 0;
        const db = b.usbu1StartDate ? new Date(b.usbu1StartDate).getTime() : 0;
        if (da !== db) return db - da;
        return b.nama.localeCompare(a.nama, "id");
      });

    // Resolve selectedDufahNama & selectedSesiTauziId
    let selectedSesi = reqSesiId ? sesiList.find((s) => s.id === reqSesiId) || null : null;
    let selectedDufahNama = selectedSesi?.dufahNama || reqDufahNama || null;

    if (!selectedDufahNama) {
      const activeSesi = sesiList.find((s) => s.isActive);
      if (activeSesi) {
        selectedSesi = activeSesi;
        selectedDufahNama = activeSesi.dufahNama;
      } else if (sesiList.length > 0) {
        selectedSesi = sesiList[0];
        selectedDufahNama = sesiList[0].dufahNama;
      } else if (dufahList.length > 0) {
        selectedDufahNama = dufahList[0].nama;
      }
    }

    if (!selectedSesi && selectedDufahNama) {
      selectedSesi =
        sesiList.find((s) => s.dufahNama === selectedDufahNama && s.isActive) ||
        sesiList.find((s) => s.dufahNama === selectedDufahNama) ||
        null;
    }

    if (!selectedDufahNama) {
      return NextResponse.json({
        dufahList,
        sesiList,
        selectedDufahNama: null,
        selectedSesiTauziId: null,
        selectedDufahAkbarnasBulan: 1,
        programs,
        santriList: [],
        canExecute,
      });
    }

    const selectedDufahObj = dufahList.find((d) => d.nama === selectedDufahNama) || null;

    // Ambil semua RiwayatSantri pada Duf'ah terpilih
    const riwayatList = await prisma.riwayatSantri.findMany({
      where: { dufahNama: selectedDufahNama },
      include: {
        santri: {
          select: {
            id: true,
            nama: true,
            gender: true,
            bulanKe: true,
            kategori: true,
            sakan: true,
            isCheckedOut: true,
          },
        },
        program: { select: { id: true, nama_indo: true, kategori: true } },
        kelas: { select: { id: true, nama: true } },
      },
    });

    // Ambil semua PesertaTauzi untuk sesi ini (jika ada sesi)
    const pesertaList = selectedSesi
      ? await prisma.pesertaTauzi.findMany({
          where: { sesiTauziId: selectedSesi.id },
          include: {
            santri: {
              select: {
                id: true,
                nama: true,
                gender: true,
                bulanKe: true,
                kategori: true,
                sakan: true,
                isCheckedOut: true,
              },
            },
            program: { select: { id: true, nama_indo: true, kategori: true } },
            programRekomendasi: { select: { id: true, nama_indo: true, kategori: true } },
          },
        })
      : [];

    const riwayatMap = new Map(riwayatList.map((r) => [r.santriId, r]));
    const pesertaMap = new Map(pesertaList.map((p) => [p.santriId, p]));

    const allSantriIdsSet = new Set<string>();
    for (const r of riwayatList) allSantriIdsSet.add(r.santriId);
    for (const p of pesertaList) allSantriIdsSet.add(p.santriId);
    const allSantriIds = Array.from(allSantriIdsSet);

    // Hitung Riwayat Terakhir + Nilai Akumulatif sebelum dufah ini (untuk Excel Manajer Program)
    const semuaRiwayat =
      allSantriIds.length > 0
        ? await prisma.riwayatSantri.findMany({
            where: { santriId: { in: allSantriIds } },
            include: {
              kelas: { select: { nama: true } },
              dufah: { select: { usbu1StartDate: true } },
            },
          })
        : [];

    const riwayatBySantri = new Map<string, typeof semuaRiwayat>();
    for (const rw of semuaRiwayat) {
      if (!riwayatBySantri.has(rw.santriId)) riwayatBySantri.set(rw.santriId, []);
      riwayatBySantri.get(rw.santriId)!.push(rw);
    }

    const riwayatTerakhirBySantri = new Map<string, (typeof semuaRiwayat)[number]>();
    for (const [santriId, list] of riwayatBySantri) {
      const prev = list
        .filter((rw) => rw.dufahNama !== selectedDufahNama)
        .sort((a, b) => {
          const da = a.dufah?.usbu1StartDate ? new Date(a.dufah.usbu1StartDate).getTime() : 0;
          const db = b.dufah?.usbu1StartDate ? new Date(b.dufah.usbu1StartDate).getTime() : 0;
          if (da !== db) return db - da;
          return parseDufahNum(b.dufahNama) - parseDufahNum(a.dufahNama);
        });
      if (prev.length > 0) riwayatTerakhirBySantri.set(santriId, prev[0]);
    }

    const riwayatTerakhirIds = Array.from(riwayatTerakhirBySantri.values()).map((rw) => rw.id);
    const nilaiAkumulatifByRiwayat = new Map<string, number | null>();
    if (riwayatTerakhirIds.length > 0) {
      const nilaiList = await prisma.nilai.findMany({
        where: { riwayatId: { in: riwayatTerakhirIds } },
        include: { mapel: { select: { bobot: true, masuk_akumulasi: true } } },
      });
      const byRiwayat = new Map<string, typeof nilaiList>();
      for (const n of nilaiList) {
        if (!byRiwayat.has(n.riwayatId)) byRiwayat.set(n.riwayatId, []);
        byRiwayat.get(n.riwayatId)!.push(n);
      }
      for (const rwId of riwayatTerakhirIds) {
        const items = (byRiwayat.get(rwId) || [])
          .filter(
            (n) =>
              n.nilaiAkhir !== null &&
              n.nilaiAkhir !== undefined &&
              n.mapel?.masuk_akumulasi !== false
          )
          .map((n) => ({
            score: (n.nilaiAkhir || 0) + (n.nilaiTambahan || 0),
            bobot: n.mapel?.bobot ?? 1,
          }));
        nilaiAkumulatifByRiwayat.set(rwId, items.length === 0 ? null : calcAkumulatif(items));
      }
    }

    const santriList: TauziSantriItem[] = [];

    for (const santriId of allSantriIds) {
      const rw = riwayatMap.get(santriId);
      const p = pesertaMap.get(santriId);
      const santri = rw?.santri || p?.santri;
      if (!santri) continue;

      const programAsal = p?.program || rw?.program || null;
      const programRekomendasi = p?.programRekomendasi || null;
      const effectiveProgram = rw?.program || programRekomendasi || p?.program || null;

      const sudahTauzi = Boolean(
        p &&
          (p.sudahUjian ||
            p.nilaiTahriri !== null ||
            p.nilaiMuqobalah !== null ||
            p.programRekomendasiId !== null)
      );

      const prevRw = riwayatTerakhirBySantri.get(santriId);
      const riwayatTerakhir = prevRw
        ? {
            dufahNama: prevRw.dufahNama,
            dufahNomor: parseDufahNum(prevRw.dufahNama) || prevRw.dufahNama,
            kelasNama: prevRw.kelas?.nama || null,
            nilaiAkumulatif: nilaiAkumulatifByRiwayat.has(prevRw.id)
              ? (nilaiAkumulatifByRiwayat.get(prevRw.id) ?? null)
              : null,
          }
        : null;

      santriList.push({
        santriId,
        nama: santri.nama || santriId,
        gender: santri.gender || null,
        bulanKe: santri.bulanKe ?? 0,
        kategori: santri.kategori || null,
        sakan: santri.sakan || null,
        programAsalId: programAsal?.id || null,
        programAsalNama: programAsal?.nama_indo || null,
        programRekomendasiId: programRekomendasi?.id || null,
        programRekomendasiNama: programRekomendasi?.nama_indo || null,
        effectiveProgramId: effectiveProgram?.id || null,
        effectiveProgramNama: effectiveProgram?.nama_indo || null,
        effectiveProgramKategori: effectiveProgram?.kategori || null,
        currentKelasId: rw?.kelas?.id || null,
        currentKelasNama: rw?.kelas?.nama || null,
        pesertaTauziId: p?.id || null,
        sudahTauzi,
        belumTauzi: !sudahTauzi,
        nilaiTahriri: p?.nilaiTahriri ?? null,
        nilaiMuqobalah: p?.nilaiMuqobalah ?? null,
        penyimakNama: p?.penyimakNama ?? null,
        riwayatTerakhir,
      });
    }

    santriList.sort((a, b) => a.nama.localeCompare(b.nama, "id", { sensitivity: "base" }));

    return NextResponse.json({
      dufahList,
      sesiList,
      selectedDufahNama,
      selectedSesiTauziId: selectedSesi?.id || null,
      selectedDufahAkbarnasBulan: selectedDufahObj?.akbarnasBulan ?? 1,
      programs,
      santriList,
      canExecute,
    });
  } catch (error) {
    console.error("Error GET /api/admin/tauzi/pembagian-kelas:", error);
    return NextResponse.json(
      { error: "Gagal mengambil data pembagian kelas tauzi'" },
      { status: 500 }
    );
  }
}

interface ExecuteProgramPayload {
  programId: string;
  classes: Array<{
    kelasNama: string;
    santriIds: string[];
  }>;
}

export async function POST(request: Request) {
  const session = await getSession();
  const [hasHasilEdit, hasAlokasi, hasRuangKelas] = await Promise.all([
    checkPermission("tauzi_hasil_edit"),
    checkPermission("alokasi_kelas"),
    checkPermission("ruang_kelas"),
  ]);

  const canExecute =
    Boolean(session) &&
    (session!.role === "ADMIN" || hasHasilEdit || hasAlokasi || hasRuangKelas);
  if (!canExecute) {
    return NextResponse.json(
      { error: "Anda tidak memiliki izin untuk mengeksekusi pembagian kelas" },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const { action } = body;

    // ── Action 1: Nonaktifkan semua kelas (persiapan Duf'ah baru) ──
    if (action === "deactivate-all-classes") {
      const keepAkbarnasB2 = Boolean(body.keepAkbarnasB2);
      let excludeProgramIds: string[] = [];

      if (keepAkbarnasB2) {
        const akbarnasPrograms = await prisma.program.findMany({
          where: { nama_indo: { contains: "akbarnas", mode: "insensitive" } },
          select: { id: true },
        });
        excludeProgramIds = akbarnasPrograms.map((p) => p.id);
      }

      const result = await prisma.kelas.updateMany({
        where: {
          isDeleted: false,
          isActive: true,
          ...(excludeProgramIds.length > 0
            ? { programId: { notIn: excludeProgramIds } }
            : {}),
        },
        data: { isActive: false },
      });

      return NextResponse.json({
        success: true,
        deactivatedCount: result.count,
      });
    }

    // ── Action 2: Ubah program efektif 1 santri secara cepat ──
    if (action === "update-student-program") {
      const { dufahNama, sesiTauziId, santriId, programId } = body as {
        dufahNama?: string;
        sesiTauziId?: string | null;
        santriId?: string;
        programId?: string | null;
      };

      if (!dufahNama || !santriId) {
        return NextResponse.json(
          { error: "dufahNama dan santriId wajib diisi" },
          { status: 400 }
        );
      }

      const cleanProgramId = programId && programId.trim() !== "" ? programId.trim() : null;

      if (cleanProgramId) {
        const validation = await validasiGantiProgram({
          santriId,
          dufahNama,
          targetProgramId: cleanProgramId,
        });
        if (!validation.ok) {
          return NextResponse.json(
            { error: validation.error },
            { status: validation.status }
          );
        }
      }

      await prisma.$transaction(async (tx) => {
        const existingRw = await tx.riwayatSantri.findUnique({
          where: { santriId_dufahNama: { santriId, dufahNama } },
        });

        if (existingRw) {
          const programChanged = existingRw.programId !== cleanProgramId;
          await tx.riwayatSantri.update({
            where: { id: existingRw.id },
            data: {
              programId: cleanProgramId,
              ...(programChanged ? { kelasId: null } : {}),
            },
          });
        } else {
          await tx.riwayatSantri.create({
            data: {
              santriId,
              dufahNama,
              programId: cleanProgramId,
              kelasId: null,
              is_tasmi: false,
              status_kelulusan: "TIDAK_LULUS",
            },
          });
        }

        // Pertahankan programRekomendasiId sebagai histori asli rekomendasi penguji.
        // Sinkronkan PesertaTauzi.programId hanya jika peserta belum mengikuti ujian Tauzi'.
        if (sesiTauziId && cleanProgramId) {
          const existingPeserta = await tx.pesertaTauzi.findUnique({
            where: { sesiTauziId_santriId: { sesiTauziId, santriId } },
            select: { id: true, sudahUjian: true },
          });
          if (existingPeserta && !existingPeserta.sudahUjian) {
            await tx.pesertaTauzi.update({
              where: { id: existingPeserta.id },
              data: { programId: cleanProgramId },
            });
          }
        }
      });

      return NextResponse.json({ success: true });
    }

    // ── Action 3: Eksekusi Ploting Kelas & Sinkronisasi Manajemen Ruang Kelas ──
    if (action === "execute-plotting") {
      const { dufahNama, programs: programPayloads } = body as {
        dufahNama?: string;
        programs?: ExecuteProgramPayload[];
      };

      if (!dufahNama || !Array.isArray(programPayloads) || programPayloads.length === 0) {
        return NextResponse.json(
          { error: "dufahNama dan daftar program wajib diisi" },
          { status: 400 }
        );
      }

      const dufahExists = await prisma.dufah.findUnique({
        where: { nama: dufahNama },
        select: { nama: true },
      });
      if (!dufahExists) {
        return NextResponse.json(
          { error: `Duf'ah "${dufahNama}" tidak ditemukan` },
          { status: 404 }
        );
      }

      // Validasi batas durasi (program 1 bulan tidak boleh diploting ke program > 1 bulan)
      const allPlottingSantriIds = Array.from(
        new Set(
          programPayloads.flatMap((p) =>
            (p.classes || []).flatMap((c) =>
              (c.santriIds || []).filter((id) => typeof id === "string" && id.trim() !== "")
            )
          )
        )
      );
      const targetProgramIds = Array.from(
        new Set(programPayloads.map((p) => p.programId).filter(Boolean))
      );

      if (allPlottingSantriIds.length > 0 && targetProgramIds.length > 0) {
        const [targetProgs, existingRwList, santriList] = await Promise.all([
          prisma.program.findMany({
            where: { id: { in: targetProgramIds } },
            select: { id: true, nama_indo: true, durasiBulan: true },
          }),
          prisma.riwayatSantri.findMany({
            where: { dufahNama, santriId: { in: allPlottingSantriIds } },
            select: {
              santriId: true,
              programId: true,
              ppdbProgramDurasi: true,
              program: { select: { durasiBulan: true } },
            },
          }),
          prisma.santriInternal.findMany({
            where: { id: { in: allPlottingSantriIds } },
            select: { id: true, nama: true },
          }),
        ]);
        const progById = new Map(targetProgs.map((p) => [p.id, p]));
        const rwBySantri = new Map(existingRwList.map((r) => [r.santriId, r]));
        const namaBySantri = new Map(santriList.map((s) => [s.id, s.nama || s.id]));

        for (const pp of programPayloads) {
          const targetProg = progById.get(pp.programId);
          if (!targetProg) continue;
          for (const cls of pp.classes || []) {
            for (const sid of cls.santriIds || []) {
              const rw = rwBySantri.get(sid);
              if (rw?.programId === targetProg.id) continue;
              const cek = cekBatasDurasiGantiProgram({
                durasiAsal: getDurasiAsalRiwayat(rw),
                durasiTujuan: targetProg.durasiBulan,
                namaProgramTujuan: targetProg.nama_indo,
              });
              if (!cek.ok) {
                return NextResponse.json(
                  { error: `${namaBySantri.get(sid) || sid}: ${cek.error}` },
                  { status: 400 }
                );
              }
            }
          }
        }
      }

      const summary = await prisma.$transaction(
        async (tx) => {
          const createdClasses: string[] = [];
          const activatedClasses: string[] = [];
          const deactivatedClasses: string[] = [];
          let plottedSantriCount = 0;

          for (const progPayload of programPayloads) {
            if (!progPayload.programId || !Array.isArray(progPayload.classes)) {
              continue;
            }

            const program = await tx.program.findUnique({
              where: { id: progPayload.programId },
              select: { id: true, nama_indo: true },
            });
            if (!program) {
              throw new Error(`Program dengan ID ${progPayload.programId} tidak ditemukan`);
            }

            const usedKelasIds: string[] = [];

            for (const cls of progPayload.classes) {
              const trimmedNama = String(cls.kelasNama || "").trim();
              if (!trimmedNama) continue;

              // Cari kelas berdasarkan nama (case-insensitive) tanpa me-rename kelas lama
              // agar data riwayat Duf'ah sebelumnya tidak berubah sama sekali.
              const existingKelas = await tx.kelas.findFirst({
                where: {
                  nama: { equals: trimmedNama, mode: "insensitive" },
                },
              });

              let targetKelasId: string;

              if (existingKelas) {
                if (
                  existingKelas.programId !== program.id &&
                  !existingKelas.isDeleted &&
                  existingKelas.isActive
                ) {
                  throw new Error(
                    `Nama kelas "${trimmedNama}" sudah dipakai aktif oleh program lain.`
                  );
                }

                if (!existingKelas.isActive || existingKelas.isDeleted || existingKelas.programId !== program.id) {
                  await tx.kelas.update({
                    where: { id: existingKelas.id },
                    data: {
                      programId: program.id,
                      isActive: true,
                      isDeleted: false,
                    },
                  });
                  activatedClasses.push(existingKelas.nama);
                }
                targetKelasId = existingKelas.id;
              } else {
                const created = await tx.kelas.create({
                  data: {
                    nama: trimmedNama,
                    programId: program.id,
                    isActive: true,
                    isDeleted: false,
                  },
                });
                createdClasses.push(created.nama);
                targetKelasId = created.id;
              }

              usedKelasIds.push(targetKelasId);

              const uniqueSantriIds = Array.from(
                new Set((cls.santriIds || []).filter((id) => typeof id === "string" && id.trim() !== ""))
              );

              if (uniqueSantriIds.length > 0) {
                const existingRiwayatRows = await tx.riwayatSantri.findMany({
                  where: {
                    dufahNama,
                    santriId: { in: uniqueSantriIds },
                  },
                  select: { santriId: true },
                });
                const existingSet = new Set(existingRiwayatRows.map((r) => r.santriId));
                const missingIds = uniqueSantriIds.filter((id) => !existingSet.has(id));

                if (existingSet.size > 0) {
                  await tx.riwayatSantri.updateMany({
                    where: {
                      dufahNama,
                      santriId: { in: Array.from(existingSet) },
                    },
                    data: {
                      programId: program.id,
                      kelasId: targetKelasId,
                    },
                  });
                }

                if (missingIds.length > 0) {
                  await tx.riwayatSantri.createMany({
                    data: missingIds.map((santriId) => ({
                      santriId,
                      dufahNama,
                      programId: program.id,
                      kelasId: targetKelasId,
                      is_tasmi: false,
                      status_kelulusan: "TIDAK_LULUS",
                    })),
                    skipDuplicates: true,
                  });
                }

                plottedSantriCount += uniqueSantriIds.length;
              }
            }

            // Nonaktifkan semua kelas lain di bawah program ini yang TIDAK dipakai
            const unusedActiveClasses = await tx.kelas.findMany({
              where: {
                programId: program.id,
                isDeleted: false,
                isActive: true,
                ...(usedKelasIds.length > 0 ? { id: { notIn: usedKelasIds } } : {}),
              },
              select: { id: true, nama: true },
            });

            if (unusedActiveClasses.length > 0) {
              await tx.kelas.updateMany({
                where: { id: { in: unusedActiveClasses.map((k) => k.id) } },
                data: { isActive: false },
              });
              for (const k of unusedActiveClasses) {
                deactivatedClasses.push(k.nama);
              }
            }
          }

          return {
            createdClasses,
            activatedClasses,
            deactivatedClasses,
            plottedSantriCount,
          };
        },
        { timeout: 30000 }
      );

      return NextResponse.json({
        success: true,
        ...summary,
      });
    }

    return NextResponse.json({ error: "Action tidak dikenal" }, { status: 400 });
  } catch (error: unknown) {
    console.error("Error POST /api/admin/tauzi/pembagian-kelas:", error);
    const message =
      error instanceof Error ? error.message : "Gagal memproses pembagian kelas";
    return NextResponse.json(
      { error: message },
      { status: 500 }
    );
  }
}
