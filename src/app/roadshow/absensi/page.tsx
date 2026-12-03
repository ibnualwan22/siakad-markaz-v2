"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import {
  Save,
  CheckCircle2,
  Clock,
  Search,
  Sparkles,
  RotateCcw,
  CheckCheck,
  CalendarDays,
  BookOpen,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  MessageSquare,
} from "lucide-react";
import { useRoadshow } from "@/components/roadshow/roadshow-context";

type AbsenStatus = "HADIR" | "IZIN" | "SAKIT" | "ALPHA";

type ProgramOpt = {
  id: string;
  namaIndo: string;
  namaArab: string;
};

type KelasOpt = {
  id: string;
  nama: string;
  programId: string;
  program: { id: string; namaIndo: string };
};

type SesiOpt = {
  id: string;
  nomorSesi: number;
  nama: string;
  jamMulai: string;
  jamSelesai: string;
};

type SantriAbsenRow = {
  santriId: string;
  nama: string;
  gender: string;
  status: AbsenStatus | null;
  keterangan: string;
};

type TeacherAutoSelect = {
  programId: string;
  programNama: string;
  kelasId: string;
  kelasNama: string;
  sesiId: string;
  sesiNama: string;
  jamMulai: string;
  jamSelesai: string;
  mapelNama: string | null;
  hari: string;
  matchType: "CURRENT_SESSION" | "UPCOMING_SESSION" | "RECENT_SESSION" | "OTHER_DAY";
};

type TeacherScheduleSlot = {
  jadwalId: string;
  programId: string;
  programNama: string;
  kelasId: string;
  kelasNama: string;
  sesiId: string;
  sesiNama: string;
  nomorSesi: number;
  jamMulai: string;
  jamSelesai: string;
  mapelNama: string | null;
  isNow: boolean;
};

const STATUS_BUTTONS: Array<{
  value: AbsenStatus;
  label: string;
  activeClass: string;
}> = [
  {
    value: "HADIR",
    label: "HADIR",
    activeClass: "bg-emerald-500 text-white shadow-sm shadow-emerald-200",
  },
  {
    value: "IZIN",
    label: "IZIN",
    activeClass: "bg-indigo-500 text-white shadow-sm shadow-indigo-200",
  },
  {
    value: "SAKIT",
    label: "SAKIT",
    activeClass: "bg-amber-500 text-white shadow-sm shadow-amber-200",
  },
  {
    value: "ALPHA",
    label: "ALPHA",
    activeClass: "bg-rose-500 text-white shadow-sm shadow-rose-200",
  },
];

