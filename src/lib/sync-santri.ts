import prisma from "@/lib/prisma";
import { buildProgramMaps, resolveProgramSiakad } from "@/lib/program-resolve";
import {
  isAkbarnasProgramName,
  resolveAkbarnasCarryOver,
  syncProgramsFromPpdb,
} from "@/lib/program-sync";

const PPDB_URL = process.env.NEXT_PUBLIC_PPDB_URL || "https://ppdb.markazarabiyah.site";

type ApiProgramInfo = {
  id?: string;
  nama?: string | null;
  kategoriProgram?: string | null;
  siakadProgramNama?: string | null;
  durasiBulan?: number | null;
};

type ApiSantriResponse = {
  id: string;
  nis?: string;
  nama: string;
  gender: string;
  tempatLahir?: string | null;
  tanggalLahir?: string | null;
  detailAlamat?: string | null;
  noWaSantri?: string | null;
  noWaWali?: string | null;
  kabupaten?: string | null;
  riwayat?: Array<{
    id?: string;
    status?: string;
    bulanKe?: number;
    program?: ApiProgramInfo | null;
    dufah?: {
      nama?: string;
      isActive?: boolean;
      tanggalBuka?: string;
      tanggalTutup?: string;
    } | null;
    lemari?: {
      nomor?: string | null;
      kamar?: {
        nama?: string | null;
        sakan?: {
          nama?: string | null;
        } | null;
      } | null;
    } | null;
  }>;
  isAktif?: boolean;
  kategoriSiswa?: string;
  kategori?: string;
  kategoriProgram?: string;
  programAktif?: string | null;
  program?: ApiProgramInfo | null;
  programAktifObj?: ApiProgramInfo | null;
};

export interface HasilSyncSantri {
  success: true;
  syncedCount: number;
  newRiwayatCount: number;
  newDufahCount: number;
  deactivatedCount: number;
  timestamp: string;
}

export type HasilSync =
  | HasilSyncSantri
  | { success: false; error: string; status: number };

/**
 * Sinkronisasi santri PPDB -> Siakad (global sync).
 *
 * Dipindah dari `POST /api/admin/sync-santri` ke lib bersama supaya bisa
 * dipanggil DUA jalan tanpa duplikasi:
 *   (a) route HTTP POST /api/admin/sync-santri (terkunci auth — sesi admin
 *       ATAU API key Bawwabah; dipakai tombol Kirim Ulang di Bawwabah),
 *   (b) handler webhook PPDB -> Siakad secara in-process (tidak lewat
 *       HTTP, jadi penguncian auth route tidak memengaruhinya).
 *
 * Isi logika TIDAK diubah dari route lama (langkah 1-4 yang sama).
 * Satu-satunya perubahan perilaku: kunci fallback hardcoded
 * "markaz-siakad-api-2026" DIHAPUS — PPDB_API_KEY wajib ada di env
 * (sudah terisi dan sama dengan SIAKAD_API_KEY di PPDB); bila tidak ada,
 * sync gagal eksplisit 500, bukan diam-diam memakai kunci yang tertulis
 * di kode.
 */
