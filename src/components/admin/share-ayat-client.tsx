"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Edit2,
  Trash2,
  X,
  Upload,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Move,
  Type,
} from "lucide-react";
import {
  ARABIC_FONT_OPTIONS,
  LATIN_FONT_OPTIONS,
  SHARE_AYAT_FIELD_META,
  SHARE_AYAT_REF_WIDTH_PX,
  buildGoogleFontsUrl,
  defaultShareAyatLayout,
  normalizeShareAyatLayout,
  resolveGoogleFontFamily,
  type ShareAyatAlign,
  type ShareAyatFieldKey,
  type ShareAyatLayoutConfig,
} from "@/lib/share-ayat";

export type ShareAyatTemplateItem = {
  id: string;
  nama: string;
  backgroundUrl: string;
  backgroundPublicId: string | null;
  fontArab: string;
  fontTerjemah: string;
  ukuranArab?: number;
  ukuranTerjemah?: number;
  ukuranReferensi?: number;
  warnaTeks: string;
  warnaTerjemah: string;
  overlayGelap: number;
  posisiDefault: string;
  layoutConfig?: unknown;
  isActive: boolean;
  urutan: number;
  createdAt: Date | string;
};

const STEP_OPTIONS = [0.5, 1, 2, 5] as const;

const SAMPLE_VERSES = {
  pendek: {
    arab: "فَإِنَّ مَعَ الْعُسْرِ يُسْرًا",
    terjemah: "“Maka sesungguhnya bersama kesulitan ada kemudahan.”",
    referensi: "QS. Al-Insyirah: 5",
  },
  panjang: {
    arab: "وَمَن يَتَّقِ اللَّهَ يَجْعَل لَّهُ مَخْرَجًا ۝ وَيَرْزُقْهُ مِنْ حَيْثُ لَا يَحْتَسِبُ",
    terjemah:
      "“Barang siapa bertakwa kepada Allah niscaya Dia akan membukakan jalan keluar baginya, dan Dia memberinya rezeki dari arah yang tidak disangka-sangkanya.”",
    referensi: "QS. At-Talaq: 2–3",
  },
} as const;

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function useDynamicGoogleFonts(families: string[]) {
  const key = useMemo(() => {
    const clean = Array.from(
      new Set(
        families
          .map((f) => resolveGoogleFontFamily(f, ""))
          .filter(Boolean),
      ),
    ).sort();
    return clean.join("|");
  }, [families]);

  useEffect(() => {
    const list = key ? key.split("|") : [];
    const url = buildGoogleFontsUrl(list);
    if (!url) return;

    const timer = window.setTimeout(() => {
      const linkId = "share-ayat-dynamic-google-fonts";
      let link = document.getElementById(linkId) as HTMLLinkElement | null;
      if (!link) {
        link = document.createElement("link");
        link.id = linkId;
        link.rel = "stylesheet";
        document.head.appendChild(link);
      }
      if (link.href !== url) {
        link.href = url;
      }
    }, 220);

    return () => window.clearTimeout(timer);
  }, [key]);
}

