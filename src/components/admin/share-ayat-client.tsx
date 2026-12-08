"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Edit2, Trash2, X, Upload, Eye, EyeOff, Type } from "lucide-react";
import {
  ARABIC_FONT_OPTIONS,
  LATIN_FONT_OPTIONS,
  SHARE_AYAT_REF_WIDTH_PX,
  buildGoogleFontsUrl,
  defaultShareAyatLayout,
  resolveGoogleFontFamily,
} from "@/lib/share-ayat";

export type ShareAyatTemplateItem = {
  id: string;
  nama: string;
  backgroundUrl: string;
  backgroundPublicId: string | null;
  fontArab: string;
  fontTerjemah: string;
  warnaTeks: string;
  warnaTerjemah: string;
  overlayGelap: number;
  posisiDefault: string;
  isActive: boolean;
  urutan: number;
  createdAt: Date | string;
};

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

function ShareAyatCardPreview({ item }: { item: ShareAyatTemplateItem }) {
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
        className="absolute inset-0 flex flex-col items-center justify-center px-4 text-center"
        style={{ backgroundColor: `rgba(0,0,0,${item.overlayGelap})` }}
      >
        <p
          dir="rtl"
          className="font-bold leading-relaxed"
          style={{
            color: item.warnaTeks,
            fontFamily: `"${arabFont}", "Amiri", serif`,
            fontSize: `${Math.max(11, 24 * scale)}px`,
            lineHeight: 1.75,
          }}
        >
          {SAMPLE_VERSES.pendek.arab}
        </p>
        <p
          className="mt-2 leading-snug"
          style={{
            color: item.warnaTerjemah,
            fontFamily: `"${latinFont}", sans-serif`,
            fontSize: `${Math.max(8, 12.5 * scale)}px`,
            lineHeight: 1.45,
          }}
        >
          {SAMPLE_VERSES.pendek.terjemah}
        </p>
        <span
          className="mt-2 font-semibold opacity-90"
          style={{
            color: item.warnaTerjemah,
            fontFamily: `"${latinFont}", sans-serif`,
            fontSize: `${Math.max(7, 10.5 * scale)}px`,
          }}
        >
          {SAMPLE_VERSES.pendek.referensi}
        </span>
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
  const [sampleMode, setSampleMode] = useState<"pendek" | "panjang">("pendek");
  const [isActive, setIsActive] = useState(true);
  const [urutan, setUrutan] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const stageRef = useRef<HTMLDivElement>(null);
  const [stageWidth, setStageWidth] = useState(280);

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

  const openModal = (item?: ShareAyatTemplateItem) => {
    setErrorMsg("");
    setFile(null);
    if (item) {
      setEditItem(item);
      setNama(item.nama);
      setFontArab(resolveGoogleFontFamily(item.fontArab, "Amiri"));
      setFontTerjemah(resolveGoogleFontFamily(item.fontTerjemah, "Plus Jakarta Sans"));
      setWarnaTeks(item.warnaTeks);
      setWarnaTerjemah(item.warnaTerjemah);
      setOverlayGelap(item.overlayGelap);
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
      formData.append("warnaTeks", warnaTeks);
      formData.append("warnaTerjemah", warnaTerjemah);
      formData.append("overlayGelap", String(overlayGelap));
      formData.append("posisiDefault", editItem?.posisiDefault || "center");
      formData.append("layoutConfig", JSON.stringify(defaultShareAyatLayout("center")));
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
          Disarankan gambar potrait rasio <strong>9:16</strong> (misal 1080×1920 px). Dari SIAKAD cukup atur <strong>background</strong>, <strong>jenis font</strong>, dan <strong>warna</strong>; ukuran font, lebar maksimal, dan geser posisi diatur langsung oleh santri di aplikasi.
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
          {items.map((item) => (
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
                      Arab: {resolveGoogleFontFamily(item.fontArab, "Amiri")}
                    </p>
                    <p className="truncate text-[11px] text-[var(--color-text-muted)]">
                      Terjemah: {resolveGoogleFontFamily(item.fontTerjemah, "Plus Jakarta Sans")}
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
                      title="Edit desain"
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
          ))}
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4">
          <div className="max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-[var(--color-surface)] p-5 sm:p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between gap-3 border-b border-[var(--color-border)] pb-3">
              <div>
                <h2 className="text-lg font-bold text-[var(--color-text)]">
                  {editItem ? "Edit Desain Share Ayat" : "Tambah Desain Share Ayat"}
                </h2>
                <p className="text-xs text-[var(--color-text-muted)]">
                  Atur gambar background, jenis font, dan warna untuk aplikasi mobile.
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

                <div className="rounded-xl border border-[var(--color-border)] bg-slate-50/70 p-3.5 space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <Type className="h-3.5 w-3.5" />
                    <span>Pengaturan Jenis Font (Google Fonts — Live Preview)</span>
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
                    </div>
                  </div>
                </div>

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

              <div className="flex flex-col items-center justify-start rounded-xl bg-slate-100 p-4 lg:col-span-5">
                <div className="mb-2.5 flex w-full items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-700">Preview Font &amp; Warna (9:16)</p>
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
                  className="relative aspect-[9/16] w-full max-w-[270px] overflow-hidden rounded-xl bg-slate-900 shadow-xl ring-1 ring-black/15"
                >
                  {previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={previewUrl}
                      alt="Preview"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-b from-emerald-950 to-slate-900 text-xs text-slate-400">
                      Belum ada background
                    </div>
                  )}

                  <div
                    className="absolute inset-0 flex flex-col items-center justify-center px-5 text-center"
                    style={{ backgroundColor: `rgba(0,0,0,${overlayGelap})` }}
                  >
                    <p
                      dir="rtl"
                      style={{
                        color: warnaTeks,
                        fontFamily: `"${resolvedArabFont}", "Amiri", serif`,
                        fontSize: `${Math.max(12, 24 * stageScale)}px`,
                        lineHeight: 1.75,
                        fontWeight: 700,
                      }}
                    >
                      {sample.arab}
                    </p>
                    <p
                      className="mt-3"
                      style={{
                        color: warnaTerjemah,
                        fontFamily: `"${resolvedLatinFont}", sans-serif`,
                        fontSize: `${Math.max(9, 13 * stageScale)}px`,
                        lineHeight: 1.45,
                      }}
                    >
                      {sample.terjemah}
                    </p>
                    <span
                      className="mt-2.5 font-semibold opacity-90"
                      style={{
                        color: warnaTerjemah,
                        fontFamily: `"${resolvedLatinFont}", sans-serif`,
                        fontSize: `${Math.max(8, 11 * stageScale)}px`,
                      }}
                    >
                      {sample.referensi}
                    </span>
                  </div>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
