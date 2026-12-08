// Shared configuration, Google Fonts catalog, and WYSIWYG layout helpers
// for Share Ayat templates (web admin preview + mobile app payload).

export type ShareAyatFieldKey = "arab" | "terjemah" | "referensi";

export type ShareAyatAlign = "left" | "center" | "right";

export type ShareAyatFieldLayout = {
  /** Horizontal anchor in % (0..100) relative to 9:16 canvas width */
  x: number;
  /** Vertical anchor in % (0..100) relative to 9:16 canvas height */
  y: number;
  /** Maximum box width in % (20..98) relative to canvas width */
  maxWidth: number;
  /** Font size in reference px (based on 360px portrait width) */
  fontSize: number;
  align: ShareAyatAlign;
};

export type ShareAyatLayoutConfig = Record<ShareAyatFieldKey, ShareAyatFieldLayout>;

export const SHARE_AYAT_REF_WIDTH_PX = 360;

export const SHARE_AYAT_FIELD_META: Array<{
  key: ShareAyatFieldKey;
  label: string;
  minFont: number;
  maxFont: number;
  defaultFont: number;
}> = [
  { key: "arab", label: "Ayat Arab", minFont: 12, maxFont: 64, defaultFont: 26 },
  { key: "terjemah", label: "Terjemahan", minFont: 8, maxFont: 36, defaultFont: 14 },
  { key: "referensi", label: "Referensi Surah", minFont: 8, maxFont: 28, defaultFont: 12 },
];

export type FontOption = {
  value: string;
  label: string;
  googleFamily: string;
};

export const ARABIC_FONT_OPTIONS: FontOption[] = [
  { value: "Amiri", label: "Amiri (Naskh Klasik)", googleFamily: "Amiri" },
  { value: "Amiri Quran", label: "Amiri Quran (Mushaf Al-Qur'an)", googleFamily: "Amiri Quran" },
  { value: "Scheherazade New", label: "Scheherazade New (Mushaf Jelas)", googleFamily: "Scheherazade New" },
  { value: "Noto Naskh Arabic", label: "Noto Naskh Arabic (Naskh Modern)", googleFamily: "Noto Naskh Arabic" },
  { value: "Lateef", label: "Lateef (Kaligrafi Halus)", googleFamily: "Lateef" },
  { value: "Aref Ruqaa", label: "Aref Ruqaa (Kaligrafi Ruq'ah)", googleFamily: "Aref Ruqaa" },
  { value: "Reem Kufi", label: "Reem Kufi (Kufi Artistik)", googleFamily: "Reem Kufi" },
  { value: "Noto Kufi Arabic", label: "Noto Kufi Arabic (Kufi Modern)", googleFamily: "Noto Kufi Arabic" },
  { value: "Mirza", label: "Mirza (Naskh Elegan)", googleFamily: "Mirza" },
  { value: "Harmattan", label: "Harmattan (Naskh Bersih)", googleFamily: "Harmattan" },
  { value: "El Messiri", label: "El Messiri (Modern Artistik)", googleFamily: "El Messiri" },
  { value: "Cairo", label: "Cairo (Sans Arab Modern)", googleFamily: "Cairo" },
  { value: "Tajawal", label: "Tajawal (Sans Arab Ringan)", googleFamily: "Tajawal" },
  { value: "Marhey", label: "Marhey (Kaligrafi Kasual)", googleFamily: "Marhey" },
  { value: "Rakkas", label: "Rakkas (Display Ruq'ah Tebal)", googleFamily: "Rakkas" },
  { value: "Katibeh", label: "Katibeh (Naskh Dekoratif)", googleFamily: "Katibeh" },
  { value: "Almarai", label: "Almarai (Minimalis Rapi)", googleFamily: "Almarai" },
  { value: "IBM Plex Sans Arabic", label: "IBM Plex Sans Arabic (Editorial)", googleFamily: "IBM Plex Sans Arabic" },
];

export const LATIN_FONT_OPTIONS: FontOption[] = [
  { value: "Plus Jakarta Sans", label: "Plus Jakarta Sans (Modern)", googleFamily: "Plus Jakarta Sans" },
  { value: "Poppins", label: "Poppins (Geometris)", googleFamily: "Poppins" },
  { value: "Merriweather", label: "Merriweather (Serif Klasik)", googleFamily: "Merriweather" },
  { value: "Lora", label: "Lora (Editorial Serif)", googleFamily: "Lora" },
  { value: "Playfair Display", label: "Playfair Display (Elegan)", googleFamily: "Playfair Display" },
  { value: "Inter", label: "Inter (Clean UI)", googleFamily: "Inter" },
  { value: "Roboto", label: "Roboto (Clean Sans)", googleFamily: "Roboto" },
  { value: "Montserrat", label: "Montserrat (Bold Modern)", googleFamily: "Montserrat" },
  { value: "Crimson Pro", label: "Crimson Pro (Buku Klasik)", googleFamily: "Crimson Pro" },
  { value: "DM Sans", label: "DM Sans (Minimalis)", googleFamily: "DM Sans" },
];

