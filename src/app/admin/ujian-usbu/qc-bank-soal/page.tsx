"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  ShieldCheck,
  Search,
  Info,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  ArrowRight,
  LayoutTemplate,
  Calendar,
  RefreshCw,
  XCircle,
  Filter,
} from "lucide-react";
import toast from "react-hot-toast";
import Link from "next/link";
import type { QismEvalResult } from "@/lib/regulasi-soal-usbu";

type QcMapelStatus =
  | "SESUAI"
  | "KOSONG"
  | "KURANG"
  | "OVER"
  | "TIDAK_SESUAI"
  | "DI_LUAR_PANDUAN";

type QcMapelRow = {
  mapelId: string;
  mapelNama: string;
  hasRegulasi: boolean;
  totalSoal: number;
  targetTotalSoal: number;
  totalBobot: number;
  targetTotalBobot: number;
  status: QcMapelStatus;
  issues: string[];
  qisms: QismEvalResult[];
  extraSoals: { tipeSoal: string; tipeLabel: string; count: number; bobot: number }[];
};

type QcProgramRow = {
  programId: string;
  programNama: string;
  kategori: string;
  isAkbarnas: boolean;
  bulanKe: number;
  isCompliant: boolean;
  totalMapel: number;
  mapelSesuaiCount: number;
  mapelBelumSesuaiCount: number;
  totalSoal: number;
  targetTotalSoal: number;
  totalBobot: number;
  targetTotalBobot: number;
  mapels: QcMapelRow[];
};

type UsbuScheduleItem = {
  active: boolean;
  start: string | null;
  end: string | null;
};

type QcResponse = {
  context: {
    activeDufah: string | null;
    akbarnasBulan: 1 | 2;
    activeUsbuFromDufah: number;
    activeUsbuLabel: string;
    selectedUsbu: number;
    schedule: Record<1 | 2 | 3, UsbuScheduleItem> | null;
  };
  summary: {
    totalPrograms: number;
    compliantProgramsCount: number;
    nonCompliantProgramsCount: number;
    totalMapels: number;
    compliantMapelsCount: number;
    nonCompliantMapelsCount: number;
  };
  programs: QcProgramRow[];
  programsWithoutGuide: { programId: string; programNama: string }[];
  orphanSoals: {
    id: string;
    pertanyaan: string;
    programNama: string;
    mapelNama: string;
    tipeSoal: string;
    usbuAssignments: number[];
  }[];
};

type ProgramOption = {
  id: string;
  nama_indo: string;
};

function fmtNum(n: number): string {
  return Number.isInteger(n) ? String(n) : Number(n.toFixed(2)).toString();
}

function fmtShortDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  const months = [
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
  ];
  const mIdx = Number(parts[1]) - 1;
  return `${Number(parts[2])} ${months[mIdx] || parts[1]}`;
}

const STATUS_MAP: Record<
  QcMapelStatus,
  {
    label: string;
    color: string;
    ring: string;
    icon: typeof CheckCircle2;
  }
> = {
  SESUAI: {
    label: "Sesuai Panduan",
    color: "bg-emerald-100 text-emerald-700 border-emerald-200",
    ring: "ring-emerald-500",
    icon: CheckCircle2,
  },
  KURANG: {
    label: "Belum Lengkap",
    color: "bg-amber-100 text-amber-800 border-amber-200",
    ring: "ring-amber-500",
    icon: Info,
  },
  KOSONG: {
    label: "Belum Diisi",
    color: "bg-orange-100 text-orange-800 border-orange-200",
    ring: "ring-orange-500",
    icon: XCircle,
  },
  OVER: {
    label: "Melebihi Target",
    color: "bg-rose-100 text-rose-700 border-rose-200",
    ring: "ring-rose-500",
    icon: AlertTriangle,
  },
  TIDAK_SESUAI: {
    label: "Komposisi Beda",
    color: "bg-rose-100 text-rose-700 border-rose-200",
    ring: "ring-rose-500",
    icon: AlertTriangle,
  },
  DI_LUAR_PANDUAN: {
    label: "Di Luar Panduan",
    color: "bg-purple-100 text-purple-800 border-purple-200",
    ring: "ring-purple-500",
    icon: AlertTriangle,
  },
};

