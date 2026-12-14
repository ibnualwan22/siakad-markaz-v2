"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import * as XLSX from "xlsx";
import toast from "react-hot-toast";
import { Download, Users, History, CalendarRange, RotateCcw, Trash2 } from "lucide-react";
import { useRoadshow } from "@/components/roadshow/roadshow-context";

type KelasOpt = { id: string; nama: string; program: { namaIndo: string } };
type RekapSantriRow = {
  id: string;
  nama: string;
  gender: string;
  kelasNama: string;
  programNama: string;
  hadir: number;
  sakit: number;
  izin: number;
  alpha: number;
  total: number;
  persentase: number;
};
type RiwayatSesiRow = {
  id: string;
  tanggal: string;
  kelasNama: string;
  sesiLabel: string;
  catatan: string | null;
  hadirSantri: number;
  izinSantri: number;
  sakitSantri: number;
  alphaSantri: number;
  totalSantri: number;
};

export default function RoadshowRekapPage() {
  const { activeEventId, activeEvent, canEdit, canAbsensi } = useRoadshow();
  const canDeleteRiwayat = canEdit || canAbsensi;
  const [tab, setTab] = useState<"santri" | "riwayat">("santri");
  const [kelasList, setKelasList] = useState<KelasOpt[]>([]);
  const [kelasId, setKelasId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [defaultStart, setDefaultStart] = useState("");
  const [defaultEnd, setDefaultEnd] = useState("");
  const [rekapSantri, setRekapSantri] = useState<RekapSantriRow[]>([]);
  const [riwayatSesi, setRiwayatSesi] = useState<RiwayatSesiRow[]>([]);
  const [loading, setLoading] = useState(false);

  const initializedEventRef = useRef<string>("");

  // Set default durasi sesuai durasi kegiatan Roadshow saat event aktif berubah
  useEffect(() => {
    if (!activeEventId || !activeEvent) return;
    if (initializedEventRef.current === activeEventId) return;
    initializedEventRef.current = activeEventId;
    const s = activeEvent.tanggalMulai ? activeEvent.tanggalMulai.slice(0, 10) : "";
    const e = activeEvent.tanggalSelesai ? activeEvent.tanggalSelesai.slice(0, 10) : "";
    setDefaultStart(s);
    setDefaultEnd(e);
    setStartDate(s);
    setEndDate(e);
    setKelasId("");
  }, [activeEventId, activeEvent]);

  const loadData = useCallback(async () => {
    if (!activeEventId) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ eventId: activeEventId });
      if (kelasId) qs.set("kelasId", kelasId);
      if (startDate) qs.set("startDate", startDate);
      if (endDate) qs.set("endDate", endDate);
      const res = await fetch(`/api/roadshow/rekap?${qs.toString()}`);
      if (!res.ok) return;
      const data = await res.json();
      setKelasList(data.kelasList ?? []);
      setRekapSantri(data.rekapSantri ?? []);
      setRiwayatSesi(data.riwayatSesi ?? []);
      if (data.eventRange) {
        setDefaultStart(data.eventRange.tanggalMulai ?? "");
        setDefaultEnd(data.eventRange.tanggalSelesai ?? "");
      }
    } finally {
      setLoading(false);
    }
  }, [activeEventId, kelasId, startDate, endDate]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function resetToRoadshowDuration() {
    setStartDate(defaultStart);
    setEndDate(defaultEnd);
  }

  function clearDateFilter() {
    setStartDate("");
    setEndDate("");
  }

  async function handleDeleteSesiAbsen(row: RiwayatSesiRow) {
    if (
      !confirm(
        `Hapus riwayat absensi ${row.kelasNama} • ${row.sesiLabel} tanggal ${row.tanggal}?`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/roadshow/rekap?absenSesiId=${row.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Gagal menghapus riwayat absensi");
      return;
    }
    toast.success("Riwayat absensi dihapus");
    await loadData();
  }

  function exportExcel() {
    const safeName = (activeEvent?.nama || "roadshow").replace(/[^a-zA-Z0-9-_ ]/g, "").trim();
    if (tab === "santri") {
      const header = [
        "No",
        "Nama Santri",
        "Kelas",
        "Program",
        "Hadir",
        "Izin",
        "Sakit",
        "Alpha",
        "Total Sesi",
        "Persentase (%)",
      ];
      const rows = rekapSantri.map((r, i) => [
        i + 1,
        r.nama,
        r.kelasNama,
        r.programNama,
        r.hadir,
        r.izin,
        r.sakit,
        r.alpha,
        r.total,
        r.persentase,
      ]);
      const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Rekap Santri");
      XLSX.writeFile(wb, `rekap-absen-santri-${safeName || "roadshow"}.xlsx`);
    } else {
      const header = [
        "Tanggal",
        "Kelas",
        "Sesi",
        "Hadir",
        "Izin",
        "Sakit",
        "Alpha",
        "Total Tercatat",
        "Catatan",
      ];
      const rows = riwayatSesi.map((r) => [
        r.tanggal,
        r.kelasNama,
        r.sesiLabel,
        r.hadirSantri,
        r.izinSantri,
        r.sakitSantri,
        r.alphaSantri,
        r.totalSantri,
        r.catatan ?? "",
      ]);
      const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Riwayat Sesi");
      XLSX.writeFile(wb, `riwayat-sesi-${safeName || "roadshow"}.xlsx`);
    }
  }

  if (!activeEvent) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Pilih kegiatan Roadshow terlebih dahulu.
      </div>
    );
  }

  const isDefaultRange = startDate === defaultStart && endDate === defaultEnd;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            Rekap Absen Santri
          </h1>
          <p className="text-sm text-slate-500">
            Laporan kehadiran santri dan riwayat sesi untuk{" "}
            <strong>{activeEvent.nama}</strong>. Default mengikuti durasi
            kegiatan Roadshow dan dapat disesuaikan kapan saja.
          </p>
        </div>
        <button
          type="button"
          onClick={exportExcel}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
        >
          <Download className="h-4 w-4" />
          Export Excel
        </button>
      </div>

      {/* Tabs + Filters */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: "santri" as const, label: "Rekap Absen Santri", icon: Users },
              { id: "riwayat" as const, label: "Riwayat Sesi", icon: History },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                    tab === t.id
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={kelasId}
              onChange={(e) => setKelasId(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
            >
              <option value="">Semua Kelas</option>
              {kelasList.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nama} ({k.program.namaIndo})
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-medium"
                title="Dari tanggal"
              />
              <span className="text-xs text-slate-400">s/d</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-medium"
                title="Sampai tanggal"
              />
            </div>
          </div>
        </div>

        {/* Info Durasi & Reset */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
          <div className="flex items-center gap-1.5">
            <CalendarRange className="h-3.5 w-3.5 text-emerald-600" />
            <span>
              Rentang aktif:{" "}
              <strong className="text-slate-700">
                {startDate || endDate
                  ? `${startDate || "Awal"} s/d ${endDate || "Sekarang"}`
                  : "Semua Tanggal"}
              </strong>
              {isDefaultRange && (defaultStart || defaultEnd)
                ? " (Sesuai Durasi Roadshow)"
                : ""}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {(defaultStart || defaultEnd) && !isDefaultRange && (
              <button
                type="button"
                onClick={resetToRoadshowDuration}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                Reset ke Durasi Roadshow
              </button>
            )}
            {(startDate || endDate) && (
              <button
                type="button"
                onClick={clearDateFilter}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Tampilkan Semua Tanggal
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tables */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
        {loading ? (
          <div className="py-12 text-center text-xs text-slate-400">
            Memuat rekap...
          </div>
        ) : tab === "santri" ? (
          <table className="w-full text-left text-xs min-w-[740px]">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-bold">No</th>
                <th className="px-4 py-3 font-bold">Nama Santri</th>
                <th className="px-4 py-3 font-bold">Kelas / Program</th>
                <th className="px-3 py-3 font-bold text-center text-emerald-700">Hadir</th>
                <th className="px-3 py-3 font-bold text-center text-indigo-700">Izin</th>
                <th className="px-3 py-3 font-bold text-center text-amber-700">Sakit</th>
                <th className="px-3 py-3 font-bold text-center text-rose-700">Alpha</th>
                <th className="px-3 py-3 font-bold text-center">Total</th>
                <th className="px-4 py-3 font-bold text-right">Kehadiran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rekapSantri.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    Belum ada data santri.
                  </td>
                </tr>
              ) : (
                rekapSantri.map((r, i) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 text-slate-500">{i + 1}</td>
                    <td className="px-4 py-2.5 font-bold text-slate-900">{r.nama}</td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {r.kelasNama} • {r.programNama}
                    </td>
                    <td className="px-3 py-2.5 text-center font-bold text-emerald-700">{r.hadir}</td>
                    <td className="px-3 py-2.5 text-center font-bold text-indigo-700">{r.izin}</td>
                    <td className="px-3 py-2.5 text-center font-bold text-amber-700">{r.sakit}</td>
                    <td className="px-3 py-2.5 text-center font-bold text-rose-700">{r.alpha}</td>
                    <td className="px-3 py-2.5 text-center text-slate-600">{r.total}</td>
                    <td className="px-4 py-2.5 text-right font-extrabold text-slate-900">
                      {r.persentase}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-left text-xs min-w-[680px]">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-bold">Tanggal</th>
                <th className="px-4 py-3 font-bold">Kelas</th>
                <th className="px-4 py-3 font-bold">Sesi</th>
                <th className="px-3 py-3 font-bold text-center text-emerald-700">Hadir</th>
                <th className="px-3 py-3 font-bold text-center text-indigo-700">Izin</th>
                <th className="px-3 py-3 font-bold text-center text-amber-700">Sakit</th>
                <th className="px-3 py-3 font-bold text-center text-rose-700">Alpha</th>
                <th className="px-4 py-3 font-bold">Catatan</th>
                {canDeleteRiwayat && (
                  <th className="px-4 py-3 font-bold text-right">Aksi</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {riwayatSesi.length === 0 ? (
                <tr>
                  <td colSpan={canDeleteRiwayat ? 9 : 8} className="px-4 py-8 text-center text-slate-400">
                    Belum ada absensi sesi tercatat pada rentang tanggal ini.
                  </td>
                </tr>
              ) : (
                riwayatSesi.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono font-bold text-slate-900">{r.tanggal}</td>
                    <td className="px-4 py-2.5 font-semibold text-slate-800">{r.kelasNama}</td>
                    <td className="px-4 py-2.5 text-slate-600">{r.sesiLabel}</td>
                    <td className="px-3 py-2.5 text-center font-bold text-emerald-700">{r.hadirSantri}</td>
                    <td className="px-3 py-2.5 text-center font-bold text-indigo-700">{r.izinSantri}</td>
                    <td className="px-3 py-2.5 text-center font-bold text-amber-700">{r.sakitSantri}</td>
                    <td className="px-3 py-2.5 text-center font-bold text-rose-700">{r.alphaSantri}</td>
                    <td className="px-4 py-2.5 text-slate-600">{r.catatan || "-"}</td>
                    {canDeleteRiwayat && (
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => void handleDeleteSesiAbsen(r)}
                          title="Hapus riwayat absensi sesi"
                          className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
