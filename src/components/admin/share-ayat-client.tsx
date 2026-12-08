"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Edit2, Trash2, X, Upload, Eye, EyeOff } from "lucide-react";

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

const ARABIC_FONTS = [
  { value: "Amiri", label: "Amiri (Naskh Klasik)" },
  { value: "ScheherazadeNew", label: "Scheherazade New (Mushaf Jelas)" },
  { value: "NotoNaskhArabic", label: "Noto Naskh Arabic (Modern)" },
  { value: "Lateef", label: "Lateef (Kaligrafi Halus)" },
];

const LATIN_FONTS = [
  { value: "PlusJakartaSans", label: "Plus Jakarta Sans" },
  { value: "Merriweather", label: "Merriweather (Serif)" },
  { value: "Lora", label: "Lora (Editorial)" },
  { value: "Roboto", label: "Roboto (Clean Sans)" },
];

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
  const [fontTerjemah, setFontTerjemah] = useState("PlusJakartaSans");
  const [warnaTeks, setWarnaTeks] = useState("#FFFFFF");
  const [warnaTerjemah, setWarnaTerjemah] = useState("#E5E7EB");
  const [overlayGelap, setOverlayGelap] = useState(0.35);
  const [posisiDefault, setPosisiDefault] = useState("center");
  const [isActive, setIsActive] = useState(true);
  const [urutan, setUrutan] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const openModal = (item?: ShareAyatTemplateItem) => {
    setErrorMsg("");
    setFile(null);
    if (item) {
      setEditItem(item);
      setNama(item.nama);
      setFontArab(item.fontArab);
      setFontTerjemah(item.fontTerjemah);
      setWarnaTeks(item.warnaTeks);
      setWarnaTerjemah(item.warnaTerjemah);
      setOverlayGelap(item.overlayGelap);
      setPosisiDefault(item.posisiDefault);
      setIsActive(item.isActive);
      setUrutan(item.urutan);
      setPreviewUrl(item.backgroundUrl);
    } else {
      setEditItem(null);
      setNama("");
      setFontArab("Amiri");
      setFontTerjemah("PlusJakartaSans");
      setWarnaTeks("#FFFFFF");
      setWarnaTerjemah("#E5E7EB");
      setOverlayGelap(0.35);
      setPosisiDefault("center");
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
      formData.append("fontArab", fontArab);
      formData.append("fontTerjemah", fontTerjemah);
      formData.append("warnaTeks", warnaTeks);
      formData.append("warnaTerjemah", warnaTerjemah);
      formData.append("overlayGelap", String(overlayGelap));
      formData.append("posisiDefault", posisiDefault);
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

  const alignClass =
    posisiDefault === "top"
      ? "justify-start pt-8"
      : posisiDefault === "bottom"
        ? "justify-end pb-8"
        : "justify-center";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--color-text-muted)]">
          Disarankan menggunakan gambar potrait rasio <strong>9:16</strong> (misal 1080×1920 px).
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
              <div className="relative aspect-[9/16] w-full bg-slate-900">
                <img
                  src={item.backgroundUrl}
                  alt={item.nama}
                  className="h-full w-full object-cover"
                />
                <div
                  className="absolute inset-0 flex flex-col items-center px-4 text-center"
                  style={{
                    backgroundColor: `rgba(0,0,0,${item.overlayGelap})`,
                    justifyContent:
                      item.posisiDefault === "top"
                        ? "flex-start"
                        : item.posisiDefault === "bottom"
                          ? "flex-end"
                          : "center",
                    paddingTop: item.posisiDefault === "top" ? "2rem" : "1rem",
                    paddingBottom: item.posisiDefault === "bottom" ? "2rem" : "1rem",
                  }}
                >
                  <p
                    className="text-lg font-bold leading-relaxed"
                    style={{ color: item.warnaTeks }}
                    dir="rtl"
                  >
                    إِنَّ مَعَ الْعُسْرِ يُسْرًا
                  </p>
                  <p
                    className="mt-2 text-xs leading-snug"
                    style={{ color: item.warnaTerjemah }}
                  >
                    &ldquo;Sesungguhnya bersama kesulitan ada kemudahan.&rdquo;
                  </p>
                  <span
                    className="mt-2 text-[10px] font-semibold tracking-wide opacity-90"
                    style={{ color: item.warnaTerjemah }}
                  >
                    QS. Al-Insyirah:6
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

              <div className="space-y-2 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-[var(--color-text)]">{item.nama}</h3>
                    <p className="text-xs text-[var(--color-text-muted)]">
                      Arab: {item.fontArab} · Terjemah: {item.fontTerjemah}
                    </p>
                  </div>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-[var(--color-surface)] p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-[var(--color-text)]">
                {editItem ? "Edit Desain Share Ayat" : "Tambah Desain Share Ayat"}
              </h2>
              <button onClick={() => setIsModalOpen(false)} className="rounded-lg p-1 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errorMsg}</div>
            )}

            <form onSubmit={handleSave} className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="space-y-3.5">
                <div>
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
                  <label className="mb-1 block text-xs font-semibold">
                    Gambar Background Potrait (Cloudinary)
                  </label>
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--color-border)] px-3 py-2.5 text-sm hover:bg-slate-50">
                    <Upload className="h-4 w-4" />
                    <span>{file ? file.name : editItem ? "Ganti gambar (opsional)" : "Pilih gambar potrait (max 10MB)"}</span>
                    <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Font Ayat Arab</label>
                    <select
                      value={fontArab}
                      onChange={(e) => setFontArab(e.target.value)}
                      className="w-full rounded-lg border border-[var(--color-border)] px-2.5 py-2 text-sm"
                    >
                      {ARABIC_FONTS.map((f) => (
                        <option key={f.value} value={f.value}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Font Terjemahan</label>
                    <select
                      value={fontTerjemah}
                      onChange={(e) => setFontTerjemah(e.target.value)}
                      className="w-full rounded-lg border border-[var(--color-border)] px-2.5 py-2 text-sm"
                    >
                      {LATIN_FONTS.map((f) => (
                        <option key={f.value} value={f.value}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Warna Ayat Arab</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={warnaTeks}
                        onChange={(e) => setWarnaTeks(e.target.value)}
                        className="h-9 w-12 cursor-pointer rounded border border-[var(--color-border)]"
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
                        className="h-9 w-12 cursor-pointer rounded border border-[var(--color-border)]"
                      />
                      <input
                        value={warnaTerjemah}
                        onChange={(e) => setWarnaTerjemah(e.target.value)}
                        className="w-full rounded-lg border border-[var(--color-border)] px-2 py-1.5 text-xs"
                      />
                    </div>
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
                    className="w-full"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Posisi Default Teks</label>
                    <select
                      value={posisiDefault}
                      onChange={(e) => setPosisiDefault(e.target.value)}
                      className="w-full rounded-lg border border-[var(--color-border)] px-2.5 py-2 text-sm"
                    >
                      <option value="top">Atas</option>
                      <option value="center">Tengah</option>
                      <option value="bottom">Bawah</option>
                    </select>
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

                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                  />
                  Tampilkan di aplikasi mobile
                </label>

                <div className="flex justify-end gap-2 pt-2">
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

              <div className="flex flex-col items-center justify-center rounded-xl bg-slate-100 p-4">
                <p className="mb-2 text-xs font-semibold text-slate-600">Preview Potrait (9:16)</p>
                <div className="relative aspect-[9/16] w-56 overflow-hidden rounded-xl bg-slate-900 shadow-lg">
                  {previewUrl ? (
                    <img src={previewUrl} alt="Preview" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-b from-emerald-950 to-slate-900 text-xs text-slate-400">
                      Belum ada background
                    </div>
                  )}
                  <div
                    className={`absolute inset-0 flex flex-col items-center px-4 text-center ${alignClass}`}
                    style={{ backgroundColor: `rgba(0,0,0,${overlayGelap})` }}
                  >
                    <p
                      className="text-lg font-bold leading-relaxed"
                      style={{ color: warnaTeks }}
                      dir="rtl"
                    >
                      فَإِنَّ مَعَ الْعُسْرِ يُسْرًا
                    </p>
                    <p className="mt-2 text-xs leading-snug" style={{ color: warnaTerjemah }}>
                      &ldquo;Maka sesungguhnya bersama kesulitan ada kemudahan.&rdquo;
                    </p>
                    <span className="mt-2 text-[10px] font-semibold" style={{ color: warnaTerjemah }}>
                      QS. Al-Insyirah:5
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