function getTodayWib(): string {
  const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const y = nowWib.getUTCFullYear();
  const m = String(nowWib.getUTCMonth() + 1).padStart(2, "0");
  const d = String(nowWib.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function RoadshowAbsensiPage() {
  const { activeEventId, activeEvent, canAbsensi } = useRoadshow();

  const [programs, setPrograms] = useState<ProgramOpt[]>([]);
  const [kelasList, setKelasList] = useState<KelasOpt[]>([]);
  const [sesiList, setSesiList] = useState<SesiOpt[]>([]);

  const [programId, setProgramId] = useState("");
  const [kelasId, setKelasId] = useState("");
  const [sesiId, setSesiId] = useState("");
  const [tanggal, setTanggal] = useState(getTodayWib);

  // Mobile-friendly collapsible filters so santri list is immediately visible!
  const [showFiltersMobile, setShowFiltersMobile] = useState(false);
  const [expandedNoteIds, setExpandedNoteIds] = useState<Set<string>>(new Set());

  const [wibTime, setWibTime] = useState("");
  const [teacherProfile, setTeacherProfile] = useState<{ id: string; nama: string } | null>(null);
  const [teacherAutoSelect, setTeacherAutoSelect] = useState<TeacherAutoSelect | null>(null);
  const [teacherSchedulesToday, setTeacherSchedulesToday] = useState<TeacherScheduleSlot[]>([]);
  const [usingAutoSchedule, setUsingAutoSchedule] = useState(false);

  const [hari, setHari] = useState("");
  const [alreadySaved, setAlreadySaved] = useState(false);
  const [sesiMapelNama, setSesiMapelNama] = useState<string | null>(null);
  const [jadwalInfo, setJadwalInfo] = useState<
    Array<{ pengajarNama: string; mapelNama: string | null }>
  >([]);
  const [catatan, setCatatan] = useState("");
  const [santriRows, setSantriRows] = useState<SantriAbsenRow[]>([]);
  const [initialSnapshot, setInitialSnapshot] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const autoInitEventRef = useRef<string>("");

  const serializeState = useCallback(
    (rows: SantriAbsenRow[], note: string) =>
      JSON.stringify({
        note: note.trim(),
        rows: rows.map((r) => [r.santriId, r.status, r.keterangan.trim()]),
      }),
    []
  );

  const loadMeta = useCallback(async () => {
    if (!activeEventId) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/roadshow/absensi?eventId=${activeEventId}&tanggal=${encodeURIComponent(tanggal)}`
      );
      if (!res.ok) return;
      const data = await res.json();
      const loadedPrograms: ProgramOpt[] = data.programs ?? [];
      const loadedKelas: KelasOpt[] = data.kelasList ?? [];
      const loadedSesi: SesiOpt[] = data.sesiList ?? [];

      setPrograms(loadedPrograms);
      setKelasList(loadedKelas);
      setSesiList(loadedSesi);
      setWibTime(data.wibInfo?.time ?? "");
      setTeacherProfile(data.teacherProfile ?? null);
      setTeacherAutoSelect(data.teacherAutoSelect ?? null);
      setTeacherSchedulesToday(data.teacherSchedulesToday ?? []);

      if (autoInitEventRef.current !== activeEventId) {
        autoInitEventRef.current = activeEventId;
        const autoSel: TeacherAutoSelect | null = data.teacherAutoSelect ?? null;
        if (autoSel) {
          setProgramId(autoSel.programId);
          setKelasId(autoSel.kelasId);
          setSesiId(autoSel.sesiId);
          setUsingAutoSchedule(true);
        } else {
          const firstKelas = loadedKelas[0];
          setProgramId(firstKelas?.program.id ?? "");
          setKelasId(firstKelas?.id ?? "");
          setSesiId(data.currentActiveSesiId ?? loadedSesi[0]?.id ?? "");
          setUsingAutoSchedule(false);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [activeEventId, tanggal]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const filteredKelasList = useMemo(() => {
    if (!programId) return kelasList;
    return kelasList.filter((k) => k.program.id === programId);
  }, [kelasList, programId]);

  const loadDetail = useCallback(async () => {
    if (!activeEventId || !kelasId || !sesiId || !tanggal) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        eventId: activeEventId,
        kelasId,
        sesiId,
        tanggal,
      });
      const res = await fetch(`/api/roadshow/absensi?${qs.toString()}`);
      if (!res.ok) return;
      const data = await res.json();
      setWibTime(data.wibInfo?.time ?? "");
      setTeacherSchedulesToday(data.teacherSchedulesToday ?? []);
      if (data.detail) {
        const loadedRows: SantriAbsenRow[] = data.detail.santriRows ?? [];
        const loadedNote: string = data.detail.catatan ?? "";
        setHari(data.detail.hari ?? "");
        setAlreadySaved(Boolean(data.detail.alreadySaved));
        setSesiMapelNama(data.detail.sesiMapelNama ?? null);
        setCatatan(loadedNote);
        setJadwalInfo(data.detail.jadwalInfo ?? []);
        setSantriRows(loadedRows);
        setInitialSnapshot(serializeState(loadedRows, loadedNote));
        setExpandedNoteIds(
          new Set(
            loadedRows.filter((r) => r.keterangan.trim().length > 0).map((r) => r.santriId)
          )
        );
      }
    } finally {
      setLoading(false);
    }
  }, [activeEventId, kelasId, sesiId, tanggal, serializeState]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const hasChanges = useMemo(() => {
    if (!initialSnapshot) return false;
    return serializeState(santriRows, catatan) !== initialSnapshot;
  }, [santriRows, catatan, initialSnapshot, serializeState]);

  function handleProgramChange(nextProgramId: string) {
    setProgramId(nextProgramId);
    setUsingAutoSchedule(false);
    const matching = nextProgramId
      ? kelasList.filter((k) => k.program.id === nextProgramId)
      : kelasList;
    if (matching.length > 0 && !matching.some((k) => k.id === kelasId)) {
      setKelasId(matching[0].id);
    } else if (matching.length === 0) {
      setKelasId("");
      setSantriRows([]);
    }
  }

  function applyScheduleSlot(slot: {
    programId: string;
    kelasId: string;
    sesiId: string;
  }) {
    setProgramId(slot.programId);
    setKelasId(slot.kelasId);
    setSesiId(slot.sesiId);
    setUsingAutoSchedule(true);
    setShowFiltersMobile(false);
  }

  function toggleSantriStatus(santriId: string, nextStatus: AbsenStatus) {
    if (!canAbsensi) return;
    setSantriRows((prev) =>
      prev.map((row) =>
        row.santriId === santriId
          ? { ...row, status: row.status === nextStatus ? null : nextStatus }
          : row
      )
    );
  }

  function updateSantriKeterangan(santriId: string, keterangan: string) {
    setSantriRows((prev) =>
      prev.map((row) =>
        row.santriId === santriId ? { ...row, keterangan } : row
      )
    );
  }

  function toggleNoteOpen(santriId: string) {
    setExpandedNoteIds((prev) => {
      const next = new Set(prev);
      if (next.has(santriId)) next.delete(santriId);
      else next.add(santriId);
      return next;
    });
  }

  function markAllHadir() {
    if (!canAbsensi) return;
    setSantriRows((prev) => prev.map((r) => ({ ...r, status: "HADIR" })));
  }

  function resetAllStatuses() {
    if (!canAbsensi) return;
    setSantriRows((prev) => prev.map((r) => ({ ...r, status: null, keterangan: "" })));
  }

  async function handleSave() {
    if (!activeEventId || !kelasId || !sesiId || !tanggal) return;
    const filledCount = santriRows.filter((r) => r.status !== null).length;
    if (filledCount === 0) {
      toast.error("Pilih status kehadiran minimal 1 santri terlebih dahulu");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/roadshow/absensi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: activeEventId,
          kelasId,
          sesiId,
          tanggal,
          catatan,
          santriRows: santriRows.map((r) => ({
            santriId: r.santriId,
            status: r.status,
            keterangan: r.keterangan,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Gagal menyimpan absensi");
        return;
      }
      toast.success(`Absensi ${data.savedCount} santri berhasil disimpan`);
      setAlreadySaved(true);
      await loadDetail();
    } finally {
      setSaving(false);
    }
  }

  const summary = useMemo(() => {
    let hadir = 0;
    let izin = 0;
    let sakit = 0;
    let alpha = 0;
    let belum = 0;
    for (const r of santriRows) {
      if (r.status === "HADIR") hadir++;
      else if (r.status === "IZIN") izin++;
      else if (r.status === "SAKIT") sakit++;
      else if (r.status === "ALPHA") alpha++;
      else belum++;
    }
    return { total: santriRows.length, hadir, izin, sakit, alpha, belum };
  }, [santriRows]);

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return santriRows;
    return santriRows.filter((r) => r.nama.toLowerCase().includes(q));
  }, [santriRows, search]);

  const selectedKelas = kelasList.find((k) => k.id === kelasId);
  const selectedSesi = sesiList.find((s) => s.id === sesiId);

  if (!activeEvent) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Pilih kegiatan Roadshow terlebih dahulu.
      </div>
    );
  }

  return (
    <div className="space-y-3 sm:space-y-4 pb-24">
      {/* Compact Header Bar (Mobile-First ala SIAKAD) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 shadow-xs space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">
                Absen Kelas Santri
              </h1>
              {alreadySaved && !hasChanges ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" />
                  Tersimpan
                </span>
              ) : hasChanges ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                  <Clock className="h-3 w-3" />
                  Ada Perubahan
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
                  <Clock className="h-3 w-3" />
                  Belum Disimpan
                </span>
              )}
            </div>
            {/* Ringkasan Kelas & Sesi aktif langsung terbaca di HP tanpa buka filter */}
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
              <span className="font-bold text-slate-900">
                {selectedKelas ? selectedKelas.nama : "Pilih Kelas"}
              </span>
              {selectedSesi && (
                <>
                  <span className="text-slate-300">•</span>
                  <span className="font-semibold text-emerald-700">
                    {selectedSesi.nama} ({selectedSesi.jamMulai}–{selectedSesi.jamSelesai})
                  </span>
                </>
              )}
              {sesiMapelNama && (
                <>
                  <span className="text-slate-300">•</span>
                  <span className="inline-flex items-center gap-1 rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                    <BookOpen className="h-2.5 w-2.5" />
                    {sesiMapelNama}
                  </span>
                </>
              )}
              <span className="text-slate-300">•</span>
              <span className="text-[11px] text-slate-500">
                {hari ? `${hari}, ` : ""}
                {tanggal.split("-").reverse().join("/")}
              </span>
            </div>
          </div>

          {/* Mobile toggle filter button */}
          <button
            type="button"
            onClick={() => setShowFiltersMobile((v) => !v)}
            className="sm:hidden inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Filter</span>
            {showFiltersMobile ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Auto-schedule compact strip untuk pengajar yang login */}
        {teacherProfile && teacherAutoSelect && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 px-3 py-2 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 font-bold text-indigo-950">
                <Sparkles className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                <span>
                  Auto-Jadwal: {teacherProfile.nama}
                  {wibTime ? ` (WIB ${wibTime})` : ""}
                </span>
              </div>
              {!usingAutoSchedule && (
                <button
                  type="button"
                  onClick={() => applyScheduleSlot(teacherAutoSelect)}
                  className="rounded-lg bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer"
                >
                  Ke Jadwal Saya
                </button>
              )}
            </div>
            {teacherSchedulesToday.length > 0 && (
              <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                {teacherSchedulesToday.map((slot) => {
                  const isSelected =
                    kelasId === slot.kelasId && sesiId === slot.sesiId;
                  return (
                    <button
                      key={slot.jadwalId}
                      type="button"
                      onClick={() => applyScheduleSlot(slot)}
                      className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold border transition cursor-pointer ${
                        isSelected
                          ? "bg-indigo-600 text-white border-indigo-600"
                          : slot.isNow
                            ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                            : "bg-white text-slate-700 border-slate-200"
                      }`}
                    >
                      {slot.sesiNama} • {slot.kelasNama}
                      {slot.mapelNama ? ` (${slot.mapelNama})` : ""}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Filter Controls — Collapsible di Mobile agar tidak menghalangi daftar santri, selalu tampil di Desktop */}
        <div
          className={`${
            showFiltersMobile ? "grid" : "hidden sm:grid"
          } grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100`}
        >
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Program
            </label>
            <select
              value={programId}
              onChange={(e) => handleProgramChange(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-emerald-500 focus:outline-none"
            >
              <option value="">Semua Program</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.namaIndo}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Kelas
            </label>
            <select
              value={kelasId}
              onChange={(e) => {
                setKelasId(e.target.value);
                setUsingAutoSchedule(false);
                setShowFiltersMobile(false);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-emerald-500 focus:outline-none"
            >
              <option value="">— Pilih Kelas —</option>
              {filteredKelasList.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nama} ({k.program.namaIndo})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Sesi Jam Masuk
            </label>
            <select
              value={sesiId}
              onChange={(e) => {
                setSesiId(e.target.value);
                setUsingAutoSchedule(false);
                setShowFiltersMobile(false);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-emerald-500 focus:outline-none"
            >
              <option value="">— Pilih Sesi —</option>
              {sesiList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nama} ({s.jamMulai}–{s.jamSelesai})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Tanggal {hari ? `(${hari})` : ""}
            </label>
            <input
              type="date"
              value={tanggal}
              onChange={(e) => setTanggal(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Ringkasan Angka Compact (1 baris rapi di Mobile) */}
      <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5 text-center">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 py-1.5 px-1">
          <div className="text-[10px] font-bold text-emerald-700">Hadir</div>
          <div className="text-base sm:text-lg font-black text-emerald-700 leading-tight">
            {summary.hadir}
          </div>
        </div>
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 py-1.5 px-1">
          <div className="text-[10px] font-bold text-indigo-700">Izin</div>
          <div className="text-base sm:text-lg font-black text-indigo-700 leading-tight">
            {summary.izin}
          </div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 py-1.5 px-1">
          <div className="text-[10px] font-bold text-amber-700">Sakit</div>
          <div className="text-base sm:text-lg font-black text-amber-700 leading-tight">
            {summary.sakit}
          </div>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50/70 py-1.5 px-1">
          <div className="text-[10px] font-bold text-rose-700">Alpha</div>
          <div className="text-base sm:text-lg font-black text-rose-700 leading-tight">
            {summary.alpha}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white py-1.5 px-1">
          <div className="text-[10px] font-bold text-slate-500">Belum</div>
          <div className="text-base sm:text-lg font-black text-slate-700 leading-tight">
            {summary.belum}
          </div>
        </div>
      </div>

      {/* Main Santri List Card — Persis Referensi SIAKAD Absen Kelas */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        {/* Header Kelas + Search & Quick Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-slate-50/80 px-3.5 sm:px-5 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-5 w-1.5 rounded-full bg-emerald-600 shrink-0" />
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold text-slate-900">
                {selectedKelas ? selectedKelas.nama : "Daftar Santri"}{" "}
                <span className="font-semibold text-slate-500">
                  ({summary.total})
                </span>
              </div>
              {jadwalInfo.length > 0 && (
                <div className="truncate text-[11px] text-slate-500">
                  Pengajar: {jadwalInfo.map((j) => j.pengajarNama).join(", ")}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
            <div className="relative flex-1 sm:flex-none">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama..."
                className="w-full sm:w-40 rounded-xl border border-slate-300 bg-white pl-8 pr-2.5 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
              />
            </div>
            {canAbsensi && santriRows.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={markAllHadir}
                  className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 cursor-pointer shrink-0"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Hadir Semua
                </button>
                <button
                  type="button"
                  onClick={resetAllStatuses}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
                  title="Reset semua pilihan"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Body */}
        {loading ? (
          <div className="py-12 text-center text-xs text-slate-400">
            Memuat daftar santri...
          </div>
        ) : !kelasId || !sesiId ? (
          <div className="py-12 text-center text-xs text-slate-500 px-4">
            <CalendarDays className="mx-auto mb-2 h-8 w-8 text-slate-300" />
            Pilih Kelas dan Sesi terlebih dahulu.
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            {santriRows.length === 0
              ? "Belum ada santri di kelas ini."
              : "Tidak ada santri yang cocok dengan pencarian."}
          </div>
        ) : (
          <>
            {/* DESKTOP TABLE (Persis tabel SIAKAD /admin/absensi/kelas) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left">
                <thead className="bg-white text-[11px] font-bold uppercase tracking-[0.15em] text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 text-center w-14">#</th>
                    <th className="px-5 py-3">Santri</th>
                    <th className="px-5 py-3 min-w-[290px]">Status Kehadiran</th>
                    <th className="px-5 py-3">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm bg-white">
                  {visibleRows.map((row, idx) => (
                    <tr
                      key={row.santriId}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="px-4 py-3.5 text-center font-bold text-slate-400 text-xs">
                        {idx + 1}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="font-bold text-slate-900">{row.nama}</div>
                        <div className="mt-1 flex items-center gap-1.5">
                          <span
                            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold ${
                              row.gender === "BANAT"
                                ? "bg-rose-50 text-rose-700"
                                : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {row.gender}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex gap-2">
                          {STATUS_BUTTONS.map((btn) => {
                            const active = row.status === btn.value;
                            return (
                              <button
                                key={btn.value}
                                type="button"
                                disabled={!canAbsensi}
                                onClick={() =>
                                  toggleSantriStatus(row.santriId, btn.value)
                                }
                                className={`rounded-full px-3 py-1.5 text-xs font-bold transition-all cursor-pointer disabled:opacity-50 ${
                                  active
                                    ? btn.activeClass
                                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                                }`}
                              >
                                {btn.label}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <input
                          type="text"
                          value={row.keterangan}
                          disabled={!canAbsensi}
                          onChange={(e) =>
                            updateSantriKeterangan(row.santriId, e.target.value)
                          }
                          placeholder="Catatan..."
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-emerald-500"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* MOBILE LIST (Rapi baris ke bawah, tombol HADIR/IZIN/SAKIT/ALPHA menyamping) */}
            <div className="md:hidden divide-y divide-slate-100">
              {visibleRows.map((row, idx) => {
                const noteOpen =
                  expandedNoteIds.has(row.santriId) ||
                  (row.status !== null && row.status !== "HADIR");
                return (
                  <div
                    key={row.santriId}
                    className={`px-3.5 py-3 space-y-2 transition-colors ${
                      row.status === "HADIR"
                        ? "bg-emerald-50/20"
                        : row.status === "IZIN"
                          ? "bg-indigo-50/25"
                          : row.status === "SAKIT"
                            ? "bg-amber-50/25"
                            : row.status === "ALPHA"
                              ? "bg-rose-50/25"
                              : "bg-white"
                    }`}
                  >
                    {/* Baris 1: Nomor + Nama Santri + tombol catatan */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-extrabold text-slate-400 w-5 shrink-0">
                          {idx + 1}.
                        </span>
                        <span className="truncate text-sm font-bold text-slate-900">
                          {row.nama}
                        </span>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold ${
                            row.gender === "BANAT"
                              ? "bg-rose-50 text-rose-700"
                              : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {row.gender}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleNoteOpen(row.santriId)}
                        className={`rounded-lg p-1.5 transition cursor-pointer ${
                          row.keterangan.trim()
                            ? "text-emerald-600 bg-emerald-50"
                            : "text-slate-400 hover:bg-slate-100"
                        }`}
                        title="Tambah catatan"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Baris 2: 4 Tombol Status Menyamping Rapi (default tidak tertekan) */}
                    <div className="grid grid-cols-4 gap-1.5">
                      {STATUS_BUTTONS.map((btn) => {
                        const active = row.status === btn.value;
                        return (
                          <button
                            key={btn.value}
                            type="button"
                            disabled={!canAbsensi}
                            onClick={() =>
                              toggleSantriStatus(row.santriId, btn.value)
                            }
                            className={`rounded-full py-2 text-[11px] font-extrabold tracking-wide transition-all cursor-pointer active:scale-95 disabled:opacity-50 ${
                              active
                                ? btn.activeClass
                                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                            }`}
                          >
                            {btn.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* Catatan opsional */}
                    {noteOpen && (
                      <input
                        type="text"
                        value={row.keterangan}
                        disabled={!canAbsensi}
                        onChange={(e) =>
                          updateSantriKeterangan(row.santriId, e.target.value)
                        }
                        placeholder="Catatan santri (opsional)..."
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-emerald-500"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Footer Catatan Sesi */}
        {santriRows.length > 0 && (
          <div className="border-t border-slate-200 bg-slate-50/80 px-3.5 sm:px-5 py-3.5">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Catatan Sesi (opsional)
            </label>
            <input
              value={catatan}
              disabled={!canAbsensi}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="mis. Materi selesai Bab 2..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* Tombol Melayang (Floating Save Button) — Muncul otomatis saat ada perubahan! */}
      {canAbsensi && hasChanges && santriRows.length > 0 && (
        <div className="fixed bottom-5 right-4 sm:bottom-6 sm:right-6 z-40">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-2 rounded-full bg-emerald-600 px-5 py-3.5 text-xs sm:text-sm font-extrabold text-white shadow-xl shadow-emerald-600/30 ring-4 ring-white hover:bg-emerald-700 active:scale-95 transition disabled:opacity-60 cursor-pointer"
          >
            <Save className="h-4 w-4" />
            <span>
              {saving
                ? "Menyimpan..."
                : `Simpan Perubahan (${summary.total - summary.belum}/${summary.total})`}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
