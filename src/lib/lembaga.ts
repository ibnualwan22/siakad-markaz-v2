// Pemetaan lembaga (Markaz Arabiyah / Turats / Hufadz) untuk filter & label periode.
// Satu-satunya sumber kebenaran untuk istilah + nomor periode berjalan.
// Nomor periode dihitung otomatis dari nama Duf'ah aktif (mis. Duf'ah 96 -> Marhalah 7, Nukhbah 3),
// dengan fallback ke nilai `current` pada LEMBAGA_LIST bila nama Duf'ah belum tersedia.

export type LembagaId = "ARABIYAH" | "TURATS" | "HUFADZ";

export const LEMBAGA_LIST: {
  id: LembagaId;
  label: string;
  term: string;
  current: number;
}[] = [
  { id: "ARABIYAH", label: "Markaz Arabiyah", term: "Duf'ah", current: 96 },
  { id: "TURATS", label: "Markaz Turats", term: "Marhalah", current: 7 },
  { id: "HUFADZ", label: "Markaz Hufadz", term: "Nukhbah", current: 3 },
];

export function parseDufahNumber(dufahNama?: string | null): number | null {
  const m = String(dufahNama || "").match(/(\d+)/);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Konversi nomor Duf'ah ke nomor periode lembaga:
// - ARABIYAH (Duf'ah): N (mis. 96)
// - TURATS (Marhalah): N - 89 (mis. 94 -> 5, 95 -> 6, 96 -> 7)
// - HUFADZ (Nukhbah): N - 93 (mis. 94 -> 1, 95 -> 2, 96 -> 3)
export function lembagaPeriodeNumber(
  id: LembagaId,
  dufahNama?: string | null
): number {
  const n = parseDufahNumber(dufahNama);
  if (n !== null) {
    if (id === "TURATS") return Math.max(1, n - 89);
    if (id === "HUFADZ") return Math.max(1, n - 93);
    return n;
  }
  return LEMBAGA_LIST.find((x) => x.id === id)?.current ?? 1;
}

// Program.kategori -> lembaga. Nilai selain TURATS/HUFADZ (REGULER, USBUAIN,
// null) mengikuti konvensi lama: default REGULER = Markaz Arabiyah.
export function lembagaFromProgramKategori(kategori?: string | null): LembagaId {
  if (kategori === "TURATS") return "TURATS";
  if (kategori === "HUFADZ") return "HUFADZ";
  return "ARABIYAH";
}

export function lembagaLabel(id: LembagaId): string {
  return LEMBAGA_LIST.find((l) => l.id === id)?.label ?? "Markaz Arabiyah";
}

// Istilah periode saja (tanpa nomor), mis. "Marhalah" — untuk label seperti "Riwayat Marhalah".
export function lembagaTerm(id: LembagaId): string {
  return LEMBAGA_LIST.find((l) => l.id === id)?.term ?? "Duf'ah";
}

// Label periode berjalan untuk satu lembaga, mis. "Marhalah 7".
export function lembagaPeriodeLabel(
  id: LembagaId,
  dufahNama?: string | null
): string {
  const l = LEMBAGA_LIST.find((x) => x.id === id);
  if (!l) return "";
  return `${l.term} ${lembagaPeriodeNumber(id, dufahNama)}`;
}

// Label periode untuk satu baris santri: bila riwayatnya adalah dufah aktif,
// tampilkan istilah lembaganya; bila riwayat lama, tampilkan nama dufah apa adanya
// (tidak ditebak konversinya).
export function santriPeriodeLabel(
  lembagaId: LembagaId,
  dufahNama: string | null | undefined,
  activeDufahName: string | null | undefined
): string {
  if (dufahNama && activeDufahName && dufahNama === activeDufahName) {
    return lembagaPeriodeLabel(lembagaId, activeDufahName);
  }
  return dufahNama ?? "-";
}

export const LEMBAGA_FILTER_OPTIONS: { value: string; label: string }[] = [
  { value: "SEMUA", label: "Semua Lembaga" },
  ...LEMBAGA_LIST.map((l) => ({ value: l.id, label: l.label })),
];
