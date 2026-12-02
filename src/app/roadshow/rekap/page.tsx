"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, Users, UserCheck, History } from "lucide-react";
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
type RekapPengajarRow = {
  id: string;
  nama: string;
  noHp: string | null;
  keterangan: string | null;
  hadir: number;
  badal: number;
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
  totalSantri: number;
  hadirPengajar: number;
  totalPengajar: number;
};

export default function RoadshowRekapPage() {
  const { activeEventId, activeEvent } = useRoadshow();
  const [tab, setTab] = useState<"santri" | "pengajar" | "riwayat">("santri");
  const [kelasList, setKelasList] = useState<KelasOpt[]>([]);
  const [kelasId, setKelasId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [rekapSantri, setRekapSantri] = useState<RekapSantriRow[]>([]);
  const [rekapPengajar, setRekapPengajar] = useState<RekapPengajarRow[]>([]);
  const [riwayatSesi, setRiwayatSesi] = useState<RiwayatSesiRow[]>([]);
  const [loading, setLoading] = useState(false);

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
      setRekapPengajar(data.rekapPengajar ?? []);
      setRiwayatSesi(data.riwayatSesi ?? []);
    } finally {
      setLoading(false);
    }
  }, [activeEventId, kelasId, startDate, endDate]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function exportCsv() {
    let header: string[] = [];
    let rows: Array<Array<string | number>> = [];
    let fname = "rekap-roadshow";

    if (tab === "santri") {
      fname = `rekap-absen-santri-${activeEvent?.nama || "roadshow"}`;
      header = ["No", "Nama Santri", "Kelas", "Program", "Hadir", "Sakit", "Izin", "Alpha", "Total Sesi", "Persentase (%)"];
      rows = rekapSantri.map((r, i) => [
        i + 1,
        r.nama,
        r.kelasNama,
        r.programNama,
        r.hadir,
        r.sakit,
        r.izin,
        r.alpha,
        r.total,
        r.persentase,
      ]);
    } else if (tab === "pengajar") {
      fname = `rekap-pengajar-${activeEvent?.nama || "roadshow"}`;
      header = ["No", "Nama Pengajar", "Keterangan", "Hadir", "Badal", "Izin", "Alpha", "Total Sesi", "Persentase (%)"];
      rows = rekapPengajar.map((r, i) => [
        i + 1,
        r.nama,
        r.keterangan ?? "",
        r.hadir,
        r.badal,
        r.izin,
        r.alpha,
        r.total,
        r.persentase,
      ]);
    } else {
      fname = `riwayat-sesi-${activeEvent?.nama || "roadshow"}`;
      header = ["Tanggal", "Kelas", "Sesi", "Santri Hadir", "Pengajar Hadir", "Catatan"];
      rows = riwayatSesi.map((r) => [
        r.tanggal,
        r.kelasNama,
        r.sesiLabel,
        `${r.hadirSantri}/${r.totalSantri}`,
        `${r.hadirPengajar}/${r.totalPengajar}`,
        r.catatan ?? "",
      ]);
    }

    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fname}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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
            Rekap Absen Santri &amp; Rekap Pengajar
          </h1>
          <p className="text-sm text-slate-500">
            Laporan kehadiran santri, kehadiran mengajar tim pengajar, dan
            riwayat sesi untuk <strong>{activeEvent.nama}</strong>.
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
        >
          <Download className="h-4 w-4" />
          Export CSV
        </button>
      </div>

      {/* Tabs + Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "santri" as const, label: "Rekap Absen Santri", icon: Users },
            { id: "pengajar" as const, label: "Rekap Pengajar", icon: UserCheck },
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
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs"
            title="Dari tanggal"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs"
            title="Sampai tanggal"
          />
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
                <th className="px-3 py-3 font-bold text-center text-amber-700">Sakit</th>
                <th className="px-3 py-3 font-bold text-center text-blue-700">Izin</th>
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
                    <td className="px-3 py-2.5 text-center font-bold text-amber-700">{r.sakit}</td>
                    <td className="px-3 py-2.5 text-center font-bold text-blue-700">{r.izin}</td>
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
        ) : tab === "pengajar" ? (
          <table className="w-full text-left text-xs min-w-[700px]">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-bold">No</th>
                <th className="px-4 py-3 font-bold">Nama Pengajar</th>
                <th className="px-4 py-3 font-bold">Keterangan</th>
                <th className="px-3 py-3 font-bold text-center text-emerald-700">Hadir</th>
                <th className="px-3 py-3 font-bold text-center text-amber-700">Badal</th>
                <th className="px-3 py-3 font-bold text-center text-blue-700">Izin</th>
                <th className="px-3 py-3 font-bold text-center text-rose-700">Alpha</th>
                <th className="px-3 py-3 font-bold text-center">Total Sesi</th>
                <th className="px-4 py-3 font-bold text-right">Kehadiran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rekapPengajar.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    Belum ada data pengajar.
                  </td>
                </tr>
              ) : (
                rekapPengajar.map((r, i) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 text-slate-500">{i + 1}</td>
                    <td className="px-4 py-2.5 font-bold text-slate-900">{r.nama}</td>
                    <td className="px-4 py-2.5 text-slate-600">{r.keterangan || "-"}</td>
                    <td className="px-3 py-2.5 text-center font-bold text-emerald-700">{r.hadir}</td>
                    <td className="px-3 py-2.5 text-center font-bold text-amber-700">{r.badal}</td>
                    <td className="px-3 py-2.5 text-center font-bold text-blue-700">{r.izin}</td>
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
                <th className="px-4 py-3 font-bold text-center">Santri Hadir</th>
                <th className="px-4 py-3 font-bold text-center">Pengajar Hadir</th>
                <th className="px-4 py-3 font-bold">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {riwayatSesi.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Belum ada absensi sesi tercatat.
                  </td>
                </tr>
              ) : (
                riwayatSesi.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono font-bold text-slate-900">{r.tanggal}</td>
                    <td className="px-4 py-2.5 font-semibold text-slate-800">{r.kelasNama}</td>
                    <td className="px-4 py-2.5 text-slate-600">{r.sesiLabel}</td>
                    <td className="px-4 py-2.5 text-center font-bold text-emerald-700">
                      {r.hadirSantri}/{r.totalSantri}
                    </td>
                    <td className="px-4 py-2.5 text-center font-bold text-blue-700">
                      {r.hadirPengajar}/{r.totalPengajar}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{r.catatan || "-"}</td>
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