function ShareAyatCardPreview({
  item,
}: {
  item: ShareAyatTemplateItem;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [boxWidth, setBoxWidth] = useState(220);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const update = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setBoxWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layout = useMemo(
    () =>
      normalizeShareAyatLayout(item.layoutConfig, item.posisiDefault, {
        ukuranArab: item.ukuranArab,
        ukuranTerjemah: item.ukuranTerjemah,
        ukuranReferensi: item.ukuranReferensi,
      }),
    [item.layoutConfig, item.posisiDefault, item.ukuranArab, item.ukuranTerjemah, item.ukuranReferensi],
  );

  const scale = boxWidth / SHARE_AYAT_REF_WIDTH_PX;
  const arabFont = resolveGoogleFontFamily(item.fontArab, "Amiri");
  const latinFont = resolveGoogleFontFamily(item.fontTerjemah, "Plus Jakarta Sans");

  return (
    <div ref={boxRef} className="relative aspect-[9/16] w-full overflow-hidden bg-slate-900">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={item.backgroundUrl}
        alt={item.nama}
        className="h-full w-full object-cover"
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{ backgroundColor: `rgba(0,0,0,${item.overlayGelap})` }}
      />

      {/* Ayat Arab */}
      <div
        className="pointer-events-none absolute"
        style={{
          left: `${layout.arab.x}%`,
          top: `${layout.arab.y}%`,
          width: `${layout.arab.maxWidth}%`,
          transform: "translate(-50%, -50%)",
          textAlign: layout.arab.align,
        }}
      >
        <p
          dir="rtl"
          style={{
            color: item.warnaTeks,
            fontFamily: `"${arabFont}", "Amiri", serif`,
            fontSize: `${Math.max(9, layout.arab.fontSize * scale)}px`,
            lineHeight: 1.75,
            fontWeight: 700,
          }}
        >
          {SAMPLE_VERSES.pendek.arab}
        </p>
      </div>

      {/* Terjemahan */}
      <div
        className="pointer-events-none absolute"
        style={{
          left: `${layout.terjemah.x}%`,
          top: `${layout.terjemah.y}%`,
          width: `${layout.terjemah.maxWidth}%`,
          transform: "translate(-50%, -50%)",
          textAlign: layout.terjemah.align,
        }}
      >
        <p
          style={{
            color: item.warnaTerjemah,
            fontFamily: `"${latinFont}", sans-serif`,
            fontSize: `${Math.max(7, layout.terjemah.fontSize * scale)}px`,
            lineHeight: 1.45,
          }}
        >
          {SAMPLE_VERSES.pendek.terjemah}
        </p>
      </div>

      {/* Referensi */}
      <div
        className="pointer-events-none absolute"
        style={{
          left: `${layout.referensi.x}%`,
          top: `${layout.referensi.y}%`,
          width: `${layout.referensi.maxWidth}%`,
          transform: "translate(-50%, -50%)",
          textAlign: layout.referensi.align,
        }}
      >
        <p
          style={{
            color: item.warnaTerjemah,
            fontFamily: `"${latinFont}", sans-serif`,
            fontSize: `${Math.max(6.5, layout.referensi.fontSize * scale)}px`,
            lineHeight: 1.3,
            fontWeight: 600,
            opacity: 0.92,
          }}
        >
          {SAMPLE_VERSES.pendek.referensi}
        </p>
      </div>

      <span
        className={`absolute left-2.5 top-2.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
          item.isActive ? "bg-emerald-600 text-white" : "bg-slate-600 text-white"
        }`}
      >
        {item.isActive ? "Aktif" : "Nonaktif"}
      </span>
    </div>
  );
}

