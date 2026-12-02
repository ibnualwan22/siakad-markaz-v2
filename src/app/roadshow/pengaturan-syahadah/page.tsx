"use client";

import React, { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Save, Copy, Settings } from "lucide-react";
import { useRoadshow } from "@/components/roadshow/roadshow-context";
import {
  formatDateIndo,
  toDateInputValue,
  translateDateToArabic,
} from "@/lib/formatters";

type ConfigData = {
  tglCetakIndo: string;
  tglCetakArab: string;
  tglMulaiIndo: string | null;
  tglMulaiArab: string | null;
  tglSelesaiIndo: string | null;
  tglSelesaiArab: string | null;
  namaMudirIndo: string;
  namaMudirArab: string;
  jabatanMudirIndo: string;
  jabatanMudirArab: string;
  teksKegiatanArab: string | null;
  ttdUrl: string | null;
  bgUrl: string | null;
};

export default function RoadshowPengaturanSyahadahPage() {
  const { activeEventId, activeEvent, canSyahadah } = useRoadshow();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copying, setCopying] = useState(false);

  const [tanggalCetak, setTanggalCetak] = useState("");
  const [tanggalMulai, setTanggalMulai] = useState("");
  const [tanggalSelesai, setTanggalSelesai] = useState("");
  const [namaMudirIndo, setNamaMudirIndo] = useState("");
  const [namaMudirArab, setNamaMudirArab] = useState("");
  const [jabatanMudirIndo, setJabatanMudirIndo] = useState("Direktur Markaz Arabiyah");
  const [jabatanMudirArab, setJabatanMudirArab] = useState("مدير مركز العربية");
  const [teksKegiatanArab, setTeksKegiatanArab] = useState("");
  const [ttdUrl, setTtdUrl] = useState("");
  const [bgUrl, setBgUrl] = useState("");

  const applyConfig = useCallback((cfg: ConfigData) => {
    setTanggalCetak(toDateInputValue(cfg.tglCetakIndo) || new Date().toISOString().slice(0, 10));
    setTanggalMulai(cfg.tglMulaiIndo ? toDateInputValue(cfg.tglMulaiIndo) : "");
    setTanggalSelesai(cfg.tglSelesaiIndo ? toDateInputValue(cfg.tglSelesaiIndo) : "");
    setNamaMudirIndo(cfg.namaMudirIndo ?? "");
    setNamaMudirArab(cfg.namaMudirArab ?? "");
    setJabatanMudirIndo(cfg.jabatanMudirIndo ?? "Direktur Markaz Arabiyah");
    setJabatanMudirArab(cfg.jabatanMudirArab ?? "مدير مركز العربية");
    setTeksKegiatanArab(cfg.teksKegiatanArab ?? "");
    setTtdUrl(cfg.ttdUrl ?? "");
    setBgUrl(cfg.bgUrl ?? "");
  }, []);

  const loadData = useCallback(async () => {
    if (!activeEventId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/roadshow/syahadah?eventId=${activeEventId}`);
      if (!res.ok) return;
      const data = await res.json();
      if (data.config) applyConfig(data.config);
    } finally {
      setLoading(false);
    }
  }, [activeEventId, applyConfig]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!activeEventId) return;
    setSaving(true);
    try {
      const res = await fetch("/api/roadshow/syahadah", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: activeEventId,
          tanggalCetak,
          tanggalMulai,
          tanggalSelesai,
          namaMudirIndo,
          namaMudirArab,
          jabatanMudirIndo,
          jabatanMudirArab,
          teksKegiatanArab,
          ttdUrl,
          bgUrl,
        }),
      });
      if (!res.ok) {
        toast.error("Gagal menyimpan pengaturan syahadah");
        return;
      }
      toast.success("Pengaturan syahadah Roadshow disimpan");
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyFromReguler() {
    if (!activeEventId) return;
    setCopying(true);
    try {
      const res = await fetch("/api/roadshow/syahadah", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: activeEventId,
          action: "copy_from_reguler",
        }),
      });
      if (!res.ok) {
        toast.error("Gagal menyalin dari pengaturan reguler");
        return;
      }
      toast.success("Data Mudir, TTD & Layout disalin dari Syahadah Reguler");
      await loadData();
    } finally {
      setCopying(false);
    }
  }

  if (!activeEvent) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Pilih kegiatan Roadshow terlebih dahulu.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            Pengaturan Syahadah Roadshow
          </h1>
          <p className="text-sm text-slate-500">
            Atur tanggal pelaksanaan, tanggal cetak, teks kegiatan (Arab), dan
            pejabat penandatangan untuk <strong>{activeEvent.nama}</strong>.
          </p>
        </div>
        {canSyahadah && (
          <button
            type="button"
            disabled={copying}
            onClick={() => void handleCopyFromReguler()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Copy className="h-4 w-4" />
            {copying ? "Menyalin..." : "Salin dari Template Reguler"}
          </button>
        )}
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs text-slate-400">
          Memuat pengaturan syahadah...
        </div>
      ) : (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-6"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 text-sm font-extrabold text-slate-900">
            <Settings className="h-4 w-4 text-emerald-600" />
            Tanggal &amp; Periode Syahadah
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tanggal Mulai Roadshow
              </label>
              <input
                type="date"
                value={tanggalMulai}
                disabled={!canSyahadah}
                onChange={(e) => setTanggalMulai(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              {tanggalMulai && (
                <p className="mt-1 text-[11px] text-slate-500">
                  {formatDateIndo(tanggalMulai)} •{" "}
                  <span dir="rtl" className="font-arabic text-sm text-emerald-800">
                    {translateDateToArabic(tanggalMulai)}
                  </span>
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tanggal Selesai Roadshow
              </label>
              <input
                type="date"
                value={tanggalSelesai}
                disabled={!canSyahadah}
                onChange={(e) => setTanggalSelesai(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              {tanggalSelesai && (
                <p className="mt-1 text-[11px] text-slate-500">
                  {formatDateIndo(tanggalSelesai)} •{" "}
                  <span dir="rtl" className="font-arabic text-sm text-emerald-800">
                    {translateDateToArabic(tanggalSelesai)}
                  </span>
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tanggal Cetak / Terbit Syahadah *
              </label>
              <input
                type="date"
                required
                value={tanggalCetak}
                disabled={!canSyahadah}
                onChange={(e) => setTanggalCetak(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              {tanggalCetak && (
                <p className="mt-1 text-[11px] text-slate-500">
                  {formatDateIndo(tanggalCetak)} •{" "}
                  <span dir="rtl" className="font-arabic text-sm text-emerald-800">
                    {translateDateToArabic(tanggalCetak)}
                  </span>
                </p>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Teks Kegiatan / Angkatan di Syahadah (Arab)
            </label>
            <input
              value={teksKegiatanArab}
              disabled={!canSyahadah}
              onChange={(e) => setTeksKegiatanArab(e.target.value)}
              dir="rtl"
              placeholder="مثال: برنامج رودشو مركز العربية..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base text-right font-arabic"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Menggantikan posisi teks Duf&apos;ah pada desain syahadah Markaz
              Arabiyah.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Nama Mudir / Penandatangan (Indonesia)
              </label>
              <input
                value={namaMudirIndo}
                disabled={!canSyahadah}
                onChange={(e) => setNamaMudirIndo(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Nama Mudir / Penandatangan (Arab)
              </label>
              <input
                value={namaMudirArab}
                disabled={!canSyahadah}
                onChange={(e) => setNamaMudirArab(e.target.value)}
                dir="rtl"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base text-right font-arabic"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Jabatan Penandatangan (Indonesia)
              </label>
              <input
                value={jabatanMudirIndo}
                disabled={!canSyahadah}
                onChange={(e) => setJabatanMudirIndo(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Jabatan Penandatangan (Arab)
              </label>
              <input
                value={jabatanMudirArab}
                disabled={!canSyahadah}
                onChange={(e) => setJabatanMudirArab(e.target.value)}
                dir="rtl"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base text-right font-arabic"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-100 pt-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                URL Gambar Tanda Tangan (opsional — kosongkan pakai default Markaz)
              </label>
              <input
                value={ttdUrl}
                disabled={!canSyahadah}
                onChange={(e) => setTtdUrl(e.target.value)}
                placeholder="/images/signature.png"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                URL Background Syahadah (opsional — kosongkan pakai default Markaz)
              </label>
              <input
                value={bgUrl}
                disabled={!canSyahadah}
                onChange={(e) => setBgUrl(e.target.value)}
                placeholder="/images/syahadah-bg.png"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>

          {canSyahadah && (
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                <Save className="h-4 w-4" />
                {saving ? "Menyimpan..." : "Simpan Pengaturan Syahadah"}
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
