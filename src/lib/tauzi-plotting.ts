export interface TauziSantriItem {
  santriId: string;
  nama: string;
  gender: string | null;
  bulanKe: number;
  kategori: string | null;
  sakan?: string | null;
  // Program asal (dari RiwayatSantri / PPDB / ujian)
  programAsalId: string | null;
  programAsalNama: string | null;
  // Rekomendasi dari penguji Tauzi'
  programRekomendasiId: string | null;
  programRekomendasiNama: string | null;
  // Program efektif untuk pembagian kelas (rekomendasi > asal)
  effectiveProgramId: string | null;
  effectiveProgramNama: string | null;
  effectiveProgramKategori: string | null; // "REGULER" | "TURATS" | "HUFADZ" | null
  // Kelas saat ini (di RiwayatSantri dufah ini)
  currentKelasId: string | null;
  currentKelasNama: string | null;
  // Info Tauzi'
  pesertaTauziId: string | null;
  sudahTauzi: boolean;
  belumTauzi: boolean;
  nilaiTahriri: number | null;
  nilaiMuqobalah: number | null;
  penyimakNama: string | null;
  // Riwayat terakhir sebelum dufah ini
  riwayatTerakhir?: {
    dufahNama: string;
    dufahNomor: number | string;
    kelasNama: string | null;
    nilaiAkumulatif: number | null;
  } | null;
}

export interface PlottedClassBucket {
  kelasNama: string;
  santriIds: string[];
  baninCount: number;
  banatCount: number;
  unknownGenderCount: number;
  total: number;
}

export function isBaninGender(gender?: string | null): boolean {
  const g = String(gender || "").trim().toUpperCase();
  return g === "BANIN" || g === "L" || g === "LAKI-LAKI" || g === "LAKI LAKI" || g === "MALE" || g === "M";
}

export function isBanatGender(gender?: string | null): boolean {
  const g = String(gender || "").trim().toUpperCase();
  return g === "BANAT" || g === "P" || g === "PEREMPUAN" || g === "FEMALE" || g === "F";
}

/**
 * Menentukan apakah santri termasuk kategori BARU atau LAMA.
 * Klasifikasi diambil dari field `kategori` (BARU/LAMA), BUKAN dari `bulanKe`,
 * karena `bulanKe` bisa di-reset (mis. rollover tahun baru) sehingga tidak lagi
 * berarti "santri baru". KSU digolongkan LAMA (keputusan user).
 * Jika `kategori` kosong/tidak dikenal, fallback ke logika lama
 * (`bulanKe === 1` adalah BARU).
 */
export function isSantriBaru(santri?: { bulanKe?: number | null; kategori?: string | null } | null): boolean {
  const kat = String(santri?.kategori || "").trim().toUpperCase();
  if (kat === "BARU") return true;
  if (kat === "LAMA" || kat === "KSU") return false;
  // Fallback: kategori kosong/tidak dikenal -> pakai bulanKe seperti dulu.
  return santri?.bulanKe === 1;
}

