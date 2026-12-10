import prisma from "@/lib/prisma";
import { buildProgramMaps, resolveProgramSiakad } from "@/lib/program-resolve";

export type PpdbProgramDto = {
  id: string;
  nama: string;
  kategoriProgram?: string | null;
  siakadProgramNama?: string | null;
  durasiBulan?: number | null;
  isActive?: boolean;
};

export function parseDufahNum(nama?: string | null): number {
  const s = String(nama || "");
  const trailing = s.match(/(\d+)\s*$/);
  if (trailing) return parseInt(trailing[1], 10);
  const anyNum = s.match(/(\d+)/);
  return anyNum ? parseInt(anyNum[1], 10) : 0;
}

export function isAkbarnasProgramName(nama?: string | null): boolean {
  return (nama || "").toLowerCase().includes("akbarnas");
}

export function isAkbarnasBulan2OnlyProgram(nama?: string | null): boolean {
  const lower = (nama || "").toLowerCase();
  return (
    lower.includes("akbarnas") &&
    (lower.includes("bulan ke 2") || lower.includes("bulan 2") || lower.includes("b2"))
  );
}

export function normalizeSiakadKategori(raw?: string | null): "REGULER" | "TURATS" | "HUFADZ" {
  const k = (raw || "").toUpperCase().trim();
  if (k === "TUROTS" || k === "TURATS") return "TURATS";
  if (k === "HUFADZ") return "HUFADZ";
  return "REGULER";
}

/**
 * Sinkronisasi Master Program PPDB -> SIAKAD:
 * - Memastikan program baru di PPDB (yang belum di-mapping via siakadProgramNama/alias)
 *   otomatis dibuatkan di tabel `Program` SIAKAD.
 * - Menyelaraskan `durasiBulan` pada `Program` SIAKAD berdasarkan PPDB.
 */
