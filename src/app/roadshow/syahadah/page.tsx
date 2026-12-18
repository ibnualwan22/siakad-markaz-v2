"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { Printer, QrCode, Search, ExternalLink, Settings, FileText, FileImage } from "lucide-react";
import { useRoadshow } from "@/components/roadshow/roadshow-context";

type KelasOpt = { id: string; nama: string; program: { id: string; namaIndo: string } };
type ProgramOpt = { id: string; namaIndo: string };
type SantriSyahadahRow = {
  id: string;
  nama: string;
  gender: string;
  kelasId: string | null;
  kelasNama: string;
  programId: string | null;
  programNama: string;
  statusSyahadah: string;
  kkm?: number;
  isAutoMusyarokah?: boolean;
  hasMapelBelowKkm?: boolean;
  average: number;
  predikatIndo: string;
  predikatArab: string;
  filledCount: number;
  totalMapel: number;
};

export default function RoadshowSyahadahPage() {
  const { activeEventId, activeEvent, canSyahadah } = useRoadshow();
  const [programs, setPrograms] = useState<ProgramOpt[]>([]);
  const [kelasList, setKelasList] = useState<KelasOpt[]>([]);
  const [rows, setRows] = useState<SantriSyahadahRow[]>([]);
  const [filterProgram, setFilterProgram] = useState("");
  const [filterKelas, setFilterKelas] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    if (!activeEventId) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ eventId: activeEventId });
      if (filterProgram) qs.set("programId", filterProgram);
      if (filterKelas) qs.set("kelasId", filterKelas);
      const res = await fetch(`/api/roadshow/syahadah?${qs.toString()}`);
      if (!res.ok) return;
      const data = await res.json();
      setPrograms(data.programs ?? []);
      setKelasList(data.kelasList ?? []);
      setRows(data.santriRows ?? []);
    } finally {
      setLoading(false);
    }
  }, [activeEventId, filterProgram, filterKelas]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function toggleStatus(row: SantriSyahadahRow) {
    if (!canSyahadah) return;
    if (row.isAutoMusyarokah) {
      toast.error(
        `Status ${row.nama} otomatis MUSYAROKAH karena nilai di bawah KKM (${row.kkm ?? 60}). Perbaiki nilai atau ubah KKM program jika ingin meluluskan.`
      );
      return;
    }
    const nextStatus = row.statusSyahadah === "MUSYAROKAH" ? "LULUS" : "MUSYAROKAH";
    const res = await fetch("/api/roadshow/santri", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: row.id, statusSyahadah: nextStatus }),
    });
    if (!res.ok) {
      toast.error("Gagal mengubah status syahadah");
      return;
    }
    toast.success(`Status ${row.nama} diubah ke ${nextStatus}`);
    await loadData();
  }

  if (!activeEvent) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Pilih kegiatan Roadshow terlebih dahulu.
      </div>
    );
  }

  const filtered = rows.filter((r) =>
    search.trim()
      ? r.nama.toLowerCase().includes(search.trim().toLowerCase())
      : true
  );

  const bulkQs = new URLSearchParams({ eventId: activeEventId });
  if (filterKelas) bulkQs.set("kelasId", filterKelas);
  else if (filterProgram) bulkQs.set("programId", filterProgram);

  const bulkPdfQs = new URLSearchParams(bulkQs);
  bulkPdfQs.set("auto", "pdf");
  const bulkPngQs = new URLSearchParams(bulkQs);
  bulkPngQs.set("auto", "png");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            Cetak Syahadah Roadshow
          </h1>
          <p className="text-sm text-slate-500">
            Cetak atau unduh PDF/PNG ukuran F4 (330 × 215 mm) secara satuan maupun
            batch sesuai pengaturan layout.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/roadshow/pengaturan-syahadah"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Settings className="h-4 w-4" />
            Edit Pengaturan &amp; Nama Arab
          </Link>
          <Link
            href={`/roadshow/syahadah/cetak-bulk?${bulkPdfQs.toString()}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
            title="Unduh 1 file PDF F4 berisi semua syahadah sesuai filter"
          >
            <FileText className="h-4 w-4" />
            Batch PDF ({rows.length})
          </Link>
          <Link
            href={`/roadshow/syahadah/cetak-bulk?${bulkPngQs.toString()}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-sky-700"
            title="Unduh paket ZIP berisi gambar PNG F4 semua syahadah sesuai filter"
          >
            <FileImage className="h-4 w-4" />
            Batch PNG ({rows.length})
          </Link>
          <Link
            href={`/roadshow/syahadah/cetak-bulk?${bulkQs.toString()}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
          >
            <Printer className="h-4 w-4" />
            Cetak Massal ({rows.length})
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama santri..."
            className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <select
          value={filterProgram}
          onChange={(e) => {
            setFilterProgram(e.target.value);
            setFilterKelas("");
          }}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
        >
          <option value="">Semua Program</option>
          {programs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.namaIndo}
            </option>
          ))}
        </select>
        <select
          value={filterKelas}
          onChange={(e) => setFilterKelas(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
        >
          <option value="">Semua Kelas</option>
          {kelasList.map((k) => (
            <option key={k.id} value={k.id}>
              {k.nama} ({k.program.namaIndo})
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full text-left text-xs min-w-[760px]">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-bold">No</th>
              <th className="px-4 py-3 font-bold">Nama Santri</th>
              <th className="px-4 py-3 font-bold">Kelas / Program</th>
              <th className="px-4 py-3 font-bold text-center">Rata-rata</th>
              <th className="px-4 py-3 font-bold text-center">Predikat</th>
              <th className="px-4 py-3 font-bold text-center">Jenis Syahadah</th>
              <th className="px-4 py-3 font-bold text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                  Memuat daftar syahadah...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                  Belum ada santri untuk dicetak.
                </td>
              </tr>
            ) : (
              filtered.map((r, idx) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 text-slate-500">{idx + 1}</td>
                  <td className="px-4 py-3 font-bold text-slate-900">{r.nama}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {r.kelasNama} • {r.programNama}
                  </td>
                  <td
                    className={`px-4 py-3 text-center font-extrabold ${
                      r.isAutoMusyarokah ? "text-amber-700" : "text-emerald-700"
                    }`}
                  >
                    {r.filledCount > 0 ? r.average : "-"}
                  </td>
                  <td className="px-4 py-3 text-center font-semibold text-slate-700">
                    {r.filledCount > 0 ? r.predikatIndo : "-"}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <div className="inline-flex flex-col items-center gap-0.5">
                      <button
                        type="button"
                        disabled={!canSyahadah}
                        onClick={() => void toggleStatus(r)}
                        title={
                          r.isAutoMusyarokah
                            ? `Otomatis Musyarokah karena ada nilai di bawah KKM (${r.kkm ?? 60})`
                            : "Klik untuk ganti Lulus / Musyarokah"
                        }
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold cursor-pointer ${
                          r.statusSyahadah === "MUSYAROKAH"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {r.statusSyahadah}
                      </button>
                      {r.isAutoMusyarokah && (
                        <span className="text-[10px] font-semibold text-amber-700">
                          Otomatis (&lt; KKM {r.kkm ?? 60})
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Link
                        href={`/verifikasi-roadshow/${r.id}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                        title="Lihat halaman verifikasi QR publik"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        QR
                        <ExternalLink className="h-3 w-3 opacity-60" />
                      </Link>
                      <Link
                        href={`/roadshow/syahadah/cetak/${r.id}?auto=pdf`}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                        title="Unduh PDF ukuran F4 (330 × 215 mm)"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        PDF
                      </Link>
                      <Link
                        href={`/roadshow/syahadah/cetak/${r.id}?auto=png`}
                        className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-sky-700"
                        title="Unduh gambar PNG ukuran F4"
                      >
                        <FileImage className="h-3.5 w-3.5" />
                        PNG
                      </Link>
                      <Link
                        href={`/roadshow/syahadah/cetak/${r.id}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Cetak
                      </Link>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