export default function QCBankSoalPage() {
  const [qcData, setQcData] = useState<QcResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [programsList, setProgramsList] = useState<ProgramOption[]>([]);
  const [selectedProgram, setSelectedProgram] = useState<string>("ALL");
  const [selectedUsbu, setSelectedUsbu] = useState<number | "AUTO">("AUTO");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "BELUM_SESUAI" | "SESUAI">("ALL");
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetch("/api/admin/program?bypassFilter=true")
      .then((res) => res.json())
      .then((res) => setProgramsList(Array.isArray(res) ? res : []))
      .catch(console.error);
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ programId: selectedProgram });
      if (selectedUsbu !== "AUTO") {
        qs.set("usbuKe", String(selectedUsbu));
      }
      const res = await fetch(`/api/admin/ujian-usbu/qc-bank-soal?${qs.toString()}`);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Gagal mengambil data QC");
      }
      const json: QcResponse = await res.json();
      setQcData(json);
      if (selectedUsbu === "AUTO" && json.context?.selectedUsbu) {
        setSelectedUsbu(json.context.selectedUsbu);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }, [selectedProgram, selectedUsbu]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const toggleRow = (id: string) => {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCleanup = async (mode: "all" | "single", soalId?: string) => {
    const orphanCount = qcData?.orphanSoals?.length || 0;
    if (
      mode === "all" &&
      !confirm(`Yakin hapus SEMUA ${orphanCount} soal anomali permanen?`)
    ) {
      return;
    }
    if (mode === "single" && !confirm("Hapus soal anomali ini?")) return;

    try {
      const qs =
        mode === "all"
          ? `?mode=all&programId=${selectedProgram}`
          : `?mode=single&soalId=${soalId}`;
      const res = await fetch(`/api/admin/ujian-usbu/qc-bank-soal/cleanup${qs}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error((await res.json()).error);
      const resJson = await res.json();
      toast.success(`Berhasil menghapus ${resJson.deletedSoalCount} soal anomali`);
      fetchData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal menghapus soal anomali");
    }
  };

  const filteredPrograms = useMemo(() => {
    const list = qcData?.programs || [];
    if (statusFilter === "BELUM_SESUAI") return list.filter((p) => !p.isCompliant);
    if (statusFilter === "SESUAI") return list.filter((p) => p.isCompliant);
    return list;
  }, [qcData, statusFilter]);

  const currentUsbu = qcData?.context?.selectedUsbu || (selectedUsbu === "AUTO" ? 1 : selectedUsbu);
  const activeUsbuFromDufah = qcData?.context?.activeUsbuFromDufah || 0;
  const orphanSoals = qcData?.orphanSoals || [];
  const summary = qcData?.summary;

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto space-y-6">
      {/* HEADER */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold font-display text-gray-800 flex items-center gap-2">
            <ShieldCheck className="text-indigo-600" /> Quality Control Bank Soal
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Preview kesesuaian bank soal per program terhadap panduan Usbu&apos; (jumlah soal, jenis soal/Qism, dan bobot).
          </p>
        </div>

        {/* Context Badge from admin/dufah */}
        {qcData?.context && (
          <div className="flex flex-wrap items-center gap-2">
            {qcData.context.activeDufah && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs font-bold text-indigo-800">
                <Calendar size={14} /> {qcData.context.activeDufah}
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold ${
                activeUsbuFromDufah > 0
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-slate-50 border-slate-200 text-slate-600"
              }`}
            >
              Berlaku Saat Ini: {qcData.context.activeUsbuLabel}
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 border border-sky-200 text-xs font-bold text-sky-800">
              Akbarnas: Bulan {qcData.context.akbarnasBulan}
            </span>
          </div>
        )}
      </div>

      {/* FILTER BAR: USBU, PROGRAM, STATUS */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Usbu Tabs */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-400 mr-1">
              Preview Usbu&apos;:
            </span>
            {([1, 2, 3] as const).map((u) => {
              const isSelected = currentUsbu === u;
              const isDufahActive = activeUsbuFromDufah === u;
              const sched = qcData?.context?.schedule?.[u];
              const dateRange =
                sched?.start && sched?.end
                  ? `${fmtShortDate(sched.start)}–${fmtShortDate(sched.end)}`
                  : null;
              return (
                <button
                  key={u}
                  type="button"
                  onClick={() => {
                    setSelectedUsbu(u);
                    setExpandedRows(new Set());
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-2 ${
                    isSelected
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                      : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100"
                  }`}
                >
                  <span>Usbu&apos; {u}</span>
                  {dateRange && (
                    <span
                      className={`text-[10px] font-semibold ${
                        isSelected ? "text-indigo-100" : "text-gray-400"
                      }`}
                    >
                      ({dateRange})
                    </span>
                  )}
                  {isDufahActive && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                        isSelected
                          ? "bg-emerald-400 text-emerald-950"
                          : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      Aktif
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              className="input-field py-2 px-3 bg-white shadow-sm text-xs font-semibold text-gray-800 min-w-[200px]"
              value={selectedProgram}
              onChange={(e) => setSelectedProgram(e.target.value)}
            >
              <option value="ALL">-- Semua Program --</option>
              {programsList.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nama_indo}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={fetchData}
              disabled={loading}
              className="px-3 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold flex items-center gap-1.5 transition"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Muat Ulang
            </button>
          </div>
        </div>

        {/* Status Filter Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-gray-100">
          <span className="text-xs font-bold text-gray-400 flex items-center gap-1 mr-1">
            <Filter size={13} /> Status:
          </span>
          {(
            [
              {
                key: "ALL",
                label: "Semua Program",
                count: summary?.totalPrograms ?? 0,
              },
              {
                key: "BELUM_SESUAI",
                label: "Belum Sesuai Panduan",
                count: summary?.nonCompliantProgramsCount ?? 0,
              },
              {
                key: "SESUAI",
                label: "Sudah Sesuai",
                count: summary?.compliantProgramsCount ?? 0,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition flex items-center gap-1.5 ${
                statusFilter === tab.key
                  ? tab.key === "BELUM_SESUAI"
                    ? "bg-rose-600 text-white border-rose-600"
                    : tab.key === "SESUAI"
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-gray-800 text-white border-gray-800"
                  : "bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
                  statusFilter === tab.key
                    ? "bg-white/20 text-white"
                    : "bg-gray-200 text-gray-700"
                }`}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* SUMMARY CARDS */}
      {!loading && summary && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => setStatusFilter("BELUM_SESUAI")}
            className={`text-left rounded-2xl p-5 border-2 shadow-sm transition hover:shadow-md ${
              summary.nonCompliantProgramsCount > 0
                ? "bg-rose-50 border-rose-200"
                : "bg-white border-gray-100"
            }`}
          >
            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 block">
              Program Belum Sesuai Panduan
            </span>
            <div
              className={`text-3xl font-extrabold mt-1 flex items-center gap-2 ${
                summary.nonCompliantProgramsCount > 0 ? "text-rose-700" : "text-emerald-600"
              }`}
            >
              {summary.nonCompliantProgramsCount}
              <span className="text-sm font-semibold text-gray-400">
                / {summary.totalPrograms} program
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-1">
              {summary.nonCompliantProgramsCount > 0
                ? "Klik untuk fokus melihat program yang belum sesuai."
                : `Semua program pada Usbu' ${currentUsbu} sudah sesuai panduan!`}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("SESUAI")}
            className="text-left rounded-2xl p-5 border border-emerald-200 bg-emerald-50/50 shadow-sm transition hover:shadow-md"
          >
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700/80 block">
              Program Sudah Siap (Sesuai)
            </span>
            <div className="text-3xl font-extrabold text-emerald-700 mt-1">
              {summary.compliantProgramsCount}{" "}
              <span className="text-sm font-semibold text-emerald-600/70">
                / {summary.totalPrograms} program
              </span>
            </div>
            <p className="text-xs text-emerald-700/80 mt-1">
              Seluruh mapel, Qism, dan bobot pas sesuai panduan Usbu&apos; {currentUsbu}.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("ALL")}
            className="text-left rounded-2xl p-5 border border-gray-100 bg-white shadow-sm transition hover:shadow-md"
          >
            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400 block">
              Kesiapan Mapel (Usbu&apos; {currentUsbu})
            </span>
            <div className="text-3xl font-extrabold text-indigo-700 mt-1">
              {summary.compliantMapelsCount}{" "}
              <span className="text-sm font-semibold text-gray-400">
                / {summary.totalMapels} mapel
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-1">
              {summary.nonCompliantMapelsCount} mapel masih perlu penyesuaian soal / bobot.
            </p>
          </button>
        </div>
      )}

      {/* ORPHAN ALERTS */}
      {!loading && orphanSoals.length > 0 && (
        <div className="bg-red-50 border-2 border-red-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="p-4 bg-red-100 flex flex-wrap items-center justify-between gap-3 border-b border-red-200">
            <div className="flex items-center gap-2">
              <AlertTriangle size={22} className="text-red-600" />
              <h2 className="font-bold text-red-800 text-base">
                Soal Anomali Terdeteksi ({orphanSoals.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => handleCleanup("all")}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-lg transition-colors shadow-sm"
            >
              Sapu Bersih Semua
            </button>
          </div>
          <div className="p-4">
            <p className="text-xs text-red-700 mb-3 font-semibold">
              Terdapat soal-soal yang tidak memiliki &ldquo;Jenis Soal&rdquo; induk karena terhapus di masa lalu.
            </p>
            <div className="max-h-[260px] overflow-y-auto">
              <table className="w-full text-left text-xs whitespace-nowrap bg-white rounded-lg overflow-hidden border border-red-100">
                <thead className="bg-red-50 text-red-700 font-bold uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Program</th>
                    <th className="px-4 py-2.5">Mapel</th>
                    <th className="px-4 py-2.5 min-w-[200px]">Potongan Pertanyaan</th>
                    <th className="px-4 py-2.5">Usbu&apos;</th>
                    <th className="px-4 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-red-50">
                  {orphanSoals.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-2.5 font-bold text-gray-800">{s.programNama}</td>
                      <td className="px-4 py-2.5 font-semibold text-gray-700">{s.mapelNama}</td>
                      <td className="px-4 py-2.5 text-gray-600" dir="auto">
                        {s.pertanyaan}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-bold">
                        {s.usbuAssignments.length > 0
                          ? `U${s.usbuAssignments.join(", ")}`
                          : "—"}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleCleanup("single", s.id)}
                          className="text-red-600 hover:text-red-800 bg-red-50 py-1 px-2.5 rounded-md font-bold transition-colors"
                        >
                          Hapus
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MAIN PREVIEW PER PROGRAM */}
      <div className="space-y-6">
        {loading ? (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-12 text-center text-gray-500 font-bold flex flex-col items-center justify-center">
            <Search size={32} className="animate-pulse mb-3 text-indigo-300" />
            Menganalisis Kesesuaian Bank Soal dengan Panduan...
          </div>
        ) : filteredPrograms.length === 0 ? (
          <div className="bg-white rounded-2xl shadow-sm border-dashed border-2 border-gray-200 p-12 text-center text-gray-400 flex flex-col items-center justify-center">
            <LayoutTemplate size={48} className="mb-3 text-gray-200" />
            <p className="font-semibold text-gray-500">
              {statusFilter === "BELUM_SESUAI"
                ? `Semua program pada Usbu' ${currentUsbu} sudah sesuai panduan!`
                : statusFilter === "SESUAI"
                  ? `Belum ada program yang 100% sesuai panduan pada Usbu' ${currentUsbu}.`
                  : `Belum ada data panduan atau soal untuk filter ini di Usbu' ${currentUsbu}.`}
            </p>
          </div>
        ) : (
          filteredPrograms.map((prog) => (
            <div
              key={prog.programId}
              className={`bg-white rounded-2xl shadow-sm border-2 overflow-hidden ${
                prog.isCompliant ? "border-emerald-200" : "border-rose-200"
              }`}
            >
              {/* Program Card Header */}
              <div
                className={`px-5 py-3.5 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  prog.isCompliant
                    ? "bg-emerald-600 border-emerald-700 text-white"
                    : "bg-slate-800 border-slate-900 text-white"
                }`}
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="font-bold font-display text-base flex items-center gap-2">
                    {prog.isCompliant ? (
                      <CheckCircle2 size={18} className="text-emerald-200" />
                    ) : (
                      <AlertTriangle size={18} className="text-amber-300" />
                    )}
                    {prog.programNama}
                    {prog.isAkbarnas && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-white/15">
                        Bulan {prog.bulanKe}
                      </span>
                    )}
                  </h2>

                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                      prog.isCompliant
                        ? "bg-emerald-800/60 text-emerald-100"
                        : "bg-rose-500 text-white"
                    }`}
                  >
                    {prog.isCompliant
                      ? "Sesuai Panduan"
                      : `${prog.mapelBelumSesuaiCount} Mapel Belum Sesuai`}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="opacity-90 font-semibold">
                    Mapel Siap: <strong>{prog.mapelSesuaiCount}/{prog.totalMapel}</strong>
                  </span>
                  <span className="bg-white/15 px-2.5 py-1 rounded-lg font-bold">
                    Soal: {prog.totalSoal}/{prog.targetTotalSoal}
                  </span>
                  <Link
                    href={`/admin/ujian-usbu/bank-soal?programId=${prog.programId}&usbuKe=${currentUsbu}`}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-white text-gray-800 hover:bg-gray-100 font-bold transition shadow-sm"
                  >
                    Bank Soal <ArrowRight size={13} />
                  </Link>
                </div>
              </div>

              {/* Mapel Table inside Program */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm whitespace-nowrap">
                  <thead>
                    <tr className="bg-slate-50 border-b text-slate-500 uppercase tracking-wider text-[11px] font-black">
                      <th className="px-5 py-3.5 w-10"></th>
                      <th className="px-4 py-3.5">Nama Mapel</th>
                      <th className="px-4 py-3.5">Jumlah Soal</th>
                      <th className="px-4 py-3.5 min-w-[260px]">Jenis Soal (Panduan Qism)</th>
                      <th className="px-4 py-3.5 text-center">Bobot</th>
                      <th className="px-5 py-3.5">Status QC</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {prog.mapels.map((m) => {
                      const rowKey = `${prog.programId}-${m.mapelId}`;
                      const isExpanded = expandedRows.has(rowKey);
                      const cfg = STATUS_MAP[m.status];
                      const StatusIcon = cfg.icon;

                      return (
                        <React.Fragment key={m.mapelId}>
                          <tr
                            onClick={() => toggleRow(rowKey)}
                            className={`transition-colors cursor-pointer group ${
                              isExpanded
                                ? "bg-indigo-50/40"
                                : m.status === "SESUAI"
                                  ? "hover:bg-slate-50"
                                  : "bg-rose-50/20 hover:bg-rose-50/40"
                            }`}
                          >
                            <td className="px-5 py-4 text-gray-400">
                              <button
                                type="button"
                                className="p-1 bg-white rounded-md shadow-sm border text-gray-500 group-hover:text-indigo-600 transition-colors"
                              >
                                {isExpanded ? (
                                  <ChevronUp size={15} />
                                ) : (
                                  <ChevronDown size={15} />
                                )}
                              </button>
                            </td>
                            <td className="px-4 py-4">
                              <div className="font-bold text-gray-800 text-[15px]">
                                {m.mapelNama}
                              </div>
                              {m.issues.length > 0 && (
                                <div className="text-[11px] text-rose-600 font-medium mt-0.5 max-w-[240px] truncate">
                                  {m.issues[0]}
                                  {m.issues.length > 1 ? ` (+${m.issues.length - 1} lainnya)` : ""}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-4 font-bold text-gray-700">
                              <span className="text-lg">{m.totalSoal}</span>
                              {m.hasRegulasi && (
                                <span className="text-xs font-semibold text-gray-400">
                                  {" "}
                                  / {m.targetTotalSoal} soal
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-4 whitespace-normal">
                              <div className="flex flex-wrap gap-1.5">
                                {m.qisms.map((q) => {
                                  const qOk =
                                    q.status === "PAS" && q.bobotMismatchCount === 0;
                                  const qOver = q.status === "LEBIH";
                                  return (
                                    <span
                                      key={`${q.urutanQism}-${q.tipeSoal}`}
                                      className={`text-[10px] font-bold px-2 py-1 rounded-md border ${
                                        qOver
                                          ? "bg-rose-50 text-rose-700 border-rose-200"
                                          : qOk
                                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                            : "bg-amber-50 text-amber-800 border-amber-200"
                                      }`}
                                    >
                                      Q{q.urutanQism} {q.tipeLabel} ({q.terpilihJumlah}/
                                      {q.targetJumlah} • @{fmtNum(q.targetBobot)}pt)
                                      {q.bobotMismatchCount > 0 ? " !" : ""}
                                    </span>
                                  );
                                })}
                                {m.extraSoals.map((ex) => (
                                  <span
                                    key={ex.tipeSoal}
                                    className="text-[10px] font-bold px-2 py-1 rounded-md border bg-purple-50 text-purple-700 border-purple-200"
                                  >
                                    Di luar panduan: {ex.tipeLabel} ({ex.count} •{" "}
                                    {fmtNum(ex.bobot)}pt)
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="px-4 py-4 text-center">
                              <span
                                className={`inline-block font-display font-black text-base px-3 py-1 rounded-full ring-2 ring-offset-1 ${cfg.color} ${cfg.ring}`}
                              >
                                {fmtNum(m.totalBobot)}
                                {m.hasRegulasi ? ` / ${fmtNum(m.targetTotalBobot)}` : ""}
                              </span>
                            </td>
                            <td className="px-5 py-4">
                              <div
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border ${cfg.color}`}
                              >
                                <StatusIcon size={14} /> {cfg.label}
                              </div>
                            </td>
                          </tr>

                          {/* EXPANDED DETAIL */}
                          {isExpanded && (
                            <tr>
                              <td colSpan={6} className="p-0 border-b-2 border-indigo-100">
                                <div className="bg-indigo-50/40 p-5 space-y-4">
                                  {/* Daftar Catatan / Isu */}
                                  {m.issues.length > 0 && (
                                    <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-1">
                                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-rose-700 flex items-center gap-1.5">
                                        <AlertTriangle size={13} /> Hal yang Perlu Disesuaikan:
                                      </div>
                                      <ul className="list-disc list-inside text-xs text-rose-800 space-y-0.5 font-medium">
                                        {m.issues.map((iss, idx) => (
                                          <li key={idx}>{iss}</li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}

                                  {/* Tabel Komposisi Qism Panduan */}
                                  {m.qisms.length > 0 && (
                                    <div>
                                      <h4 className="text-xs font-black uppercase text-indigo-500 tracking-wider mb-2.5 flex items-center gap-1.5">
                                        <Database size={14} /> Detail Komposisi Sesuai Panduan Usbu&apos; {currentUsbu}
                                      </h4>
                                      <div className="overflow-x-auto bg-white rounded-xl border border-indigo-100 shadow-sm">
                                        <table className="w-full text-xs text-left">
                                          <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] border-b border-gray-100">
                                            <tr>
                                              <th className="py-2.5 px-4">Qism</th>
                                              <th className="py-2.5 px-3">Jenis Soal</th>
                                              <th className="py-2.5 px-3 text-center">
                                                Terpilih / Target
                                              </th>
                                              <th className="py-2.5 px-3 text-center">
                                                Bobot / Soal
                                              </th>
                                              <th className="py-2.5 px-3 text-center">Subtotal</th>
                                              <th className="py-2.5 px-3 text-center">Status</th>
                                              <th className="py-2.5 px-4">Catatan Panduan</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-gray-100">
                                            {m.qisms.map((q) => (
                                              <tr key={`${q.urutanQism}-${q.tipeSoal}`}>
                                                <td className="py-2.5 px-4 font-bold text-gray-600">
                                                  Qism {q.urutanQism}
                                                </td>
                                                <td className="py-2.5 px-3 font-bold text-gray-800">
                                                  {q.tipeLabel}
                                                </td>
                                                <td className="py-2.5 px-3 text-center font-extrabold">
                                                  {q.terpilihJumlah} / {q.targetJumlah}
                                                </td>
                                                <td className="py-2.5 px-3 text-center">
                                                  {fmtNum(q.targetBobot)}
                                                  {q.bobotMismatchCount > 0 && (
                                                    <span className="ml-1 text-[10px] text-rose-700 font-bold">
                                                      ({q.bobotMismatchCount} beda)
                                                    </span>
                                                  )}
                                                </td>
                                                <td className="py-2.5 px-3 text-center font-bold">
                                                  {fmtNum(q.terpilihBobot)} /{" "}
                                                  {fmtNum(q.targetSubtotal)}
                                                </td>
                                                <td className="py-2.5 px-3 text-center">
                                                  <span
                                                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                                      q.status === "PAS" &&
                                                      q.bobotMismatchCount === 0
                                                        ? "bg-emerald-100 text-emerald-800"
                                                        : q.status === "LEBIH" ||
                                                            q.bobotMismatchCount > 0
                                                          ? "bg-rose-100 text-rose-800"
                                                          : "bg-amber-100 text-amber-800"
                                                    }`}
                                                  >
                                                    {q.status === "PAS" &&
                                                    q.bobotMismatchCount === 0
                                                      ? "✓ PAS"
                                                      : q.bobotMismatchCount > 0
                                                        ? "BOBOT BEDA"
                                                        : q.status}
                                                  </span>
                                                </td>
                                                <td className="py-2.5 px-4 whitespace-normal">
                                                  {q.catatan ? (
                                                    <span className="text-sky-700 font-semibold">
                                                      {q.catatan}
                                                    </span>
                                                  ) : (
                                                    <span className="text-gray-300">—</span>
                                                  )}
                                                </td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    </div>
                                  )}

                                  {/* Soal di luar panduan */}
                                  {m.extraSoals.length > 0 && (
                                    <div className="p-3 rounded-xl bg-purple-50 border border-purple-200 text-xs text-purple-900 font-semibold">
                                      Soal di luar panduan Usbu&apos; {currentUsbu}:{" "}
                                      {m.extraSoals
                                        .map(
                                          (e) =>
                                            `${e.tipeLabel} (${e.count} soal • ${fmtNum(e.bobot)} poin)`,
                                        )
                                        .join(", ")}
                                    </div>
                                  )}

                                  <div className="flex justify-end">
                                    <Link
                                      href={`/admin/ujian-usbu/bank-soal?programId=${prog.programId}&mapelId=${m.mapelId}&usbuKe=${currentUsbu}`}
                                      className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold rounded-xl shadow-sm transition-colors"
                                    >
                                      Kelola Soal Mapel Ini di Bank Soal <ArrowRight size={14} />
                                    </Link>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )}
      </div>

      {/* INFO PROGRAM BELUM ADA PANDUAN DI USBU INI */}
      {!loading && qcData && qcData.programsWithoutGuide.length > 0 && (
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex items-start gap-2.5">
            <Info size={16} className="text-slate-500 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-slate-700">
                Program berikut belum memiliki panduan untuk Usbu&apos; {currentUsbu}:
              </span>{" "}
              {qcData.programsWithoutGuide.map((p) => p.programNama).join(", ")}. Anda dapat
              menambahkan panduannya lewat tombol <strong>Edit Panduan</strong> di halaman Bank Soal.
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5 shrink-0">
            {qcData.programsWithoutGuide.map((p) => (
              <Link
                key={p.programId}
                href={`/admin/ujian-usbu/bank-soal?programId=${p.programId}&usbuKe=${currentUsbu}`}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold"
              >
                Atur {p.programNama}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