export async function syncProgramsFromPpdb(options?: {
  preloadedPpdbPrograms?: PpdbProgramDto[];
}): Promise<{ created: number; updated: number; totalPpdb: number }> {
  let ppdbPrograms = options?.preloadedPpdbPrograms;

  if (!ppdbPrograms) {
    const PPDB_BASE_URL = process.env.PPDB_BASE_URL || "https://ppdb.markazarabiyah.site";
    const PPDB_SIAKAD_KEY = process.env.PPDB_SIAKAD_API_KEY || "";
    if (!PPDB_SIAKAD_KEY) {
      return { created: 0, updated: 0, totalPpdb: 0 };
    }

    try {
      const res = await fetch(`${PPDB_BASE_URL}/api/integrasi/siakad/programs`, {
        method: "GET",
        headers: {
          "x-api-key": PPDB_SIAKAD_KEY,
          Accept: "application/json",
          "User-Agent": "Mozilla/5.0",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) {
        console.warn(`[program-sync] Gagal mengambil daftar program PPDB: HTTP ${res.status}`);
        return { created: 0, updated: 0, totalPpdb: 0 };
      }
      const json = await res.json();
      ppdbPrograms = Array.isArray(json?.data) ? json.data : [];
    } catch (err: any) {
      console.warn("[program-sync] Tidak dapat menjangkau endpoint program PPDB:", err?.message);
      return { created: 0, updated: 0, totalPpdb: 0 };
    }
  }

  if (!ppdbPrograms || ppdbPrograms.length === 0) {
    return { created: 0, updated: 0, totalPpdb: 0 };
  }

  const existingPrograms = await prisma.program.findMany({
    select: { id: true, nama_indo: true, kategori: true, durasiBulan: true },
  });
  const maps = buildProgramMaps(existingPrograms);
  const existingById = new Map(existingPrograms.map((p) => [p.id, p]));
  const mappedDurations = new Map<string, number[]>();

  let created = 0;
  let updated = 0;

  for (const ppdbProg of ppdbPrograms) {
    const rawName = ppdbProg.nama?.trim();
    if (!rawName) continue;
    // Varian khusus "Akbarnas Bulan Ke 2" bukan program terpisah di SIAKAD
    // dan durasi 1 bulannya tidak boleh menimpa durasi 2 bulan program Akbarnas.
    if (isAkbarnasBulan2OnlyProgram(rawName)) continue;

    const durasi = Math.max(1, Number(ppdbProg.durasiBulan) || 1);
    const resolvedId = resolveProgramSiakad(
      maps,
      rawName,
      ppdbProg.kategoriProgram,
      ppdbProg.siakadProgramNama
    );

    if (resolvedId) {
      if (ppdbProg.isActive !== false) {
        const list = mappedDurations.get(resolvedId) || [];
        list.push(durasi);
        mappedDurations.set(resolvedId, list);
      }
      continue;
    }

    // Hanya auto-create jika program PPDB aktif
    if (ppdbProg.isActive === false) continue;

    const targetNamaIndo = ppdbProg.siakadProgramNama?.trim() || rawName;
    const kategori = normalizeSiakadKategori(ppdbProg.kategoriProgram);

    try {
      const createdProg = await prisma.program.upsert({
        where: { nama_indo: targetNamaIndo },
        create: {
          nama_indo: targetNamaIndo,
          nama_arab: targetNamaIndo,
          kkm: 60,
          kategori,
          durasiBulan: durasi,
        },
        update: {},
        select: { id: true, nama_indo: true, kategori: true, durasiBulan: true },
      });

      maps.byName.set(createdProg.nama_indo.toLowerCase().trim(), createdProg.id);
      existingById.set(createdProg.id, createdProg);
      const list = mappedDurations.get(createdProg.id) || [];
      list.push(durasi);
      mappedDurations.set(createdProg.id, list);
      created++;
    } catch (err) {
      console.warn(`[program-sync] Gagal auto-create program "${targetNamaIndo}":`, err);
    }
  }

  for (const [siakadId, durations] of mappedDurations.entries()) {
    if (durations.length === 0) continue;
    const minDurasi = Math.min(...durations);
    const existing = existingById.get(siakadId);
    if (existing && existing.durasiBulan !== minDurasi) {
      await prisma.program.update({
        where: { id: siakadId },
        data: { durasiBulan: minDurasi },
      });
      updated++;
    }
  }

  return { created, updated, totalPpdb: ppdbPrograms.length };
}

export type PreviousRiwayatForAkbarnas = {
  dufahNama: string;
  programId: string | null;
  kelasId: string | null;
  program: { nama_indo: string } | null;
  kelas: { is_akbarnas_b2: boolean } | null;
  dufah: { akbarnasBulan: number } | null;
};

/**
 * Menentukan apakah santri berhak carry-over kelas Akbarnas Bulan 1 -> Bulan 2.
 * Aturan:
 * 1. Jika PPDB sudah memilih program selain Akbarnas -> TIDAK boleh carry-over.
 * 2. Hanya melihat 1 Duf'ah tepat sebelum `targetDufahNama` (urut nomor Duf'ah).
 * 3. Hanya carry-over jika riwayat tepat sebelumnya tersebut berprogram Akbarnas
 *    DAN masih berstatus Bulan 1 (`akbarnasBulan !== 2`).
 */
export function resolveAkbarnasCarryOver(params: {
  previousRiwayats: PreviousRiwayatForAkbarnas[];
  targetDufahNama: string;
  mappedProgramId: string | null;
  akbarnasProgramIds: Set<string>;
}): { programId: string; kelasId: string } | null {
  const { previousRiwayats, targetDufahNama, mappedProgramId, akbarnasProgramIds } = params;

  // Jika PPDB jelas memilih program NON-Akbarnas, patuhi PPDB sepenuhnya.
  if (mappedProgramId && !akbarnasProgramIds.has(mappedProgramId)) {
    return null;
  }

  const targetNum = parseDufahNum(targetDufahNama);
  const candidates = previousRiwayats
    .filter((r) => {
      if (r.dufahNama === targetDufahNama) return false;
      const rNum = parseDufahNum(r.dufahNama);
      if (targetNum > 0 && rNum > 0) return rNum < targetNum;
      return true;
    })
    .sort((a, b) => parseDufahNum(b.dufahNama) - parseDufahNum(a.dufahNama));

  const prev = candidates[0];
  if (!prev || !prev.programId || !prev.kelasId) return null;
  if (!isAkbarnasProgramName(prev.program?.nama_indo)) return null;

  const wasBulan2 = prev.dufah
    ? prev.dufah.akbarnasBulan === 2
    : Boolean(prev.kelas?.is_akbarnas_b2);

  if (wasBulan2) return null;

  return {
    programId: prev.programId,
    kelasId: prev.kelasId,
  };
}