function indexToExcelLetters(index: number): string {
  let n = index;
  let result = "";
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

/**
 * Generate nama kelas untuk suatu program:
 * - Jika 1 kelas: gunakan nama program persis tanpa abjad (contoh: "Shifr").
 * - Jika > 1 kelas: tambahkan abjad A, B, C, ... (contoh: "I'dad Awal A", "I'dad Awal B").
 */
export function generateClassNames(programNama: string, classCount: number): string[] {
  const cleanName = programNama.trim();
  const count = Math.max(1, Math.floor(classCount || 1));
  if (count === 1) {
    return [cleanName];
  }
  return Array.from({ length: count }, (_, idx) => `${cleanName} ${indexToExcelLetters(idx)}`);
}

/**
 * Membagi daftar santri ke `classNames` secara merata dengan menyeimbangkan:
 * 1) Jumlah Banin antar kelas (selisih maksimal 1)
 * 2) Jumlah Banat antar kelas (selisih maksimal 1)
 * 3) Total santri antar kelas (selisih maksimal 1)
 * Di dalam setiap kelas, daftar santri diurutkan abjad A-Z berdasarkan nama.
 */
export function distributeSantriEvenly<
  T extends { santriId: string; nama: string; gender?: string | null }
>(santriList: T[], classNames: string[]): PlottedClassBucket[] {
  const n = Math.max(1, classNames.length);
  const buckets: Array<{ kelasNama: string; members: T[] }> = classNames.map((kelasNama) => ({
    kelasNama,
    members: [],
  }));

  const sortByName = (a: T, b: T) => a.nama.localeCompare(b.nama, "id", { sensitivity: "base" });

  const banin = santriList.filter((s) => isBaninGender(s.gender)).sort(sortByName);
  const banat = santriList.filter((s) => isBanatGender(s.gender)).sort(sortByName);
  const others = santriList
    .filter((s) => !isBaninGender(s.gender) && !isBanatGender(s.gender))
    .sort(sortByName);

  // 1. Round-robin Banin dari indeks 0
  let cursor = 0;
  for (const s of banin) {
    buckets[cursor % n].members.push(s);
    cursor++;
  }

  // 2. Lanjutkan round-robin dari posisi cursor terakhir untuk Banat
  //    sehingga baik jumlah Banat maupun total santri per kelas maksimal selisih 1
  for (const s of banat) {
    buckets[cursor % n].members.push(s);
    cursor++;
  }

  // 3. Lanjutkan untuk gender yang belum tercatat (jika ada)
  for (const s of others) {
    buckets[cursor % n].members.push(s);
    cursor++;
  }

  return buckets.map((b) => {
    b.members.sort(sortByName);
    const baninCount = b.members.filter((m) => isBaninGender(m.gender)).length;
    const banatCount = b.members.filter((m) => isBanatGender(m.gender)).length;
    const unknownGenderCount = b.members.length - baninCount - banatCount;
    return {
      kelasNama: b.kelasNama,
      santriIds: b.members.map((m) => m.santriId),
      baninCount,
      banatCount,
      unknownGenderCount,
      total: b.members.length,
    };
  });
}

export interface WaByProgramInput {
  nama: string;
  gender?: string | null;
  bulanKe?: number | null;
  kategori?: string | null;
  programNama: string | null;
}

/**
 * Format pesan WA per program (untuk tombol Copy WA Santri Lama & Santri Baru):
 *
 * I'dad Awal (14 orang: 6 banin, 8 banat)
 * 1. Adila Ayu Rhofiah
 * 2. Ahmad Huda Mohtadi
 * ...
 */
export function formatWaByProgram(
  items: WaByProgramInput[],
  category: "LAMA" | "BARU" | "ALL"
): { text: string; totalSantri: number; totalPrograms: number } {
  const filtered = items.filter((item) => {
    if (category === "ALL") return true;
    const baru = isSantriBaru(item);
    return category === "BARU" ? baru : !baru;
  });

  const groups = new Map<string, WaByProgramInput[]>();
  for (const item of filtered) {
    const key = item.programNama?.trim() || "Belum Ada Program";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }

  const sortedProgramNames = Array.from(groups.keys()).sort((a, b) => {
    if (a === "Belum Ada Program") return 1;
    if (b === "Belum Ada Program") return -1;
    return a.localeCompare(b, "id", { sensitivity: "base" });
  });

  const sections: string[] = [];
  for (const progNama of sortedProgramNames) {
    const list = groups
      .get(progNama)!
      .slice()
      .sort((a, b) => a.nama.localeCompare(b.nama, "id", { sensitivity: "base" }));

    const baninCount = list.filter((s) => isBaninGender(s.gender)).length;
    const banatCount = list.filter((s) => isBanatGender(s.gender)).length;
    const unknownCount = list.length - baninCount - banatCount;

    const genderBreakdown =
      unknownCount > 0
        ? `${baninCount} banin, ${banatCount} banat, ${unknownCount} lainnya`
        : `${baninCount} banin, ${banatCount} banat`;

    const header = `${progNama} (${list.length} orang: ${genderBreakdown})`;
    const lines = list.map((s, idx) => `${idx + 1}. ${s.nama}`);
    sections.push(`${header}\n${lines.join("\n")}`);
  }

  return {
    text: sections.join("\n\n"),
    totalSantri: filtered.length,
    totalPrograms: sortedProgramNames.length,
  };
}

export interface WaHasilAkhirInput {
  nama: string;
  kelasNama: string | null;
  belumTauzi?: boolean;
}

/**
 * Format pesan WA Hasil Akhir Tauzi' Fusul per kelas dengan penomoran santri:
 *
 * 📂HASIL AKHIR TAUZI FUSUL SANTRI MARKAZ ARABIYAH DUF'AH 95📂
 *
 * SHIFR
 *
 * 1. Abdal Ilah Ali
 * 2. Ahmad Takbir
 * ...
 */
export function formatWaHasilAkhirByKelas(
  items: WaHasilAkhirInput[],
  dufahNama: string,
  lembagaTitle = "MARKAZ ARABIYAH"
): { text: string; totalSantri: number; totalKelas: number } {
  const groups = new Map<string, WaHasilAkhirInput[]>();
  for (const item of items) {
    const kelasKey = item.kelasNama?.trim();
    if (!kelasKey) continue;
    if (!groups.has(kelasKey)) groups.set(kelasKey, []);
    groups.get(kelasKey)!.push(item);
  }

  const sortedKelas = Array.from(groups.keys()).sort((a, b) =>
    a.localeCompare(b, "id", { sensitivity: "base" })
  );

  const dufahUpper = dufahNama.trim().toUpperCase();
  const titleLine = `📂HASIL AKHIR TAUZI FUSUL SANTRI ${lembagaTitle.trim().toUpperCase()} ${dufahUpper}📂`;

  if (sortedKelas.length === 0) {
    return { text: "", totalSantri: 0, totalKelas: 0 };
  }

  let totalSantri = 0;
  const sections: string[] = [titleLine];

  for (const kelasNama of sortedKelas) {
    const list = groups
      .get(kelasNama)!
      .slice()
      .sort((a, b) => a.nama.localeCompare(b.nama, "id", { sensitivity: "base" }));
    totalSantri += list.length;

    const numbered = list.map((s, idx) => `${idx + 1}. ${s.nama}`).join("\n");
    sections.push(`${kelasNama.toUpperCase()}\n\n${numbered}`);
  }

  return {
    text: sections.join("\n\n"),
    totalSantri,
    totalKelas: sortedKelas.length,
  };
}