const LEGACY_FONT_ALIASES: Record<string, string> = {
  ScheherazadeNew: "Scheherazade New",
  NotoNaskhArabic: "Noto Naskh Arabic",
  NotoKufiArabic: "Noto Kufi Arabic",
  PlusJakartaSans: "Plus Jakarta Sans",
  AmiriQuran: "Amiri Quran",
  ArefRuqaa: "Aref Ruqaa",
  ReemKufi: "Reem Kufi",
  ElMessiri: "El Messiri",
  PlayfairDisplay: "Playfair Display",
  CrimsonPro: "Crimson Pro",
  DMSans: "DM Sans",
  IBMPlexSansArabic: "IBM Plex Sans Arabic",
};

/**
 * Resolve stored/typed font name into a clean Google Fonts family name.
 * Preserves compatibility with legacy camelCase values like `ScheherazadeNew`.
 */
export function resolveGoogleFontFamily(raw: string | null | undefined, fallback = "Amiri"): string {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return fallback;
  if (LEGACY_FONT_ALIASES[trimmed]) return LEGACY_FONT_ALIASES[trimmed];
  return trimmed;
}

/**
 * Build a Google Fonts CSS2 stylesheet URL for one or more font families.
 * Uses clean family queries without strict weight restrictions so single-weight
 * Arabic display fonts (e.g. Amiri Quran, Rakkas, Katibeh) load reliably.
 */
export function buildGoogleFontsUrl(families: Array<string | null | undefined>): string | null {
  const unique = Array.from(
    new Set(
      families
        .map((f) => resolveGoogleFontFamily(f, ""))
        .map((f) => f.replace(/[^a-zA-Z0-9\s-]/g, "").trim())
        .filter(Boolean),
    ),
  );
  if (unique.length === 0) return null;
  const query = unique
    .map((fam) => `family=${encodeURIComponent(fam).replace(/%20/g, "+")}`)
    .join("&");
  return `https://fonts.googleapis.com/css2?${query}&display=swap`;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function defaultShareAyatLayout(
  posisiDefault = "center",
  sizes?: { ukuranArab?: number; ukuranTerjemah?: number; ukuranReferensi?: number },
): ShareAyatLayoutConfig {
  const arabSize = clamp(Number(sizes?.ukuranArab) || 26, 12, 64);
  const terjemahSize = clamp(Number(sizes?.ukuranTerjemah) || 14, 8, 36);
  const refSize = clamp(Number(sizes?.ukuranReferensi) || 12, 8, 28);

  if (posisiDefault === "top") {
    return {
      arab: { x: 50, y: 20, maxWidth: 86, fontSize: arabSize, align: "center" },
      terjemah: { x: 50, y: 33, maxWidth: 84, fontSize: terjemahSize, align: "center" },
      referensi: { x: 50, y: 42, maxWidth: 70, fontSize: refSize, align: "center" },
    };
  }
  if (posisiDefault === "bottom") {
    return {
      arab: { x: 50, y: 64, maxWidth: 86, fontSize: arabSize, align: "center" },
      terjemah: { x: 50, y: 77, maxWidth: 84, fontSize: terjemahSize, align: "center" },
      referensi: { x: 50, y: 86, maxWidth: 70, fontSize: refSize, align: "center" },
    };
  }
  return {
    arab: { x: 50, y: 42, maxWidth: 86, fontSize: arabSize, align: "center" },
    terjemah: { x: 50, y: 56, maxWidth: 84, fontSize: terjemahSize, align: "center" },
    referensi: { x: 50, y: 66, maxWidth: 70, fontSize: refSize, align: "center" },
  };
}

export function normalizeShareAyatLayout(
  raw: unknown,
  posisiDefault = "center",
  sizes?: { ukuranArab?: number; ukuranTerjemah?: number; ukuranReferensi?: number },
): ShareAyatLayoutConfig {
  const defaults = defaultShareAyatLayout(posisiDefault, sizes);
  if (!raw || typeof raw !== "object") return defaults;

  const obj = raw as Record<string, unknown>;
  const out: ShareAyatLayoutConfig = {
    arab: { ...defaults.arab },
    terjemah: { ...defaults.terjemah },
    referensi: { ...defaults.referensi },
  };

  for (const meta of SHARE_AYAT_FIELD_META) {
    const entry = obj[meta.key];
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    const def = defaults[meta.key];
    const alignVal = e.align === "left" || e.align === "right" || e.align === "center" ? e.align : def.align;
    out[meta.key] = {
      x: typeof e.x === "number" && Number.isFinite(e.x) ? round2(clamp(e.x, 0, 100)) : def.x,
      y: typeof e.y === "number" && Number.isFinite(e.y) ? round2(clamp(e.y, 0, 100)) : def.y,
      maxWidth:
        typeof e.maxWidth === "number" && Number.isFinite(e.maxWidth)
          ? round2(clamp(e.maxWidth, 20, 98))
          : def.maxWidth,
      fontSize:
        typeof e.fontSize === "number" && Number.isFinite(e.fontSize)
          ? Math.round(clamp(e.fontSize, meta.minFont, meta.maxFont))
          : def.fontSize,
      align: alignVal,
    };
  }

  return out;
}