export async function jalankanSyncSantri(): Promise<HasilSync> {
  try {
    const apiKey = process.env.PPDB_API_KEY;
    if (!apiKey) {
      return {
        success: false,
        error: "PPDB_API_KEY belum dikonfigurasi",
        status: 500,
      };
    }
    let response: Response;
    try {
      response = await fetch(
        `${PPDB_URL}/api/santri/siakad?key=${apiKey}&filter=AKTIF`,
        {
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
          headers: {
            "x-api-key": apiKey,
          },
        }
      );
    } catch (fetchErr: any) {
      console.warn('[sync-santri] Tidak dapat menjangkau server PPDB:', fetchErr?.message);
      return {
        success: false,
        error: 'Server PPDB tidak dapat dijangkau saat ini. Sinkronisasi dilewati — coba lagi nanti.',
        status: 503,
      };
    }

    if (!response.ok) {
      return {
        success: false,
        error: `API PPDB gagal: HTTP ${response.status}`,
        status: 502,
      };
    }

    const json = await response.json();
    const dataArray = Array.isArray(json) ? json : json.data;
    if (!Array.isArray(dataArray)) {
      return {
        success: false,
        error: "Format response API PPDB tidak sesuai",
        status: 502,
      };
    }

    // Daftar SEMUA NIS yang dikenal PPDB (aktif + nonaktif). Dipakai langkah 2.5:
    // santri yang dibuat lokal (mis. Bootcamp Batch 1/2, tanpa NIS, tidak ada di
    // PPDB sama sekali) TIDAK BOLEH ikut dinonaktifkan — sync hanya berwenang
    // menonaktifkan santri yang PPDB kenal tapi sudah tidak aktif.
    // Bila daftar ini gagal diambil, langkah 2.5 dilewati (fail-safe: jangan
    // menonaktifkan siapa pun bila tidak bisa membedakan keduanya).
    let allNisInPpdb: Set<string> | null = null;
    try {
      const allResponse = await fetch(
        `${PPDB_URL}/api/santri/siakad?key=${apiKey}&filter=ALL`,
        {
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
          headers: {
            "x-api-key": apiKey,
          },
        }
      );
      if (allResponse.ok) {
        const allJson = await allResponse.json();
        const allArray = Array.isArray(allJson) ? allJson : allJson.data;
        if (Array.isArray(allArray)) {
          allNisInPpdb = new Set(
            allArray
              .filter((s: ApiSantriResponse) => s.nis && s.nis.trim() !== "")
              .map((s: ApiSantriResponse) => s.nis as string)
          );
        }
      } else {
        console.warn('[sync-santri] Daftar ALL PPDB gagal (HTTP ' + allResponse.status + '), langkah nonaktif dilewati.');
      }
    } catch (allErr: any) {
      console.warn('[sync-santri] Tidak dapat mengambil daftar ALL PPDB:', allErr?.message, '— langkah nonaktif dilewati.');
    }

    const validSantri = dataArray.filter(
      (s: ApiSantriResponse) => s.nis && s.nis.trim() !== ""
    );

    const now = new Date();
    let syncedCount = 0;
    let newRiwayatCount = 0;

    // ===== 1. Sync Dufah table terlebih dahulu =====
    // Collect all active dufah names from PPDB data (abaikan Duf'ah yang isActive === false)
    const validDufahNames = new Set<string>();
    const santriDufahMap = new Map<string, string>(); // santriNIS -> dufahNama from PPDB
    for (const santri of validSantri) {
      const assignedRiwayat = santri.riwayat?.find(
        (r: any) => r.status === "ASSIGNED" && r.dufah?.isActive !== false
      );
      const dufahNama = assignedRiwayat?.dufah?.nama;
      if (dufahNama && dufahNama !== "-") {
        validDufahNames.add(dufahNama);
        if (santri.nis) santriDufahMap.set(santri.nis, dufahNama);
      }
    }

    const existingDufahs = await prisma.dufah.findMany({
      select: { nama: true },
    });
    const existingDufahNames = new Set(existingDufahs.map((d) => d.nama));
    const missingDufahs = Array.from(validDufahNames).filter(
      (name) => !existingDufahNames.has(name)
    );

    if (missingDufahs.length > 0) {
      await prisma.dufah.createMany({
        data: missingDufahs.map((nama) => ({ nama })),
        skipDuplicates: true,
      });
    }

    // ===== 2. Upsert semua santri ke SantriInternal =====
    const syncedActiveIds = new Set<string>();
    const santriBulkProgramMap = new Map<string, ApiProgramInfo>();

    for (const santri of validSantri) {
      // Hanya proses riwayat pada Duf'ah yang sedang AKTIF di PPDB (dufah.isActive !== false).
      // Mencegah santri lama/alumni yang daftar awal di Duf'ah mendatang (mis. Duf'ah 96 status
      // PRE_LIST, isActive: false) masuk ke SIAKAD sambil menarik kamar lawas dari Duf'ah lalu.
      const activeDufahRiwayat =
        santri.riwayat?.filter((r: any) => r.dufah?.isActive !== false) ?? [];

      // Prioritaskan ASSIGNED pada Duf'ah aktif. Jika tidak ada, izinkan PRE_LIST
      // HANYA pada Duf'ah aktif (kasus Akbarnas B2 yg belum di-assign ulang lemari).
      let targetRiwayat = activeDufahRiwayat.find((r: any) => r.status === "ASSIGNED");

      if (!targetRiwayat && activeDufahRiwayat[0]?.status === "PRE_LIST") {
        targetRiwayat = activeDufahRiwayat[0];
      }

      if (!targetRiwayat) continue;

      let sakanName = targetRiwayat.lemari?.kamar?.sakan?.nama;
      let kamarName = targetRiwayat.lemari?.kamar?.nama;
      let nomorLemari = targetRiwayat.lemari?.nomor;

      if (!sakanName) {
        // Fallback ke riwayat ASSIGNED lama untuk sakan
        const oldAssigned = santri.riwayat?.find((r: any) => r.status === "ASSIGNED" && r.id !== targetRiwayat.id);
        if (oldAssigned) {
          sakanName = oldAssigned.lemari?.kamar?.sakan?.nama;
          kamarName = oldAssigned.lemari?.kamar?.nama;
          nomorLemari = oldAssigned.lemari?.nomor;
        }
      }

      sakanName = sakanName ?? "-";
      kamarName = kamarName ?? "-";
      nomorLemari = nomorLemari ?? "-";

      // Hanya proses santri yang sudah ada sakan (aktif bulan ini)
      if (sakanName === "-") continue;

      const dufahNama = targetRiwayat.dufah?.nama ?? "-";

      await prisma.santriInternal.upsert({
        where: { id: santri.nis as string },
        create: {
          id: santri.nis as string,
          nama: santri.nama,
          gender: santri.gender,
          tempat_lahir: santri.tempatLahir ?? "",
          tanggal_lahir: santri.tanggalLahir ?? null,
          alamat: santri.detailAlamat ?? "",
          sakan: sakanName,
          kamar: kamarName,
          nomorLemari: nomorLemari,
          dufahNama: dufahNama,
          kategori: santri.kategori ?? "-",
          noWaSantri: santri.noWaSantri ?? "-",
          noWaWali: santri.noWaWali ?? null,
          kabupaten: santri.kabupaten ?? "-",
          bulanKe: targetRiwayat.bulanKe ?? 0,
          isAktif: santri.isAktif ?? false,
          lastSyncedAt: now,
        },
        update: {
          nama: santri.nama,
          gender: santri.gender,
          tempat_lahir: santri.tempatLahir ?? "",
          tanggal_lahir: santri.tanggalLahir ?? null,
          alamat: santri.detailAlamat ?? "",
          sakan: sakanName,
          kamar: kamarName,
          nomorLemari: nomorLemari,
          dufahNama: dufahNama,
          kategori: santri.kategori ?? "-",
          noWaSantri: santri.noWaSantri ?? "-",
          noWaWali: santri.noWaWali ?? null,
          kabupaten: santri.kabupaten ?? "-",
          bulanKe: targetRiwayat.bulanKe ?? 0,
          isAktif: santri.isAktif ?? false,
          lastSyncedAt: now,
        },
      });
      syncedActiveIds.add(santri.nis as string);
      const bulkProg =
        santri.programAktifObj ||
        (targetRiwayat as any).program ||
        santri.program ||
        null;
      if (bulkProg && (bulkProg.nama || bulkProg.siakadProgramNama || bulkProg.kategoriProgram)) {
        santriBulkProgramMap.set(santri.nis as string, bulkProg);
      }
      syncedCount++;
    }

    // ===== 2.5 Deactivate santri yang sudah tidak ada di PPDB (tidak aktif) =====
    // syncedActiveIds berisi semua santri yang lolos validasi aktif pada Duf'ah berjalan.
    // Jika ada santri di lokal yang isAktif = true, tapi ID-nya tidak ada di syncedActiveIds, berarti dia sudah nonaktif
    // (atau hanya baru terdaftar di Duf'ah mendatang yang belum aktif).
    // PENGECUALIAN: santri yang TIDAK DIKENAL PPDB sama sekali (mis. Bootcamp,
    // dibuat lokal tanpa NIS) jangan disentuh — mereka bukan urusan sync ini.
    // Bila daftar ALL gagal diambil (allNisInPpdb null), lewati langkah ini.
    const activeSantriIdsInPpdb = syncedActiveIds;

    const localActiveSantri = await prisma.santriInternal.findMany({
      where: { isAktif: true },
      select: { id: true }
    });

    const santriToDeactivate = allNisInPpdb === null
      ? []
      : localActiveSantri
          .filter(s => !activeSantriIdsInPpdb.has(s.id) && allNisInPpdb.has(s.id))
          .map(s => s.id);

    let deactivatedCount = 0;
    if (santriToDeactivate.length > 0) {
      const updateResult = await prisma.santriInternal.updateMany({
        where: { id: { in: santriToDeactivate } },
        data: {
          isAktif: false,
          lastSyncedAt: now
        }
      });
      deactivatedCount = updateResult.count;
    }

    // ===== 2.8 Sinkronisasi Master Program PPDB -> SIAKAD (auto-create program baru + durasiBulan) =====
    await syncProgramsFromPpdb();

    // ===== 3. Auto-create RiwayatSantri untuk santri aktif yang belum ada =====
    const activeSantriList = await prisma.santriInternal.findMany({
      where: {
        isAktif: true,
        dufahNama: { not: null },
        sakan: { not: "-" },
      },
    });

    const activeSantriWithDufah = activeSantriList.filter(
      (s) => s.dufahNama && s.dufahNama !== "-"
    );

    let continuingAkbarnasCount = 0;

    if (activeSantriWithDufah.length > 0) {
      const existingRiwayat = await prisma.riwayatSantri.findMany({
        where: {
          santriId: { in: activeSantriWithDufah.map((s) => s.id) },
        },
        select: {
          santriId: true,
          dufahNama: true,
          programId: true,
          kelasId: true,
          ppdbProgramDurasi: true,
          is_tasmi: true,
        },
      });

      const existingBySantriDufah = new Map(
        existingRiwayat.map((r) => [`${r.santriId}_${r.dufahNama}`, r])
      );

      // Riwayat historis untuk mengecek kelayakan carry-over Akbarnas Bulan 1 -> Bulan 2
      const previousRiwayats = await prisma.riwayatSantri.findMany({
        where: {
          santriId: { in: activeSantriWithDufah.map((s) => s.id) },
        },
        include: {
          program: { select: { nama_indo: true } },
          kelas: { select: { is_akbarnas_b2: true } },
          dufah: { select: { akbarnasBulan: true } },
        },
      });

      const prevRiwayatsBySantri = new Map<string, typeof previousRiwayats>();
      for (const pr of previousRiwayats) {
        const list = prevRiwayatsBySantri.get(pr.santriId) || [];
        list.push(pr);
        prevRiwayatsBySantri.set(pr.santriId, list);
      }

      const allPrograms = await prisma.program.findMany({
        select: { id: true, nama_indo: true, kategori: true },
      });
      const programMaps = buildProgramMaps(allPrograms);
      const akbarnasProgramIds = new Set(
        allPrograms.filter((p) => isAkbarnasProgramName(p.nama_indo)).map((p) => p.id)
      );

      // ===== Resolve programAktif dari bulk payload PPDB (atau fallback ke per-santri status endpoint) =====
      const PPDB_BASE_URL = process.env.PPDB_BASE_URL || "https://ppdb.markazarabiyah.site";
      const PPDB_SIAKAD_KEY = process.env.PPDB_SIAKAD_API_KEY || "";

      const santriProgramMap = new Map<
        string,
        { programId: string | null; durasiBulan: number | null }
      >();

      // Ambil santri yang belum punya riwayat pada Duf'ah aktif ini, atau programId/ppdbProgramDurasi masih null
      const santriNeedingProgram = activeSantriWithDufah.filter((s) => {
        const currentRec = existingBySantriDufah.get(`${s.id}_${s.dufahNama}`);
        return !currentRec || !currentRec.programId || currentRec.ppdbProgramDurasi == null;
      });

      const santriNeedingFallbackFetch: typeof santriNeedingProgram = [];

      for (const s of santriNeedingProgram) {
        const bulkProg = santriBulkProgramMap.get(s.id);
        if (bulkProg) {
          const mappedId =
            resolveProgramSiakad(
              programMaps,
              bulkProg.nama,
              bulkProg.kategoriProgram,
              bulkProg.siakadProgramNama
            ) || null;
          const durasiBulan =
            bulkProg.durasiBulan != null
              ? Math.max(1, Number(bulkProg.durasiBulan) || 1)
              : null;
          santriProgramMap.set(s.id, { programId: mappedId, durasiBulan });
        } else {
          santriNeedingFallbackFetch.push(s);
        }
      }

      // Fallback fetch per-santri secara paralel (batch 10) hanya bila payload bulk belum membawa program
      const BATCH_SIZE = 10;
      for (let i = 0; i < santriNeedingFallbackFetch.length; i += BATCH_SIZE) {
        const batch = santriNeedingFallbackFetch.slice(i, i + BATCH_SIZE);
        await Promise.allSettled(
          batch.map(async (s) => {
            try {
              const res = await fetch(`${PPDB_BASE_URL}/api/integrasi/siakad/status?nis=${s.id}`, {
                method: "GET",
                headers: {
                  "x-api-key": PPDB_SIAKAD_KEY,
                  Accept: "application/json",
                  "User-Agent": "Mozilla/5.0",
                },
                signal: AbortSignal.timeout(5000),
              });
              if (res.ok) {
                const data = await res.json();
                const progName = data?.data?.programAktif;
                const siakadProgName = data?.data?.siakadProgramNama;
                const kategoriProgram = data?.data?.kategoriProgram;
                const rawDurasi = data?.data?.programAktifDurasi;
                const mappedId =
                  resolveProgramSiakad(programMaps, progName, kategoriProgram, siakadProgName) ||
                  null;
                const durasiBulan =
                  rawDurasi != null ? Math.max(1, Number(rawDurasi) || 1) : null;
                if (mappedId || durasiBulan != null) {
                  santriProgramMap.set(s.id, { programId: mappedId, durasiBulan });
                }
              }
            } catch {
              // Skip jika gagal fetch satu santri
            }
          })
        );
      }

      // Setelah semua program di-resolve, buat riwayat baru untuk santri yang belum punya
      const missingRiwayat = activeSantriWithDufah.filter(
        (s) => !existingBySantriDufah.has(`${s.id}_${s.dufahNama}`)
      );

      if (missingRiwayat.length > 0) {
        await prisma.riwayatSantri.createMany({
          data: missingRiwayat.map((s) => {
            const resolved = santriProgramMap.get(s.id);
            const activeProgramId = resolved?.programId || null;
            const ppdbDurasi = resolved?.durasiBulan ?? null;
            const carryOver = resolveAkbarnasCarryOver({
              previousRiwayats: prevRiwayatsBySantri.get(s.id) || [],
              targetDufahNama: s.dufahNama!,
              mappedProgramId: activeProgramId,
              akbarnasProgramIds,
            });

            if (carryOver) continuingAkbarnasCount++;
            return {
              santriId: s.id,
              dufahNama: s.dufahNama!,
              programId: carryOver ? carryOver.programId : activeProgramId,
              kelasId: carryOver ? carryOver.kelasId : null,
              ppdbProgramDurasi: ppdbDurasi,
              is_tasmi: false,
              status_kelulusan: "TIDAK_LULUS",
            };
          }),
          skipDuplicates: true,
        });
        newRiwayatCount = missingRiwayat.length;
      }

      // Update RiwayatSantri pada Duf'ah aktif hanya jika programId / ppdbProgramDurasi masih kosong.
      // Program yang sudah terisi (atau sudah diubah manual di SIAKAD) TIDAK ditimpa.
      for (const s of activeSantriWithDufah) {
        const cur = existingBySantriDufah.get(`${s.id}_${s.dufahNama}`);
        if (!cur) continue;
        const resolved = santriProgramMap.get(s.id);
        if (!resolved) continue;

        const dataToUpdate: {
          programId?: string;
          kelasId?: string | null;
          ppdbProgramDurasi?: number;
        } = {};

        if (!cur.programId && resolved.programId) {
          const carryOver = resolveAkbarnasCarryOver({
            previousRiwayats: prevRiwayatsBySantri.get(s.id) || [],
            targetDufahNama: s.dufahNama!,
            mappedProgramId: resolved.programId,
            akbarnasProgramIds,
          });
          if (carryOver) {
            dataToUpdate.programId = carryOver.programId;
            if (!cur.kelasId) dataToUpdate.kelasId = carryOver.kelasId;
          } else {
            dataToUpdate.programId = resolved.programId;
          }
        }
        if (cur.ppdbProgramDurasi == null && resolved.durasiBulan != null) {
          dataToUpdate.ppdbProgramDurasi = resolved.durasiBulan;
        }

        if (Object.keys(dataToUpdate).length > 0) {
          await prisma.riwayatSantri.updateMany({
            where: {
              santriId: s.id,
              dufahNama: s.dufahNama!,
            },
            data: dataToUpdate,
          });
        }
      }
    }

    // ===== 4. Auto-toggle Akbarnas & Nonaktifkan semua kelas saat Dufah baru =====
    // DETERMINISTIC TOGGLE: Jika ada Dufah baru (bukan rename), hindari "blind toggle"
    // Gunakan fakta: jika ada santri yg dilanjutkan (carry over), maka WAJIB Bulan 2.
    // Jika tidak ada yg dilanjutkan (Bulan 1 baru), maka WAJIB Bulan 1.
    // Sekaligus nonaktifkan semua ruang kelas (isActive: false) agar tiap Dufah baru rapi,
    // kecuali kelas Akbarnas yang sedang lanjut Bulan 2 (carry-over).
    if (missingDufahs.length > 0) {
      try {
        const akbarnasPrograms = await prisma.program.findMany({
          where: {
            nama_indo: { contains: "akbarnas", mode: "insensitive" },
          },
          select: { id: true },
        });
        const akbarnasIds = akbarnasPrograms.map((p) => p.id);
        const isBulan2Baru = continuingAkbarnasCount > 0;

        await prisma.$transaction([
          ...(akbarnasIds.length > 0
            ? [
                prisma.dufah.updateMany({
                  where: { nama: { in: missingDufahs } },
                  data: { akbarnasBulan: isBulan2Baru ? 2 : 1 },
                }),
                prisma.kelas.updateMany({
                  where: { programId: { in: akbarnasIds } },
                  data: { is_akbarnas_b2: isBulan2Baru },
                }),
              ]
            : []),
          // Nonaktifkan kelas non-deleted untuk persiapan ploting Tauzi' Duf'ah baru
          // (jika Akbarnas lanjut Bulan 2, biarkan kelas Akbarnas tetap aktif).
          prisma.kelas.updateMany({
            where: {
              isDeleted: false,
              isActive: true,
              ...(isBulan2Baru && akbarnasIds.length > 0
                ? { programId: { notIn: akbarnasIds } }
                : {}),
            },
            data: { isActive: false },
          }),
        ]);
      } catch (err) {
        console.error(
          "Gagal auto-toggle kelas Akbarnas / reset kelas aktif saat sync Dufah",
          err
        );
      }
    }

    return {
      success: true,
      syncedCount,
      newRiwayatCount,
      newDufahCount: missingDufahs.length,
      deactivatedCount,
      timestamp: now.toISOString(),
    };
  } catch (error: any) {
    console.error("Sync santri error:", error);
    return {
      success: false,
      error: error.message || "Terjadi kesalahan saat sinkronisasi",
      status: 500,
    };
  }
}
