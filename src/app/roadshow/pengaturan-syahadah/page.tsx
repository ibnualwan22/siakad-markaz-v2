"use client";

import React, { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Save, Copy, Settings, FileText, RotateCcw } from "lucide-react";
import { useRoadshow } from "@/components/roadshow/roadshow-context";
import { DEFAULT_ROADSHOW_SYAHADAH_WORDING } from "@/lib/roadshow-constants";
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
  paragrafPembukaArab: string | null;
  teksPengantarKegiatanArab: string | null;
  teksPeriodeArab: string | null;
  doaPenutupArab: string | null;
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
  const [paragrafPembukaArab, setParagrafPembukaArab] = useState<string>(
    DEFAULT_ROADSHOW_SYAHADAH_WORDING.paragrafPembukaArab
  );
  const [teksPengantarKegiatanArab, setTeksPengantarKegiatanArab] = useState<string>(
    DEFAULT_ROADSHOW_SYAHADAH_WORDING.teksPengantarKegiatanArab
  );
  const [teksPeriodeArab, setTeksPeriodeArab] = useState<string>(
    DEFAULT_ROADSHOW_SYAHADAH_WORDING.teksPeriodeArab
  );
  const [doaPenutupArab, setDoaPenutupArab] = useState<string>(
    DEFAULT_ROADSHOW_SYAHADAH_WORDING.doaPenutupArab
  );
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
    setParagrafPembukaArab(
      cfg.paragrafPembukaArab || DEFAULT_ROADSHOW_SYAHADAH_WORDING.paragrafPembukaArab
    );
    setTeksPengantarKegiatanArab(
      cfg.teksPengantarKegiatanArab ||
        DEFAULT_ROADSHOW_SYAHADAH_WORDING.teksPengantarKegiatanArab
    );
    setTeksPeriodeArab(
      cfg.teksPeriodeArab || DEFAULT_ROADSHOW_SYAHADAH_WORDING.teksPeriodeArab
    );
    setDoaPenutupArab(
      cfg.doaPenutupArab || DEFAULT_ROADSHOW_SYAHADAH_WORDING.doaPenutupArab
    );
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

  function resetRoadshowWording() {
    setParagrafPembukaArab(DEFAULT_ROADSHOW_SYAHADAH_WORDING.paragrafPembukaArab);
    setTeksPengantarKegiatanArab(
      DEFAULT_ROADSHOW_SYAHADAH_WORDING.teksPengantarKegiatanArab
    );
    setTeksKegiatanArab(activeEvent?.lembagaMitra || "");
    setTeksPeriodeArab(DEFAULT_ROADSHOW_SYAHADAH_WORDING.teksPeriodeArab);
    setDoaPenutupArab(DEFAULT_ROADSHOW_SYAHADAH_WORDING.doaPenutupArab);
    toast.success("Redaksi dikembalikan ke default Roadshow (klik Simpan untuk menerapkan)");
  }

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
          paragrafPembukaArab,
          teksPengantarKegiatanArab,
          teksPeriodeArab,
          doaPenutupArab,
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
            Atur tanggal pelaksanaan, redaksi kata-kata Syahadah khusus Roadshow,
            dan pejabat penandatangan untuk <strong>{activeEvent.nama}</strong>.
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
            {copying ? "Menyalin..." : "Salin Mudir & Layout dari Reguler"}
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
          {/* Section 1: Tanggal */}
          <div className="space-y-4">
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
          </div>

          {/* Section 2: Redaksi Kata-kata Syahadah Roadshow */}
          <div className="space-y-4 border-t border-slate-100 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <FileText className="h-4 w-4 text-emerald-600" />
                Redaksi Kata-kata Syahadah Roadshow (Arab)
              </div>
              {canSyahadah && (
                <button
                  type="button"
                  onClick={resetRoadshowWording}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset ke Default Roadshow
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                1. Paragraf Pembuka (gunakan Enter untuk pindah baris)
              </label>
              <textarea
                value={paragrafPembukaArab}
                disabled={!canSyahadah}
                onChange={(e) => setParagrafPembukaArab(e.target.value)}
                dir="rtl"
                rows={2}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base text-right font-arabic leading-relaxed"
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  2. Kalimat Pengantar Kegiatan (sebelum nama lembaga/kegiatan)
                </label>
                <input
                  value={teksPengantarKegiatanArab}
                  disabled={!canSyahadah}
                  onChange={(e) => setTeksPengantarKegiatanArab(e.target.value)}
                  dir="rtl"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base text-right font-arabic"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  3. Nama Lembaga Mitra / Kegiatan (warna merah marun)
                </label>
                <input
                  value={teksKegiatanArab}
                  disabled={!canSyahadah}
                  onChange={(e) => setTeksKegiatanArab(e.target.value)}
                  dir="rtl"
                  placeholder="مثال: معهد دار السلام كديري"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base text-right font-arabic"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  4. Kalimat Periode (sebelum tanggal mulai – selesai)
                </label>
                <input
                  value={teksPeriodeArab}
                  disabled={!canSyahadah}
                  onChange={(e) => setTeksPeriodeArab(e.target.value)}
                  dir="rtl"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base text-right font-arabic"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  5. Doa Penutup
                </label>
                <input
                  value={doaPenutupArab}
                  disabled={!canSyahadah}
                  onChange={(e) => setDoaPenutupArab(e.target.value)}
                  dir="rtl"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base text-right font-arabic"
                />
              </div>
            </div>

            {/* Ringkasan Pratinjau Redaksi */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 text-center space-y-1.5" dir="rtl">
              <div className="text-[11px] font-sans font-bold uppercase tracking-wider text-emerald-700" dir="ltr">
                Pratinjau Susunan Teks Arab di Syahadah
              </div>
              <p className="font-arabic text-base text-slate-900 whitespace-pre-line">
                {paragrafPembukaArab}
              </p>
              <p className="font-serif text-lg font-extrabold text-emerald-800" dir="ltr">
                [Nama Santri]
              </p>
              <p className="font-arabic text-base text-slate-900">
                {teksPengantarKegiatanArab}{" "}
                <strong className="text-rose-800">
                  {teksKegiatanArab || activeEvent.lembagaMitra}
                </strong>
              </p>
              <p className="font-arabic text-base text-slate-900">
                {teksPeriodeArab}{" "}
                <strong className="text-rose-800">
                  {tanggalMulai ? translateDateToArabic(tanggalMulai) : "........"}
                </strong>{" "}
                إلى{" "}
                <strong className="text-rose-800">
                  {tanggalSelesai ? translateDateToArabic(tanggalSelesai) : "........"}
                </strong>
              </p>
              <p className="font-arabic text-base text-slate-900">{doaPenutupArab}</p>
            </div>
          </div>

          {/* Section 3: Pejabat Penandatangan */}
          <div className="space-y-4 border-t border-slate-100 pt-5">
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
          </div>

          {/* Section 4: Aset Gambar */}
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