export function ShareAyatClient({
  initialData,
  canEdit,
}: {
  initialData: ShareAyatTemplateItem[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [items, setItems] = useState<ShareAyatTemplateItem[]>(initialData);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editItem, setEditItem] = useState<ShareAyatTemplateItem | null>(null);

  const [nama, setNama] = useState("");
  const [fontArab, setFontArab] = useState("Amiri");
  const [fontTerjemah, setFontTerjemah] = useState("Plus Jakarta Sans");
  const [warnaTeks, setWarnaTeks] = useState("#FFFFFF");
  const [warnaTerjemah, setWarnaTerjemah] = useState("#E5E7EB");
  const [overlayGelap, setOverlayGelap] = useState(0.35);
  const [posisiDefault, setPosisiDefault] = useState("center");
  const [layoutConfig, setLayoutConfig] = useState<ShareAyatLayoutConfig>(() =>
    defaultShareAyatLayout("center"),
  );
  const [selectedField, setSelectedField] = useState<ShareAyatFieldKey>("arab");
  const [stepSize, setStepSize] = useState<number>(1);
  const [sampleMode, setSampleMode] = useState<"pendek" | "panjang">("pendek");
  const [isActive, setIsActive] = useState(true);
  const [urutan, setUrutan] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const stageRef = useRef<HTMLDivElement>(null);
  const [stageWidth, setStageWidth] = useState(288);
  const dragRef = useRef<{
    key: ShareAyatFieldKey;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    w: number;
    h: number;
  } | null>(null);

  // Muat dinamis seluruh Google Fonts yang dipakai di kartu & editor secara real-time
  const allFontFamilies = useMemo(() => {
    const fams: string[] = [fontArab, fontTerjemah];
    for (const it of items) {
      fams.push(it.fontArab, it.fontTerjemah);
    }
    return fams;
  }, [fontArab, fontTerjemah, items]);

  useDynamicGoogleFonts(allFontFamilies);

  useEffect(() => {
    if (!isModalOpen) return;
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setStageWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isModalOpen]);

  // Dukungan tombol panah keyboard saat modal editor terbuka
  useEffect(() => {
    if (!isModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
      e.preventDefault();
      const mult = e.shiftKey ? 5 : stepSize;
      const dx = e.key === "ArrowLeft" ? -mult : e.key === "ArrowRight" ? mult : 0;
      const dy = e.key === "ArrowUp" ? -mult : e.key === "ArrowDown" ? mult : 0;
      setLayoutConfig((prev) => {
        const cur = prev[selectedField];
        return {
          ...prev,
          [selectedField]: {
            ...cur,
            x: round2(clamp(cur.x + dx, 0, 100)),
            y: round2(clamp(cur.y + dy, 0, 100)),
          },
        };
      });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isModalOpen, selectedField, stepSize]);

  const openModal = (item?: ShareAyatTemplateItem) => {
    setErrorMsg("");
    setFile(null);
    setSelectedField("arab");
    if (item) {
      setEditItem(item);
      setNama(item.nama);
      setFontArab(resolveGoogleFontFamily(item.fontArab, "Amiri"));
      setFontTerjemah(resolveGoogleFontFamily(item.fontTerjemah, "Plus Jakarta Sans"));
      setWarnaTeks(item.warnaTeks);
      setWarnaTerjemah(item.warnaTerjemah);
      setOverlayGelap(item.overlayGelap);
      setPosisiDefault(item.posisiDefault);
      setLayoutConfig(
        normalizeShareAyatLayout(item.layoutConfig, item.posisiDefault, {
          ukuranArab: item.ukuranArab,
          ukuranTerjemah: item.ukuranTerjemah,
          ukuranReferensi: item.ukuranReferensi,
        }),
      );
      setIsActive(item.isActive);
      setUrutan(item.urutan);
      setPreviewUrl(item.backgroundUrl);
    } else {
      setEditItem(null);
      setNama("");
      setFontArab("Amiri");
      setFontTerjemah("Plus Jakarta Sans");
      setWarnaTeks("#FFFFFF");
      setWarnaTerjemah("#E5E7EB");
      setOverlayGelap(0.35);
      setPosisiDefault("center");
      setLayoutConfig(defaultShareAyatLayout("center"));
      setIsActive(true);
      setUrutan(items.length + 1);
      setPreviewUrl("");
    }
    setIsModalOpen(true);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
  };

  const updateSelectedField = (
    patch: Partial<{ x: number; y: number; maxWidth: number; fontSize: number; align: ShareAyatAlign }>,
  ) => {
    setLayoutConfig((prev) => ({
      ...prev,
      [selectedField]: {
        ...prev[selectedField],
        ...patch,
      },
    }));
  };

  const nudgeSelected = (dx: number, dy: number) => {
    setLayoutConfig((prev) => {
      const cur = prev[selectedField];
      return {
        ...prev,
        [selectedField]: {
          ...cur,
          x: round2(clamp(cur.x + dx, 0, 100)),
          y: round2(clamp(cur.y + dy, 0, 100)),
        },
      };
    });
  };

  const applyPositionPreset = (preset: "top" | "center" | "bottom") => {
    setPosisiDefault(preset);
    setLayoutConfig((prev) =>
      defaultShareAyatLayout(preset, {
        ukuranArab: prev.arab.fontSize,
        ukuranTerjemah: prev.terjemah.fontSize,
        ukuranReferensi: prev.referensi.fontSize,
      }),
    );
  };

  const onFieldPointerDown = (e: React.PointerEvent, key: ShareAyatFieldKey) => {
    if (!stageRef.current) return;
    e.stopPropagation();
    setSelectedField(key);
    const rect = stageRef.current.getBoundingClientRect();
    const cur = layoutConfig[key];
    dragRef.current = {
      key,
      startX: e.clientX,
      startY: e.clientY,
      origX: cur.x,
      origY: cur.y,
      w: rect.width,
      h: rect.height,
    };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* abaikan */
    }
  };

  const onStagePointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dxPct = ((e.clientX - d.startX) / d.w) * 100;
    const dyPct = ((e.clientY - d.startY) / d.h) * 100;
    const nx = round2(clamp(d.origX + dxPct, 0, 100));
    const ny = round2(clamp(d.origY + dyPct, 0, 100));
    setLayoutConfig((prev) => ({
      ...prev,
      [d.key]: {
        ...prev[d.key],
        x: nx,
        y: ny,
      },
    }));
  };

  const onStagePointerUp = () => {
    dragRef.current = null;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    if (!editItem && !file) {
      setErrorMsg("Silakan unggah gambar background potrait terlebih dahulu.");
      return;
    }

    setSaving(true);
    try {
      const formData = new FormData();
      if (editItem) formData.append("id", editItem.id);
      formData.append("nama", nama);
      formData.append("fontArab", resolveGoogleFontFamily(fontArab, "Amiri"));
      formData.append("fontTerjemah", resolveGoogleFontFamily(fontTerjemah, "Plus Jakarta Sans"));
      formData.append("ukuranArab", String(layoutConfig.arab.fontSize));
      formData.append("ukuranTerjemah", String(layoutConfig.terjemah.fontSize));
      formData.append("ukuranReferensi", String(layoutConfig.referensi.fontSize));
      formData.append("warnaTeks", warnaTeks);
      formData.append("warnaTerjemah", warnaTerjemah);
      formData.append("overlayGelap", String(overlayGelap));
      formData.append("posisiDefault", posisiDefault);
      formData.append("layoutConfig", JSON.stringify(layoutConfig));
      formData.append("isActive", String(isActive));
      formData.append("urutan", String(urutan));
      if (file) formData.append("file", file);

      const res = await fetch("/api/admin/share-ayat", {
        method: editItem ? "PATCH" : "POST",
        body: formData,
      });

      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || "Gagal menyimpan desain.");
        return;
      }

      if (editItem) {
        setItems((prev) => prev.map((it) => (it.id === body.id ? body : it)));
      } else {
        setItems((prev) => [body, ...prev]);
      }
      setIsModalOpen(false);
      router.refresh();
    } catch {
      setErrorMsg("Terjadi kesalahan koneksi saat menyimpan.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (item: ShareAyatTemplateItem) => {
    try {
      const res = await fetch("/api/admin/share-ayat", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, isActive: !item.isActive }),
      });
      if (res.ok) {
        const updated = await res.json();
        setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
        router.refresh();
      }
    } catch {
      alert("Gagal mengubah status.");
    }
  };

  const handleDelete = async (item: ShareAyatTemplateItem) => {
    if (!confirm(`Hapus desain "${item.nama}"? Gambar di Cloudinary juga akan dihapus.`)) return;
    try {
      const res = await fetch(`/api/admin/share-ayat?id=${encodeURIComponent(item.id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setItems((prev) => prev.filter((it) => it.id !== item.id));
        router.refresh();
      } else {
        alert("Gagal menghapus desain.");
      }
    } catch {
      alert("Terjadi kesalahan saat menghapus.");
    }
  };

  const selectedMeta =
    SHARE_AYAT_FIELD_META.find((m) => m.key === selectedField) ?? SHARE_AYAT_FIELD_META[0];
  const selectedCfg = layoutConfig[selectedField];
  const stageScale = stageWidth / SHARE_AYAT_REF_WIDTH_PX;
  const resolvedArabFont = resolveGoogleFontFamily(fontArab, "Amiri");
  const resolvedLatinFont = resolveGoogleFontFamily(fontTerjemah, "Plus Jakarta Sans");
  const sample = SAMPLE_VERSES[sampleMode];

  const isPresetArab = ARABIC_FONT_OPTIONS.some((o) => o.value === resolvedArabFont);
  const isPresetLatin = LATIN_FONT_OPTIONS.some((o) => o.value === resolvedLatinFont);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--color-text-muted)]">
          Disarankan menggunakan gambar potrait rasio <strong>9:16</strong> (misal 1080×1920 px). Posisi teks, ukuran font, dan jenis font langsung tersinkron ke aplikasi mobile.
        </p>
        {canEdit && (
          <button
            onClick={() => openModal()}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            Tambah Desain Share Ayat
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--color-border)] p-10 text-center text-sm text-[var(--color-text-muted)]">
          Belum ada desain Share Ayat. Klik &ldquo;Tambah Desain Share Ayat&rdquo; untuk mengunggah background pertama.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((item) => {
            const normLayout = normalizeShareAyatLayout(item.layoutConfig, item.posisiDefault, {
              ukuranArab: item.ukuranArab,
              ukuranTerjemah: item.ukuranTerjemah,
              ukuranReferensi: item.ukuranReferensi,
            });
            return (
              <div
                key={item.id}
                className="overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] shadow-sm"
              >
                <ShareAyatCardPreview item={item} />

                <div className="space-y-2 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-semibold text-[var(--color-text)]">{item.nama}</h3>
                      <p className="truncate text-xs text-[var(--color-text-muted)]">
                        Arab: {resolveGoogleFontFamily(item.fontArab, "Amiri")} ({normLayout.arab.fontSize}px)
                      </p>
                      <p className="truncate text-[11px] text-[var(--color-text-muted)]">
                        Terjemah: {resolveGoogleFontFamily(item.fontTerjemah, "Plus Jakarta Sans")} ({normLayout.terjemah.fontSize}px)
                      </p>
                    </div>
                    <span className="shrink-0 rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                      #{item.urutan}
                    </span>
                  </div>

                  {canEdit && (
                    <div className="flex items-center justify-end gap-1.5 border-t border-[var(--color-border)] pt-2">
                      <button
                        onClick={() => handleToggleActive(item)}
                        title={item.isActive ? "Nonaktifkan" : "Aktifkan"}
                        className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100"
                      >
                        {item.isActive ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                      </button>
                      <button
                        onClick={() => openModal(item)}
                        title="Edit desain & layout"
                        className="rounded-md p-1.5 text-blue-600 hover:bg-blue-50"
                      >
                        <Edit2 className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(item)}
                        title="Hapus desain"
                        className="rounded-md p-1.5 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4">
          <div className="max-h-[94vh] w-full max-w-5xl overflow-y-auto rounded-2xl bg-[var(--color-surface)] p-5 sm:p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between gap-3 border-b border-[var(--color-border)] pb-3">
              <div>
                <h2 className="text-lg font-bold text-[var(--color-text)]">
                  {editItem ? "Edit Desain & Layout Share Ayat" : "Tambah Desain & Layout Share Ayat"}
                </h2>
                <p className="text-xs text-[var(--color-text-muted)]">
                  Klik &amp; seret teks langsung di kanvas preview (atau pakai tombol panah) untuk mengatur posisi yang tersimpan ke aplikasi mobile.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1.5 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errorMsg}</div>
            )}

            <form onSubmit={handleSave} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Kolom Kiri: Pengaturan Desain, Font, Warna & Kontrol Elemen Terpilih */}
              <div className="space-y-4 lg:col-span-7">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold">Nama Desain</label>
                    <input
                      required
                      value={nama}
                      onChange={(e) => setNama(e.target.value)}
                      placeholder="Contoh: Klasik Emas"
                      className="w-full rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Urutan Tampil</label>
                    <input
                      type="number"
                      value={urutan}
                      onChange={(e) => setUrutan(Number(e.target.value))}
                      className="w-full rounded-lg border border-[var(--color-border)] px-2.5 py-2 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold">
                    Gambar Background Potrait (Cloudinary)
                  </label>
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--color-border)] px-3 py-2.5 text-sm hover:bg-slate-50">
                    <Upload className="h-4 w-4" />
                    <span className="truncate">
                      {file ? file.name : editItem ? "Ganti gambar background (opsional)" : "Pilih gambar potrait 9:16 (max 10MB)"}
                    </span>
                    <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
                  </label>
                </div>

                {/* Pilihan Font Arab & Terjemahan (Preset + Input Manual Google Font) */}
                <div className="rounded-xl border border-[var(--color-border)] bg-slate-50/70 p-3.5 space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <Type className="h-3.5 w-3.5" />
                    <span>Pengaturan Font (Google Fonts — Live Preview)</span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold">Font Ayat Arab</label>
                      <select
                        value={isPresetArab ? resolvedArabFont : "__custom__"}
                        onChange={(e) => {
                          if (e.target.value !== "__custom__") {
                            setFontArab(e.target.value);
                          }
                        }}
                        className="w-full rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs"
                      >
                        {ARABIC_FONT_OPTIONS.map((f) => (
                          <option key={f.value} value={f.value}>
                            {f.label}
                          </option>
                        ))}
                        {!isPresetArab && (
                          <option value="__custom__">Kustom: {resolvedArabFont}</option>
                        )}
                      </select>
                      <input
                        type="text"
                        value={fontArab}
                        onChange={(e) => setFontArab(e.target.value)}
                        list="share-ayat-arabic-fonts"
                        placeholder="Atau ketik nama Google Font Arab..."
                        className="w-full rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs"
                      />
                      <datalist id="share-ayat-arabic-fonts">
                        {ARABIC_FONT_OPTIONS.map((f) => (
                          <option key={f.value} value={f.value} />
                        ))}
                      </datalist>
                      <p className="text-[10px] text-[var(--color-text-muted)]">
                        Bisa ketik manual nama Google Font Arab lain (mis. <code>Gulzar</code>, <code>Vibes</code>, <code>Qahiri</code>, <code>Lalezar</code>, <code>Changa</code>).
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold">Font Terjemahan &amp; Referensi</label>
                      <select
                        value={isPresetLatin ? resolvedLatinFont : "__custom__"}
                        onChange={(e) => {
                          if (e.target.value !== "__custom__") {
                            setFontTerjemah(e.target.value);
                          }
                        }}
                        className="w-full rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs"
                      >
                        {LATIN_FONT_OPTIONS.map((f) => (
                          <option key={f.value} value={f.value}>
                            {f.label}
                          </option>
                        ))}
                        {!isPresetLatin && (
                          <option value="__custom__">Kustom: {resolvedLatinFont}</option>
                        )}
                      </select>
                      <input
                        type="text"
                        value={fontTerjemah}
                        onChange={(e) => setFontTerjemah(e.target.value)}
                        list="share-ayat-latin-fonts"
                        placeholder="Atau ketik nama Google Font Latin..."
                        className="w-full rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs"
                      />
                      <datalist id="share-ayat-latin-fonts">
                        {LATIN_FONT_OPTIONS.map((f) => (
                          <option key={f.value} value={f.value} />
                        ))}
                      </datalist>
                      <p className="text-[10px] text-[var(--color-text-muted)]">
                        Bisa ketik manual nama Google Font lain (mis. <code>Nunito</code>, <code>Outfit</code>, <code>EB Garamond</code>).
                      </p>
                    </div>
                  </div>
                </div>

                {/* Warna & Overlay */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Warna Ayat Arab</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={warnaTeks}
                        onChange={(e) => setWarnaTeks(e.target.value)}
                        className="h-9 w-11 cursor-pointer rounded border border-[var(--color-border)]"
                      />
                      <input
                        value={warnaTeks}
                        onChange={(e) => setWarnaTeks(e.target.value)}
                        className="w-full rounded-lg border border-[var(--color-border)] px-2 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Warna Terjemahan</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={warnaTerjemah}
                        onChange={(e) => setWarnaTerjemah(e.target.value)}
                        className="h-9 w-11 cursor-pointer rounded border border-[var(--color-border)]"
                      />
                      <input
                        value={warnaTerjemah}
                        onChange={(e) => setWarnaTerjemah(e.target.value)}
                        className="w-full rounded-lg border border-[var(--color-border)] px-2 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">
                      Overlay Gelap ({Math.round(overlayGelap * 100)}%)
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="0.85"
                      step="0.05"
                      value={overlayGelap}
                      onChange={(e) => setOverlayGelap(Number(e.target.value))}
                      className="mt-2 w-full"
                    />
                  </div>
                </div>

                {/* Panel Layout Editor (ala Layout Syahadah) */}
                <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-blue-900">
                      <Move className="h-3.5 w-3.5" />
                      <span>Atur Posisi &amp; Ukuran Teks</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] text-slate-500 mr-1">Preset:</span>
                      {(
                        [
                          { id: "top", label: "Atas" },
                          { id: "center", label: "Tengah" },
                          { id: "bottom", label: "Bawah" },
                        ] as const
                      ).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => applyPositionPreset(p.id)}
                          className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                            posisiDefault === p.id
                              ? "bg-blue-600 text-white"
                              : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setLayoutConfig(defaultShareAyatLayout(posisiDefault))}
                        title="Reset posisi & ukuran default"
                        className="ml-1 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset
                      </button>
                    </div>
                  </div>

                  {/* Pilih Elemen Aktif */}
                  <div className="grid grid-cols-3 gap-1.5">
                    {SHARE_AYAT_FIELD_META.map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => setSelectedField(m.key)}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                          selectedField === m.key
                            ? "bg-blue-600 text-white shadow-sm"
                            : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        {m.label} ({layoutConfig[m.key].fontSize}px)
                      </button>
                    ))}
                  </div>

                  {/* Ukuran Font + Lebar Maks + Perataan */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">
                          Ukuran Font — {selectedMeta.label}
                        </span>
                        <span className="font-mono font-bold text-blue-700">
                          {selectedCfg.fontSize} px
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedField({
                              fontSize: clamp(
                                selectedCfg.fontSize - 1,
                                selectedMeta.minFont,
                                selectedMeta.maxFont,
                              ),
                            })
                          }
                          className="h-7 w-7 rounded border border-slate-300 bg-slate-50 text-sm font-bold hover:bg-slate-100"
                        >
                          −
                        </button>
                        <input
                          type="range"
                          min={selectedMeta.minFont}
                          max={selectedMeta.maxFont}
                          step={1}
                          value={selectedCfg.fontSize}
                          onChange={(e) =>
                            updateSelectedField({ fontSize: Number(e.target.value) })
                          }
                          className="flex-1"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedField({
                              fontSize: clamp(
                                selectedCfg.fontSize + 1,
                                selectedMeta.minFont,
                                selectedMeta.maxFont,
                              ),
                            })
                          }
                          className="h-7 w-7 rounded border border-slate-300 bg-slate-50 text-sm font-bold hover:bg-slate-100"
                        >
                          +
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] font-semibold text-slate-600">
                          Lebar Maks ({selectedCfg.maxWidth}%)
                        </span>
                        <input
                          type="range"
                          min={20}
                          max={98}
                          step={1}
                          value={selectedCfg.maxWidth}
                          onChange={(e) =>
                            updateSelectedField({ maxWidth: Number(e.target.value) })
                          }
                          className="w-28"
                        />
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] font-semibold text-slate-600">Perataan</span>
                        <div className="inline-flex overflow-hidden rounded-md border border-slate-200">
                          {(
                            [
                              { id: "left", icon: AlignLeft, title: "Rata Kiri" },
                              { id: "center", icon: AlignCenter, title: "Rata Tengah" },
                              { id: "right", icon: AlignRight, title: "Rata Kanan" },
                            ] as const
                          ).map((a) => {
                            const Icon = a.icon;
                            return (
                              <button
                                key={a.id}
                                type="button"
                                title={a.title}
                                onClick={() => updateSelectedField({ align: a.id })}
                                className={`px-2 py-1 ${
                                  selectedCfg.align === a.id
                                    ? "bg-blue-600 text-white"
                                    : "bg-white text-slate-600 hover:bg-slate-100"
                                }`}
                              >
                                <Icon className="h-3.5 w-3.5" />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Geser Posisi (D-Pad + Koordinat X/Y + Step) */}
                    <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-700">Geser Posisi</span>
                        <div className="flex items-center gap-1">
                          {STEP_OPTIONS.map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setStepSize(st)}
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                stepSize === st
                                  ? "bg-blue-600 text-white"
                                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                              }`}
                            >
                              {st}%
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="grid grid-cols-3 gap-1">
                          <div />
                          <button
                            type="button"
                            onClick={() => nudgeSelected(0, -stepSize)}
                            className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-slate-50 hover:bg-blue-50"
                            title="Geser ke atas"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <div />
                          <button
                            type="button"
                            onClick={() => nudgeSelected(-stepSize, 0)}
                            className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-slate-50 hover:bg-blue-50"
                            title="Geser ke kiri"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => updateSelectedField({ x: 50 })}
                            className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-white text-[9px] font-bold text-blue-700 hover:bg-blue-50"
                            title="Posisikan X ke tengah (50%)"
                          >
                            50%
                          </button>
                          <button
                            type="button"
                            onClick={() => nudgeSelected(stepSize, 0)}
                            className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-slate-50 hover:bg-blue-50"
                            title="Geser ke kanan"
                          >
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                          <div />
                          <button
                            type="button"
                            onClick={() => nudgeSelected(0, stepSize)}
                            className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-slate-50 hover:bg-blue-50"
                            title="Geser ke bawah"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <div />
                        </div>

                        <div className="flex-1 space-y-1.5">
                          <label className="flex items-center justify-between gap-1 text-[11px]">
                            <span className="font-semibold text-slate-600">X (%)</span>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step={0.5}
                              value={selectedCfg.x}
                              onChange={(e) =>
                                updateSelectedField({
                                  x: round2(clamp(Number(e.target.value) || 0, 0, 100)),
                                })
                              }
                              className="w-16 rounded border border-slate-300 px-1.5 py-0.5 text-right text-xs font-mono"
                            />
                          </label>
                          <label className="flex items-center justify-between gap-1 text-[11px]">
                            <span className="font-semibold text-slate-600">Y (%)</span>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step={0.5}
                              value={selectedCfg.y}
                              onChange={(e) =>
                                updateSelectedField({
                                  y: round2(clamp(Number(e.target.value) || 0, 0, 100)),
                                })
                              }
                              className="w-16 rounded border border-slate-300 px-1.5 py-0.5 text-right text-xs font-mono"
                            />
                          </label>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                    />
                    Tampilkan di aplikasi mobile
                  </label>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsModalOpen(false)}
                      className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                    >
                      {saving ? "Menyimpan..." : "Simpan Desain"}
                    </button>
                  </div>
                </div>
              </div>

              {/* Kolom Kanan: Kanvas Preview Interaktif WYSIWYG 9:16 */}
              <div className="flex flex-col items-center justify-start rounded-xl bg-slate-100 p-4 lg:col-span-5">
                <div className="mb-2.5 flex w-full items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-700">Preview Interaktif (9:16)</p>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setSampleMode("pendek")}
                      className={`rounded-md px-2 py-0.5 font-semibold ${
                        sampleMode === "pendek"
                          ? "bg-slate-800 text-white"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Ayat Pendek
                    </button>
                    <button
                      type="button"
                      onClick={() => setSampleMode("panjang")}
                      className={`rounded-md px-2 py-0.5 font-semibold ${
                        sampleMode === "panjang"
                          ? "bg-slate-800 text-white"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Ayat Panjang
                    </button>
                  </div>
                </div>

                <div
                  ref={stageRef}
                  onPointerMove={onStagePointerMove}
                  onPointerUp={onStagePointerUp}
                  onPointerCancel={onStagePointerUp}
                  className="relative aspect-[9/16] w-full max-w-[290px] select-none touch-none overflow-hidden rounded-xl bg-slate-900 shadow-xl ring-1 ring-black/15"
                >
                  {previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={previewUrl}
                      alt="Preview"
                      draggable={false}
                      className="pointer-events-none h-full w-full object-cover"
                    />
                  ) : (
                    <div className="pointer-events-none flex h-full w-full items-center justify-center bg-gradient-to-b from-emerald-950 to-slate-900 text-xs text-slate-400">
                      Belum ada background
                    </div>
                  )}

                  {/* Overlay gelap */}
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{ backgroundColor: `rgba(0,0,0,${overlayGelap})` }}
                  />

                  {/* Garis bantu tengah (Crosshair ala Layout Syahadah) */}
                  <div
                    className="pointer-events-none absolute bottom-0 top-0 left-1/2 border-l border-dashed border-sky-400/50"
                    style={{ zIndex: 2 }}
                  />
                  <div
                    className="pointer-events-none absolute left-0 right-0 top-1/2 border-t border-dashed border-sky-400/50"
                    style={{ zIndex: 2 }}
                  />

                  {/* 3 Elemen Teks Draggable */}
                  {SHARE_AYAT_FIELD_META.map((meta) => {
                    const cfg = layoutConfig[meta.key];
                    const isSelected = selectedField === meta.key;
                    const isArab = meta.key === "arab";
                    const isRef = meta.key === "referensi";
                    const text = sample[meta.key];
                    const scaledPx = Math.max(7, cfg.fontSize * stageScale);

                    return (
                      <div
                        key={meta.key}
                        onPointerDown={(e) => onFieldPointerDown(e, meta.key)}
                        className={`absolute cursor-move rounded transition-[outline] ${
                          isSelected
                            ? "z-20 outline outline-2 outline-offset-2 outline-blue-500"
                            : "z-10 hover:outline hover:outline-1 hover:outline-dashed hover:outline-sky-300/80"
                        }`}
                        style={{
                          left: `${cfg.x}%`,
                          top: `${cfg.y}%`,
                          width: `${cfg.maxWidth}%`,
                          transform: "translate(-50%, -50%)",
                          textAlign: cfg.align,
                        }}
                      >
                        {isSelected && (
                          <span className="pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-blue-600 px-1.5 py-0.5 text-[9px] font-bold text-white shadow">
                            {meta.label} · {cfg.x}%, {cfg.y}%
                          </span>
                        )}
                        <p
                          dir={isArab ? "rtl" : "ltr"}
                          style={{
                            color: isArab ? warnaTeks : warnaTerjemah,
                            fontFamily: isArab
                              ? `"${resolvedArabFont}", "Amiri", serif`
                              : `"${resolvedLatinFont}", sans-serif`,
                            fontSize: `${scaledPx}px`,
                            lineHeight: isArab ? 1.75 : isRef ? 1.3 : 1.45,
                            fontWeight: isArab ? 700 : isRef ? 600 : 400,
                            opacity: isRef ? 0.92 : 1,
                          }}
                        >
                          {text}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <p className="mt-2.5 text-center text-[11px] text-slate-500">
                  Tip: Seret langsung teks di atas gambar, atau klik elemen lalu tekan tombol panah keyboard (<code>Shift+Panah</code> untuk langkah cepat 5%).
                </p>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
