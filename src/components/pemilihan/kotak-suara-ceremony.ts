// Aturan waktu layar "kotak suara": hasil disembunyikan selama pemilihan, lalu
// dibuka dari peringkat terbawah. Murni hitungan, tanpa React maupun Three.js.

export type HasilPaslon = { id: string; nomorUrut: number; suara: number };

export const DURASI = {
  segel: 3_400,
  total: 4_000,
  tegang: 4_200,
  peringkat: 4_800,
  jelangJuara: 3_600,
} as const;

/** Jeda setelah nama peringkat disebut sebelum angkanya mulai naik. */
export const JEDA_ANGKA = 900;
const LAMA_ANGKA = 1_700;

export type Tahap =
  | { langkah: "segel" | "total" | "tegang" | "jelangJuara" | "juara" | "kosong"; t: number }
  | { langkah: "peringkat"; peringkat: number; t: number };

/** Kebijakan yang sama dengan server: suara terbanyak, seri memakai nomor urut terkecil. */
export function urutkanHasil<T extends HasilPaslon>(paslon: T[]): T[] {
  return [...paslon].sort((a, b) => b.suara - a.suara || a.nomorUrut - b.nomorUrut);
}

/** Tahap pengumuman setelah `ms` milidetik sejak pemilihan ditutup. */
export function tahapPengumuman(ms: number, jumlahPaslon: number, totalSuara: number): Tahap {
  let t = Math.max(0, ms);
  if (t < DURASI.segel) return { langkah: "segel", t };
  t -= DURASI.segel;
  if (jumlahPaslon === 0 || totalSuara === 0) return { langkah: "kosong", t };
  if (t < DURASI.total) return { langkah: "total", t };
  t -= DURASI.total;
  if (t < DURASI.tegang) return { langkah: "tegang", t };
  t -= DURASI.tegang;
  for (let peringkat = jumlahPaslon; peringkat > 1; peringkat--) {
    if (t < DURASI.peringkat) return { langkah: "peringkat", peringkat, t };
    t -= DURASI.peringkat;
  }
  if (t < DURASI.jelangJuara) return { langkah: "jelangJuara", t };
  return { langkah: "juara", t: t - DURASI.jelangJuara };
}

/** Angka yang boleh tampil untuk satu peringkat; null berarti masih rahasia. */
export function angkaTerbuka(tahap: Tahap | null, peringkat: number, suara: number): number | null {
  if (!tahap) return null;
  if (tahap.langkah === "juara") return peringkat === 1 ? hitungNaik(tahap.t, suara) : suara;
  if (tahap.langkah === "jelangJuara") return peringkat > 1 ? suara : null;
  if (tahap.langkah !== "peringkat" || peringkat < tahap.peringkat) return null;
  if (peringkat > tahap.peringkat) return suara;
  return tahap.t < JEDA_ANGKA ? null : hitungNaik(tahap.t - JEDA_ANGKA, suara);
}

export function hitungNaik(t: number, nilai: number): number {
  const maju = Math.min(1, Math.max(0, t / LAMA_ANGKA));
  return Math.round(nilai * (1 - (1 - maju) ** 3));
}

export type SuaraSimulasi = { saat: number; paslon: number };

/**
 * Suara buatan untuk demo. Kekuatan tiap paslon diacak dan tidak pernah
 * ditampilkan, supaya yang mencoba demo pun ikut menebak.
 */
export function buatSuaraSimulasi(
  jumlahPaslon: number,
  jumlahSuara: number,
  durasi: number,
  acak: () => number = Math.random,
): SuaraSimulasi[] {
  if (jumlahPaslon < 1) return [];
  const bobot = Array.from({ length: jumlahPaslon }, () => 0.6 + acak());
  const totalBobot = bobot.reduce((a, b) => a + b, 0);
  return Array.from({ length: jumlahSuara }, () => {
    let sisa = acak() * totalBobot;
    let paslon = 0;
    while (paslon < jumlahPaslon - 1 && sisa >= bobot[paslon]) sisa -= bobot[paslon++];
    // Ramai di awal, lalu susulan merata; jeda kecil sebelum waktu habis.
    const posisi = acak() < 0.4 ? acak() * 0.35 : acak();
    return { saat: 800 + posisi * Math.max(0, durasi - 2_000), paslon };
  }).sort((a, b) => a.saat - b.saat);
}
