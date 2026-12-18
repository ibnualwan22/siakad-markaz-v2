"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import * as XLSX from "xlsx";
import {
  Save,
  Trophy,
  BookOpenCheck,
  Sparkles,
  Plus,
  Download,
  Search,
  AlertCircle,
  Info,
  Settings2,
} from "lucide-react";
import { useRoadshow } from "@/components/roadshow/roadshow-context";

type MapelItem = {
  id: string;
  namaIndo: string;
  namaArab: string;
  hasHarian: boolean;
};

type ProgramOpt = {
  id: string;
  namaIndo: string;
  namaArab: string;
  kkm: number;
  mapelList: MapelItem[];
};

type KelasOpt = {
  id: string;
  nama: string;
  programId: string;
  program: { id: string; namaIndo: string; namaArab?: string; kkm?: number };
};

type NilaiMapelComputed = {
  mapelId: string;
  nama_indo: string;
  nama_arab: string;
  hasHarian: boolean;
  usbuScores: Record<number, number | null>;
  usbuAvg: number | null;
  harianAvg: number | null;
  harianCount: number;
  skor: number | null;
  rumus: "AKUMULASI_50_50" | "USBU_ONLY" | "HARIAN_ONLY" | "EMPTY";
};

type NilaiRow = {
  santriId: string;
  nama: string;
  gender: string;
  kelasId: string | null;
  kelasNama: string;
  programId: string | null;
  programNama: string;
  kkm: number;
  statusSyahadah: string;
  average: number;
  averagePredikat: { indo: string; arab: string };
  filledCount: number;
  totalMapel: number;
  nilaiRows: NilaiMapelComputed[];
  rank?: number;
};

type HarianRow = {
  santriId: string;
  nama: string;
  gender: string;
  kelasId: string | null;
  kelasNama: string;
  programNama: string;
  scores: Record<string, number>;
  filledDays: number;
  average: number | null;
};

const HARI_SHORT = ["Ahd", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

function formatShortDate(iso: string): { dayLabel: string; dm: string } {
  const parts = iso.split("-").map(Number);
  if (parts.length !== 3) return { dayLabel: "", dm: iso };
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return {
    dayLabel: HARI_SHORT[d.getUTCDay()] ?? "",
    dm: `${String(parts[2]).padStart(2, "0")}/${String(parts[1]).padStart(2, "0")}`,
  };
}

export default function RoadshowNilaiPage() {
  const { activeEventId, activeEvent, canNilai, canEdit, refreshEvents } = useRoadshow();

  const [tab, setTab] = useState<"input" | "harian" | "ranking">("input");
  const [programs, setPrograms] = useState<ProgramOpt[]>([]);
  const [kelasList, setKelasList] = useState<KelasOpt[]>([]);
  const [selectedKelasId, setSelectedKelasId] = useState("");
  const [selectedProgramRank, setSelectedProgramRank] = useState("");
  const [jumlahUsbu, setJumlahUsbu] = useState(3);

  // Master Sheet Nilai Usbu'i state
  const [rows, setRows] = useState<NilaiRow[]>([]);
  const [ranking, setRanking] = useState<NilaiRow[]>([]);
  const [searchSantri, setSearchSantri] = useState("");
  // key = `${santriId}__${mapelId}__${usbu}`
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [dirtyKeys, setDirtyKeys] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Dynamic Nilai Harian state
  const [harianMapels, setHarianMapels] = useState<MapelItem[]>([]);
  const [allProgramMapels, setAllProgramMapels] = useState<MapelItem[]>([]);
  const [selectedHarianMapelId, setSelectedHarianMapelId] = useState("");
  const [showManageHarian, setShowManageHarian] = useState(false);
  const [harianDates, setHarianDates] = useState<string[]>([]);
  const [customDate, setCustomDate] = useState("");
  const [harianRows, setHarianRows] = useState<HarianRow[]>([]);
  // key = `${santriId}__${tanggal}`
  const [harianDrafts, setHarianDrafts] = useState<Record<string, string>>({});
  const [harianDirtyKeys, setHarianDirtyKeys] = useState<Set<string>>(new Set());
  const [loadingHarian, setLoadingHarian] = useState(false);
  const [savingHarian, setSavingHarian] = useState(false);

  const loadNilaiData = useCallback(async () => {
    if (!activeEventId) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ eventId: activeEventId });
      if (tab === "input" && selectedKelasId) qs.set("kelasId", selectedKelasId);
      if (tab === "ranking" && selectedProgramRank) qs.set("programId", selectedProgramRank);

      const res = await fetch(`/api/roadshow/nilai?${qs.toString()}`);
      if (!res.ok) return;
      const data = await res.json();
      setJumlahUsbu(data.event?.jumlahUsbu ?? 3);
      const progs: ProgramOpt[] = data.programs ?? [];
      const kls: KelasOpt[] = data.kelasList ?? [];
      setPrograms(progs);
      setKelasList(kls);

      let effKelasId = selectedKelasId;
      if (!effKelasId && kls.length > 0) {
        effKelasId = kls[0].id;
        setSelectedKelasId(effKelasId);
      }

      const loadedRows: NilaiRow[] = data.rows ?? [];
      setRows(loadedRows);
      setRanking(data.ranking ?? []);

      const nextDrafts: Record<string, string> = {};
      for (const r of loadedRows) {
        for (const nr of r.nilaiRows) {
          for (let u = 1; u <= (data.event?.jumlahUsbu ?? 3); u++) {
            const v = nr.usbuScores[u];
            nextDrafts[`${r.santriId}__${nr.mapelId}__${u}`] =
              v !== null && v !== undefined ? String(v) : "";
          }
        }
      }
      setDrafts(nextDrafts);
      setDirtyKeys(new Set());
    } finally {
      setLoading(false);
    }
  }, [activeEventId, selectedKelasId, selectedProgramRank, tab]);

  const loadHarianData = useCallback(async () => {
    if (!activeEventId) return;
    setLoadingHarian(true);
    try {
      const qs = new URLSearchParams({ eventId: activeEventId });
      if (selectedKelasId) qs.set("kelasId", selectedKelasId);
      if (selectedHarianMapelId) qs.set("mapelId", selectedHarianMapelId);

      const res = await fetch(`/api/roadshow/nilai-harian?${qs.toString()}`);
      if (!res.ok) return;
      const data = await res.json();
      const loadedDates: string[] = data.dates ?? [];
      const loadedRows: HarianRow[] = data.rows ?? [];
      setAllProgramMapels(data.allProgramMapels ?? []);
      setHarianMapels(data.harianMapels ?? []);
      if (data.activeMapelId && data.activeMapelId !== selectedHarianMapelId) {
        setSelectedHarianMapelId(data.activeMapelId);
      } else if (!data.activeMapelId) {
        setSelectedHarianMapelId("");
      }
      setHarianDates(loadedDates);
      setHarianRows(loadedRows);

      const nextDrafts: Record<string, string> = {};
      for (const r of loadedRows) {
        for (const d of loadedDates) {
          const val = r.scores[d];
          nextDrafts[`${r.santriId}__${d}`] =
            val !== undefined && val !== null ? String(val) : "";
        }
      }
      setHarianDrafts(nextDrafts);
      setHarianDirtyKeys(new Set());
    } finally {
      setLoadingHarian(false);
    }
  }, [activeEventId, selectedKelasId, selectedHarianMapelId]);

  useEffect(() => {
    if (tab === "harian") {
      void loadHarianData();
    } else {
      void loadNilaiData();
    }
  }, [tab, loadNilaiData, loadHarianData]);

  useEffect(() => {
    if (kelasList.length === 0 && activeEventId && tab === "harian") {
      void loadNilaiData();
    }
  }, [kelasList.length, activeEventId, tab, loadNilaiData]);

  const kelasByProgram = useMemo(() => {
    const groups = new Map<string, { programName: string; items: KelasOpt[] }>();
    for (const k of kelasList) {
      const pid = k.program.id;
      let g = groups.get(pid);
      if (!g) {
        g = { programName: k.program.namaIndo, items: [] };
        groups.set(pid, g);
      }
      g.items.push(k);
    }
    return Array.from(groups.entries());
  }, [kelasList]);

  const activeKelas = useMemo(
    () => kelasList.find((k) => k.id === selectedKelasId) ?? null,
    [kelasList, selectedKelasId]
  );

  const activeProgram = useMemo(
    () => programs.find((p) => p.id === activeKelas?.program.id) ?? null,
    [programs, activeKelas]
  );

  const activeMapels = useMemo(() => activeProgram?.mapelList ?? [], [activeProgram]);
  const hasAnyHarianMapel = useMemo(
    () => activeMapels.some((m) => m.hasHarian),
    [activeMapels]
  );

  const usbuNums = useMemo(
    () => Array.from({ length: jumlahUsbu }, (_, i) => i + 1),
    [jumlahUsbu]
  );

  const filteredRows = useMemo(() => {
    const q = searchSantri.trim().toLowerCase();
    return rows.filter((r) => {
      if (selectedKelasId && r.kelasId !== selectedKelasId) return false;
      if (!q) return true;
      return r.nama.toLowerCase().includes(q);
    });
  }, [rows, selectedKelasId, searchSantri]);

  const filteredHarianRows = useMemo(() => {
    const q = searchSantri.trim().toLowerCase();
    return harianRows.filter((r) => {
      if (selectedKelasId && r.kelasId !== selectedKelasId) return false;
      if (!q) return true;
      return r.nama.toLowerCase().includes(q);
    });
  }, [harianRows, selectedKelasId, searchSantri]);

  const dirtySantriIds = useMemo(() => {
    const s = new Set<string>();
    for (const k of dirtyKeys) {
      const [sid] = k.split("__");
      if (sid) s.add(sid);
    }
    return s;
  }, [dirtyKeys]);

  const harianDirtySantriIds = useMemo(() => {
    const s = new Set<string>();
    for (const k of harianDirtyKeys) {
      const [sid] = k.split("__");
      if (sid) s.add(sid);
    }
    return s;
  }, [harianDirtyKeys]);

  function handleDraftChange(santriId: string, mapelId: string, usbu: number, value: string) {
    const key = `${santriId}__${mapelId}__${usbu}`;
    setDrafts((prev) => ({ ...prev, [key]: value }));
    setDirtyKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }

  function handleHarianDraftChange(santriId: string, tanggal: string, value: string) {
    const key = `${santriId}__${tanggal}`;
    setHarianDrafts((prev) => ({ ...prev, [key]: value }));
    setHarianDirtyKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }

  async function handleToggleMapelHarian(m: MapelItem) {
    const res = await fetch("/api/roadshow/programs", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "mapel",
        id: m.id,
        hasHarian: !m.hasHarian,
      }),
    });
    if (!res.ok) {
      toast.error("Gagal mengubah pengaturan nilai harian mapel");
      return;
    }
    toast.success(
      !m.hasHarian
        ? `"${m.namaIndo}" ditambahkan ke Nilai Harian (akumulasi 50:50)`
        : `"${m.namaIndo}" dinonaktifkan dari Nilai Harian`
    );
    await Promise.all([loadHarianData(), loadNilaiData()]);
  }

  async function handleChangeUsbu(nextUsbu: number) {
    if (!activeEventId || !canEdit || nextUsbu === jumlahUsbu) return;
    const res = await fetch("/api/roadshow/events", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: activeEventId, jumlahUsbu: nextUsbu }),
    });
    if (!res.ok) {
      toast.error("Gagal mengubah jumlah Usbu'");
      return;
    }
    toast.success(`Jumlah Usbu' diatur ke ${nextUsbu} Usbu'`);
    setJumlahUsbu(nextUsbu);
    await Promise.all([loadNilaiData(), refreshEvents()]);
  }

  async function handleSaveNilai() {
    if (!activeEventId || dirtyKeys.size === 0) return;
    const entries: Array<{
      santriId: string;
      mapelId: string;
      usbu: number;
      skor: number | null | "";
    }> = [];

    for (const key of dirtyKeys) {
      const [santriId, mapelId, uStr] = key.split("__");
      const raw = (drafts[key] ?? "").trim();
      entries.push({
        santriId,
        mapelId,
        usbu: Number(uStr),
        skor: raw === "" ? null : Number(raw),
      });
    }

    setSaving(true);
    try {
      const res = await fetch("/api/roadshow/nilai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: activeEventId, entries }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Gagal menyimpan nilai");
        return;
      }
      toast.success(`${entries.length} perubahan nilai berhasil disimpan`);
      await loadNilaiData();
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveHarian() {
    if (!activeEventId || !selectedHarianMapelId || harianDirtyKeys.size === 0) return;
    const entries: Array<{
      santriId: string;
      tanggal: string;
      skor: number | null | "";
    }> = [];

    for (const key of harianDirtyKeys) {
      const [santriId, tanggal] = key.split("__");
      const raw = (harianDrafts[key] ?? "").trim();
      entries.push({
        santriId,
        tanggal,
        skor: raw === "" ? null : Number(raw),
      });
    }

    setSavingHarian(true);
    try {
      const res = await fetch("/api/roadshow/nilai-harian", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: activeEventId,
          mapelId: selectedHarianMapelId,
          entries,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Gagal menyimpan nilai harian");
        return;
      }
      toast.success(`Nilai harian (${entries.length} perubahan) tersimpan`);
      await loadHarianData();
    } finally {
      setSavingHarian(false);
    }
  }

  function handleAddHarianDate() {
    if (!customDate) {
      toast.error("Pilih tanggal terlebih dahulu");
      return;
    }
    if (harianDates.includes(customDate)) {
      toast.error("Tanggal tersebut sudah ada di tabel");
      return;
    }
    setHarianDates((prev) => [...prev, customDate].sort());
    setCustomDate("");
    toast.success(`Kolom tanggal ${customDate} ditambahkan`);
  }

  function handleExportHarianExcel() {
    const mapelObj = harianMapels.find((m) => m.id === selectedHarianMapelId);
    const header = [
      "No",
      "Nama Santri",
      "Kelas",
      ...harianDates,
      "Hari Terisi",
      "Rata-rata Harian (Bobot 50%)",
    ];
    const body = filteredHarianRows.map((r, idx) => {
      const vals: number[] = [];
      const cells = harianDates.map((d) => {
        const raw = (harianDrafts[`${r.santriId}__${d}`] ?? "").trim();
        const num = raw !== "" ? Number(raw) : NaN;
        if (Number.isFinite(num)) {
          vals.push(num);
          return num;
        }
        return "";
      });
      const avg =
        vals.length > 0
          ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100
          : "";
      return [idx + 1, r.nama, r.kelasNama, ...cells, vals.length, avg];
    });
    const ws = XLSX.utils.aoa_to_sheet([header, ...body]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Nilai Harian");
    const safeName = `${mapelObj?.namaIndo || "harian"}-${activeKelas?.nama || "kelas"}`
      .replace(/[^a-zA-Z0-9-_ ]/g, "")
      .trim();
    XLSX.writeFile(wb, `nilai-harian-${safeName}.xlsx`);
  }

  function handleExportRankingExcel() {
    const header = [
      "Peringkat",
      "Nama Santri",
      "Kelas",
      "Program",
      "Mapel Terisi",
      "Rata-rata Akhir (Akumulasi)",
      "Predikat",
    ];
    const body = ranking.map((r) => [
      r.rank ?? "",
      r.nama,
      r.kelasNama,
      r.programNama,
      `${r.filledCount}/${r.totalMapel}`,
      r.average.toFixed(2),
      r.averagePredikat.indo,
    ]);
    const ws = XLSX.utils.aoa_to_sheet([header, ...body]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Peringkat");
    XLSX.writeFile(wb, `peringkat-roadshow-${activeEvent?.nama || "export"}.xlsx`);
  }

  // Live calculation per santri (termasuk akumulasi 50% Harian + 50% Usbu'i)
  function computeLiveRowStats(r: NilaiRow) {
    const mapelLookup = new Map(r.nilaiRows.map((nr) => [nr.mapelId, nr]));
    const perMapel: Record<
      string,
      {
        harianAvg: number | null;
        usbuAvg: number | null;
        finalSkor: number | null;
        rumus: "AKUMULASI_50_50" | "USBU_ONLY" | "HARIAN_ONLY" | "EMPTY";
      }
    > = {};
    const validFinals: number[] = [];

    for (const m of activeMapels) {
      const vals: number[] = [];
      for (const u of usbuNums) {
        const raw = (drafts[`${r.santriId}__${m.id}__${u}`] ?? "").trim();
        if (raw !== "") {
          const num = Number(raw);
          if (Number.isFinite(num)) vals.push(num);
        }
      }
      const usbuAvg =
        vals.length > 0
          ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100
          : null;

      const serverRow = mapelLookup.get(m.id);
      const harianAvg = m.hasHarian ? serverRow?.harianAvg ?? null : null;

      let finalSkor: number | null = usbuAvg;
      let rumus: "AKUMULASI_50_50" | "USBU_ONLY" | "HARIAN_ONLY" | "EMPTY" =
        usbuAvg !== null ? "USBU_ONLY" : "EMPTY";

      if (m.hasHarian) {
        if (harianAvg !== null && usbuAvg !== null) {
          finalSkor = Math.round((harianAvg * 0.5 + usbuAvg * 0.5) * 100) / 100;
          rumus = "AKUMULASI_50_50";
        } else if (usbuAvg !== null) {
          finalSkor = usbuAvg;
          rumus = "USBU_ONLY";
        } else if (harianAvg !== null) {
          finalSkor = harianAvg;
          rumus = "HARIAN_ONLY";
        } else {
          finalSkor = null;
          rumus = "EMPTY";
        }
      }

      perMapel[m.id] = { harianAvg, usbuAvg, finalSkor, rumus };
      if (finalSkor !== null) validFinals.push(finalSkor);
    }

    const overallAvg =
      validFinals.length > 0
        ? Math.round(
            (validFinals.reduce((a, b) => a + b, 0) / validFinals.length) * 100
          ) / 100
        : null;
    const kkm = activeProgram?.kkm ?? r.kkm ?? 60;
    const hasMapelBelowKkm = validFinals.some((v) => v < kkm);
    const status =
      overallAvg === null
        ? null
        : hasMapelBelowKkm || overallAvg < kkm
          ? "MUSYAROKAH"
          : "LULUS";

    return { perMapel, overallAvg, status, kkm };
  }

  if (!activeEvent) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Pilih kegiatan Roadshow terlebih dahulu.
      </div>
    );
  }

  const activeHarianMapel = harianMapels.find((m) => m.id === selectedHarianMapelId) ?? null;

  return (
    <div className="space-y-5 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            Input Nilai Per Kelas &amp; Nilai Harian
          </h1>
          <p className="text-sm text-slate-500">
            Master Sheet Usbu&apos;i dan nilai harian dinamis (bobot{" "}
            <strong>50% Harian + 50% Usbu&apos;i</strong>) untuk{" "}
            <strong>{activeEvent.nama}</strong>.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 shadow-xs">
          <span className="text-xs font-bold text-slate-600">Skema Usbu&apos;:</span>
          {[1, 2, 3].map((u) => (
            <button
              key={u}
              type="button"
              disabled={!canEdit}
              onClick={() => void handleChangeUsbu(u)}
              className={`rounded-lg px-2.5 py-1 text-xs font-extrabold transition cursor-pointer disabled:cursor-not-allowed ${
                jumlahUsbu === u
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {u} Usbu&apos;
            </button>
          ))}
        </div>
      </div>

      {/* Mode Tabs + Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setTab("input")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
              tab === "input"
                ? "bg-emerald-600 text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <BookOpenCheck className="h-3.5 w-3.5" />
            Input Nilai Per Kelas
          </button>
          <button
            type="button"
            onClick={() => setTab("harian")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
              tab === "harian"
                ? "bg-indigo-600 text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Nilai Harian (Dinamis)
          </button>
          <button
            type="button"
            onClick={() => setTab("ranking")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
              tab === "ranking"
                ? "bg-amber-500 text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <Trophy className="h-3.5 w-3.5" />
            Peringkat Santri
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab !== "ranking" ? (
            <>
              <select
                value={selectedKelasId}
                onChange={(e) => {
                  if (
                    (tab === "input" && dirtyKeys.size > 0) ||
                    (tab === "harian" && harianDirtyKeys.size > 0)
                  ) {
                    if (!confirm("Ada perubahan yang belum disimpan. Pindah kelas?")) {
                      return;
                    }
                  }
                  setSelectedKelasId(e.target.value);
                  setSelectedHarianMapelId("");
                }}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 focus:border-emerald-500 focus:outline-none min-w-[200px]"
              >
                {kelasList.length === 0 ? (
                  <option value="">— Belum ada kelas —</option>
                ) : (
                  kelasByProgram.map(([pid, group]) => (
                    <optgroup key={pid} label={group.programName}>
                      {group.items.map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.nama}
                        </option>
                      ))}
                    </optgroup>
                  ))
                )}
              </select>

              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={searchSantri}
                  onChange={(e) => setSearchSantri(e.target.value)}
                  placeholder="Cari santri..."
                  className="w-40 rounded-xl border border-slate-300 bg-white pl-8 pr-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </>
          ) : (
            <>
              <select
                value={selectedProgramRank}
                onChange={(e) => setSelectedProgramRank(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
              >
                <option value="">Semua Program</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.namaIndo}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleExportRankingExcel}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Export Excel
              </button>
            </>
          )}
        </div>
      </div>

      {/* TAB 1: INPUT NILAI PER KELAS (SIAKAD MASTER SHEET + KETERANGAN AKUMULASI 50:50) */}
      {tab === "input" && (
        <div className="space-y-3">
          {/* Keterangan Akumulasi 50% Harian + 50% Usbu'i agar pengajar langsung paham */}
          {hasAnyHarianMapel && (
            <div className="flex items-start gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs text-indigo-950">
              <Info className="h-4 w-4 shrink-0 text-indigo-600 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-extrabold">
                  Keterangan Rumus Akumulasi Nilai (50% Harian + 50% Usbu&apos;i)
                </div>
                <p className="text-indigo-900/85 leading-relaxed">
                  Mapel bertanda{" "}
                  <span className="inline-flex rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    50% Harian + 50% Usbu&apos;i
                  </span>{" "}
                  otomatis menghitung <strong>Nilai Akhir = (50% Rata² Nilai Harian) + (50% Rata² Nilai Usbu&apos;i)</strong>.
                  Kolom <strong>Rata² Akhir</strong> di sisi kanan adalah hasil akumulasi
                  tersebut dan <strong>nilai akumulasi inilah yang tampil di Peringkat &amp; Syahadah</strong>.
                </p>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            {/* Toolbar Master Sheet */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-extrabold text-slate-900">
                  {activeKelas
                    ? `Master Sheet: ${activeKelas.nama} (${activeKelas.program.namaIndo})`
                    : "Pilih Kelas"}
                </span>
                {activeProgram && (
                  <span className="rounded-full bg-white border border-slate-200 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
                    KKM {activeProgram.kkm} • {activeMapels.length} Mapel • {jumlahUsbu} Usbu&apos;
                  </span>
                )}
                {dirtyKeys.size > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                    <AlertCircle className="h-3 w-3" />
                    {dirtyKeys.size} sel belum disimpan
                  </span>
                )}
              </div>

              {canNilai && (
                <button
                  type="button"
                  disabled={saving || dirtyKeys.size === 0}
                  onClick={() => void handleSaveNilai()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
                >
                  <Save className="h-4 w-4" />
                  {saving
                    ? "Menyimpan..."
                    : `Simpan Semua Perubahan${dirtyKeys.size > 0 ? ` (${dirtyKeys.size})` : ""}`}
                </button>
              )}
            </div>

            {loading ? (
              <div className="py-14 text-center text-xs text-slate-400">
                Memuat Master Sheet nilai kelas...
              </div>
            ) : !activeKelas ? (
              <div className="py-14 text-center text-xs text-slate-500">
                Buat Program, Mapel, dan Kelas terlebih dahulu di menu Program &amp; Kelas.
              </div>
            ) : activeMapels.length === 0 ? (
              <div className="py-14 text-center text-xs text-slate-500">
                Program <strong>{activeKelas.program.namaIndo}</strong> belum memiliki
                mata pelajaran.
              </div>
            ) : filteredRows.length === 0 ? (
              <div className="py-14 text-center text-xs text-slate-400">
                Belum ada santri di kelas ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-100/90 text-slate-700">
                      <th
                        rowSpan={2}
                        className="sticky left-0 z-20 w-11 min-w-[44px] border-r border-slate-200 bg-slate-100 px-2 py-2.5 text-center font-bold"
                      >
                        No
                      </th>
                      <th
                        rowSpan={2}
                        className="sticky left-11 z-20 min-w-[190px] max-w-[220px] border-r-2 border-slate-300 bg-slate-100 px-3 py-2.5 text-left font-extrabold text-slate-900"
                      >
                        Nama Peserta Didik
                      </th>
                      {activeMapels.map((m, mIdx) => (
                        <th
                          key={m.id}
                          colSpan={m.hasHarian ? jumlahUsbu + 2 : jumlahUsbu + 1}
                          className={`border-r border-slate-300 px-2 py-2 text-center font-extrabold ${
                            m.hasHarian
                              ? "bg-indigo-50/80 text-indigo-950"
                              : mIdx % 2 === 0
                                ? "bg-emerald-50/70 text-emerald-950"
                                : "bg-sky-50/70 text-sky-950"
                          }`}
                        >
                          <div className="truncate max-w-[240px] mx-auto">{m.namaIndo}</div>
                          {m.hasHarian ? (
                            <div className="mt-0.5 inline-flex rounded bg-indigo-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                              50% Harian + 50% Usbu&apos;i
                            </div>
                          ) : m.namaArab ? (
                            <div className="text-[10px] font-medium opacity-75" dir="rtl">
                              {m.namaArab}
                            </div>
                          ) : null}
                        </th>
                      ))}
                      <th
                        rowSpan={2}
                        className="min-w-[84px] border-r border-slate-200 bg-slate-100 px-2.5 py-2.5 text-center font-extrabold text-slate-900"
                      >
                        <div>Rata² Akhir</div>
                        {hasAnyHarianMapel && (
                          <div className="text-[9px] font-bold text-indigo-700">
                            (Akumulasi)
                          </div>
                        )}
                      </th>
                      <th
                        rowSpan={2}
                        className="min-w-[100px] bg-slate-100 px-2.5 py-2.5 text-center font-extrabold text-slate-900"
                      >
                        Status
                      </th>
                    </tr>

                    <tr className="border-b-2 border-slate-300 text-[11px] font-bold text-slate-600">
                      {activeMapels.map((m, mIdx) => {
                        const tint = m.hasHarian
                          ? "bg-indigo-50/40"
                          : mIdx % 2 === 0
                            ? "bg-emerald-50/40"
                            : "bg-sky-50/40";
                        return (
                          <React.Fragment key={m.id}>
                            {m.hasHarian && (
                              <th
                                className="border-r border-slate-200 bg-indigo-100/60 px-1.5 py-1.5 text-center w-16 min-w-[62px] text-indigo-900 font-extrabold"
                                title="Rata-rata nilai harian dari tab Nilai Harian (bobot 50%)"
                              >
                                Harian
                                <div className="text-[9px] font-semibold opacity-75">50%</div>
                              </th>
                            )}
                            {usbuNums.map((u) => (
                              <th
                                key={`${m.id}-u${u}`}
                                className={`border-r border-slate-200 px-1.5 py-1.5 text-center w-14 min-w-[56px] ${tint}`}
                              >
                                U{u}
                              </th>
                            ))}
                            <th
                              className={`border-r border-slate-300 px-1.5 py-1.5 text-center w-16 min-w-[60px] font-extrabold text-slate-800 ${tint}`}
                              title={
                                m.hasHarian
                                  ? "Nilai Akhir = 50% Harian + 50% Usbu'i (tampil di Syahadah)"
                                  : "Rata-rata Usbu'i"
                              }
                            >
                              {m.hasHarian ? (
                                <>
                                  Akhir
                                  <div className="text-[9px] font-bold text-indigo-700">
                                    50:50
                                  </div>
                                </>
                              ) : (
                                "Rata"
                              )}
                            </th>
                          </React.Fragment>
                        );
                      })}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-200">
                    {filteredRows.map((r, idx) => {
                      const isRowDirty = dirtySantriIds.has(r.santriId);
                      const { perMapel, overallAvg, status } = computeLiveRowStats(r);
                      const stickyBg = isRowDirty
                        ? "bg-amber-50"
                        : idx % 2 === 0
                          ? "bg-white"
                          : "bg-slate-50/60";

                      return (
                        <tr
                          key={r.santriId}
                          className={`transition-colors ${
                            isRowDirty
                              ? "bg-amber-50/40"
                              : idx % 2 === 0
                                ? "bg-white hover:bg-slate-50/70"
                                : "bg-slate-50/40 hover:bg-slate-100/60"
                          }`}
                        >
                          <td
                            className={`sticky left-0 z-10 border-r border-slate-200 px-2 py-2 text-center font-semibold text-slate-500 ${stickyBg}`}
                          >
                            {idx + 1}
                          </td>
                          <td
                            className={`sticky left-11 z-10 border-r-2 border-slate-300 px-3 py-2 font-bold text-slate-900 ${stickyBg}`}
                          >
                            <div className="truncate max-w-[200px]" title={r.nama}>
                              {r.nama}
                            </div>
                          </td>

                          {activeMapels.map((m) => {
                            const stat = perMapel[m.id];
                            const breakdownTitle =
                              m.hasHarian && stat
                                ? stat.rumus === "AKUMULASI_50_50"
                                  ? `Akumulasi: 50% Harian (${stat.harianAvg}) + 50% Usbu'i (${stat.usbuAvg}) = ${stat.finalSkor}`
                                  : stat.rumus === "HARIAN_ONLY"
                                    ? `Baru dari Harian (${stat.harianAvg}), menunggu nilai Usbu'i`
                                    : stat.rumus === "USBU_ONLY"
                                      ? `Baru dari Usbu'i (${stat.usbuAvg}), menunggu nilai Harian`
                                      : "Belum ada nilai"
                                : undefined;

                            return (
                              <React.Fragment key={`${r.santriId}-${m.id}`}>
                                {m.hasHarian && (
                                  <td
                                    className="border-r border-slate-200 bg-indigo-50/40 px-1.5 py-1.5 text-center font-mono font-bold text-indigo-800"
                                    title="Rata-rata Harian (input di tab Nilai Harian)"
                                  >
                                    {stat?.harianAvg !== null && stat?.harianAvg !== undefined
                                      ? stat.harianAvg.toFixed(1)
                                      : "-"}
                                  </td>
                                )}
                                {usbuNums.map((u) => {
                                  const key = `${r.santriId}__${m.id}__${u}`;
                                  const val = drafts[key] ?? "";
                                  const isDirty = dirtyKeys.has(key);
                                  return (
                                    <td
                                      key={key}
                                      className="border-r border-slate-100 px-1 py-1.5 text-center"
                                    >
                                      <input
                                        type="number"
                                        min={0}
                                        max={100}
                                        step="0.5"
                                        disabled={!canNilai}
                                        value={val}
                                        onWheel={(e) => e.currentTarget.blur()}
                                        onChange={(e) =>
                                          handleDraftChange(
                                            r.santriId,
                                            m.id,
                                            u,
                                            e.target.value
                                          )
                                        }
                                        placeholder="-"
                                        className={`w-13 rounded-lg border px-1 py-1 text-center font-mono text-xs font-semibold transition focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500/30 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${
                                          isDirty
                                            ? "border-amber-400 bg-amber-50 text-amber-950"
                                            : "border-slate-200 bg-white text-slate-800"
                                        }`}
                                      />
                                    </td>
                                  );
                                })}
                                <td
                                  className={`border-r border-slate-300 px-1.5 py-1.5 text-center font-mono font-extrabold ${
                                    stat?.finalSkor !== null &&
                                    stat?.finalSkor !== undefined &&
                                    stat.finalSkor < (activeProgram?.kkm ?? r.kkm ?? 60)
                                      ? "bg-rose-50 text-rose-700"
                                      : stat?.rumus === "AKUMULASI_50_50"
                                        ? "bg-indigo-100/50 text-indigo-950"
                                        : "bg-slate-50/70 text-slate-800"
                                  }`}
                                  title={breakdownTitle}
                                >
                                  <div>
                                    {stat?.finalSkor !== null && stat?.finalSkor !== undefined
                                      ? stat.finalSkor.toFixed(1)
                                      : "-"}
                                  </div>
                                  {m.hasHarian && stat?.rumus === "AKUMULASI_50_50" && (
                                    <div className="text-[9px] font-sans font-bold text-indigo-600">
                                      50:50
                                    </div>
                                  )}
                                </td>
                              </React.Fragment>
                            );
                          })}

                          <td className="border-r border-slate-200 bg-slate-50 px-2 py-2 text-center font-mono text-xs font-black text-slate-900">
                            {overallAvg !== null ? overallAvg.toFixed(2) : "-"}
                          </td>
                          <td className="px-2 py-2 text-center">
                            {status === "LULUS" ? (
                              <span className="inline-flex rounded-full bg-emerald-100 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-800">
                                LULUS
                              </span>
                            ) : status === "MUSYAROKAH" ? (
                              <span className="inline-flex rounded-full bg-amber-100 border border-amber-200 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-800">
                                MUSYAROKAH
                              </span>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {canNilai && filteredRows.length > 0 && activeMapels.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3">
                <div className="text-xs text-slate-500">
                  Gunakan <kbd className="rounded bg-white border border-slate-300 px-1.5 py-0.5 font-mono text-[10px]">Tab</kbd> untuk berpindah sel. Nilai akhir akumulasi otomatis muncul di Syahadah.
                </div>
                <button
                  type="button"
                  disabled={saving || dirtyKeys.size === 0}
                  onClick={() => void handleSaveNilai()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
                >
                  <Save className="h-4 w-4" />
                  {saving
                    ? "Menyimpan..."
                    : `Simpan Semua Perubahan${dirtyKeys.size > 0 ? ` (${dirtyKeys.size})` : ""}`}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: NILAI HARIAN DINAMIS PER MAPEL */}
      {tab === "harian" && (
        <div className="space-y-4">
          {/* Pilihan Mapel Harian + Pengaturan Dinamis Mapel */}
          <div className="rounded-2xl border border-indigo-200 bg-white p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-extrabold text-slate-900">
                  Pilih Mapel Nilai Harian — {activeKelas?.nama || "Pilih Kelas"}
                </div>
                <div className="text-xs text-slate-500">
                  Nilai rata-rata harian setiap mapel di sini otomatis diakumulasi{" "}
                  <strong>50% Harian + 50% Usbu&apos;i</strong> ke Nilai Akhir &amp; Syahadah.
                </div>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setShowManageHarian((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                    showManageHarian
                      ? "border-indigo-500 bg-indigo-50 text-indigo-800"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  {showManageHarian ? "Tutup Pengaturan Mapel" : "Atur Mapel Harian"}
                </button>
              )}
            </div>

            {/* Inline Toggle Mapel Harian */}
            {showManageHarian && canEdit && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 space-y-2">
                <div className="text-[11px] font-bold text-indigo-900">
                  Centang mapel pada program <strong>{activeKelas?.program.namaIndo}</strong> yang ingin dinilai secara harian (50% Harian + 50% Usbu&apos;i):
                </div>
                {allProgramMapels.length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada mapel di program ini.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {allProgramMapels.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => void handleToggleMapelHarian(m)}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                          m.hasHarian
                            ? "border-indigo-500 bg-indigo-600 text-white shadow-xs"
                            : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <span>{m.hasHarian ? "✓" : "+"}</span>
                        <span>{m.namaIndo}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Pill Selector Mapel Harian Aktif */}
            {harianMapels.length === 0 ? (
              <div className="rounded-xl border border-dashed border-indigo-300 bg-indigo-50/30 p-5 text-center text-xs text-slate-600 space-y-2">
                <p>
                  Belum ada mapel yang diaktifkan untuk <strong>Nilai Harian</strong>{" "}
                  pada program ini.
                </p>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setShowManageHarian(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-700 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Aktifkan Mapel Harian Sekarang
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {harianMapels.map((m) => {
                  const active = m.id === selectedHarianMapelId;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        if (harianDirtyKeys.size > 0) {
                          if (!confirm("Ada nilai harian belum disimpan. Ganti mapel?")) return;
                        }
                        setSelectedHarianMapelId(m.id);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                        active
                          ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-indigo-50 hover:text-indigo-800"
                      }`}
                    >
                      <span>{m.namaIndo}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] ${
                          active ? "bg-white/20 text-white" : "bg-indigo-100 text-indigo-700"
                        }`}
                      >
                        50:50
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Tabel Input Nilai Harian untuk Mapel Terpilih */}
          {activeHarianMapel && (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-indigo-50/50 px-4 py-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-extrabold text-indigo-950">
                    Nilai Harian: {activeHarianMapel.namaIndo}
                    {activeKelas ? ` — ${activeKelas.nama}` : ""}
                  </span>
                  <span className="rounded-full bg-white border border-indigo-200 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                    {harianDates.length} Hari • Bobot 50%
                  </span>
                  {harianDirtyKeys.size > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                      <AlertCircle className="h-3 w-3" />
                      {harianDirtyKeys.size} sel belum disimpan
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canNilai && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="date"
                        value={customDate}
                        onChange={(e) => setCustomDate(e.target.value)}
                        className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleAddHarianDate}
                        className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Tambah Tanggal
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleExportHarianExcel}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export Excel
                  </button>
                  {canNilai && (
                    <button
                      type="button"
                      disabled={savingHarian || harianDirtyKeys.size === 0}
                      onClick={() => void handleSaveHarian()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
                    >
                      <Save className="h-4 w-4" />
                      {savingHarian
                        ? "Menyimpan..."
                        : `Simpan Nilai Harian${harianDirtyKeys.size > 0 ? ` (${harianDirtyKeys.size})` : ""}`}
                    </button>
                  )}
                </div>
              </div>

              {loadingHarian ? (
                <div className="py-14 text-center text-xs text-slate-400">
                  Memuat nilai harian...
                </div>
              ) : filteredHarianRows.length === 0 ? (
                <div className="py-14 text-center text-xs text-slate-400">
                  Belum ada santri di kelas ini.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b-2 border-slate-300 bg-slate-100 text-slate-700">
                        <th className="sticky left-0 z-20 w-11 min-w-[44px] border-r border-slate-200 bg-slate-100 px-2 py-2.5 text-center font-bold">
                          No
                        </th>
                        <th className="sticky left-11 z-20 min-w-[190px] max-w-[220px] border-r-2 border-slate-300 bg-slate-100 px-3 py-2.5 text-left font-extrabold text-slate-900">
                          Nama Peserta Didik
                        </th>
                        {harianDates.map((d) => {
                          const fmt = formatShortDate(d);
                          return (
                            <th
                              key={d}
                              className="min-w-[66px] border-r border-slate-200 bg-indigo-50/40 px-1.5 py-2 text-center"
                              title={d}
                            >
                              <div className="text-[10px] font-bold uppercase text-indigo-600">
                                {fmt.dayLabel}
                              </div>
                              <div className="font-mono text-[11px] font-extrabold text-slate-800">
                                {fmt.dm}
                              </div>
                            </th>
                          );
                        })}
                        <th className="min-w-[70px] border-r border-slate-200 bg-slate-100 px-2 py-2.5 text-center font-bold">
                          Terisi
                        </th>
                        <th className="min-w-[84px] bg-slate-100 px-2.5 py-2.5 text-center font-extrabold text-indigo-900">
                          Rata² Harian
                          <div className="text-[9px] font-bold text-indigo-600">Bobot 50%</div>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredHarianRows.map((r, idx) => {
                        const isRowDirty = harianDirtySantriIds.has(r.santriId);
                        const stickyBg = isRowDirty
                          ? "bg-amber-50"
                          : idx % 2 === 0
                            ? "bg-white"
                            : "bg-slate-50/60";

                        const liveVals: number[] = [];
                        for (const d of harianDates) {
                          const raw = (harianDrafts[`${r.santriId}__${d}`] ?? "").trim();
                          if (raw !== "") {
                            const n = Number(raw);
                            if (Number.isFinite(n)) liveVals.push(n);
                          }
                        }
                        const liveAvg =
                          liveVals.length > 0
                            ? Math.round(
                                (liveVals.reduce((a, b) => a + b, 0) / liveVals.length) * 100
                              ) / 100
                            : null;

                        return (
                          <tr
                            key={r.santriId}
                            className={
                              isRowDirty
                                ? "bg-amber-50/40"
                                : idx % 2 === 0
                                  ? "bg-white hover:bg-slate-50/70"
                                  : "bg-slate-50/40 hover:bg-slate-100/60"
                            }
                          >
                            <td
                              className={`sticky left-0 z-10 border-r border-slate-200 px-2 py-2 text-center font-semibold text-slate-500 ${stickyBg}`}
                            >
                              {idx + 1}
                            </td>
                            <td
                              className={`sticky left-11 z-10 border-r-2 border-slate-300 px-3 py-2 font-bold text-slate-900 ${stickyBg}`}
                            >
                              <div className="truncate max-w-[200px]" title={r.nama}>
                                {r.nama}
                              </div>
                            </td>
                            {harianDates.map((d) => {
                              const key = `${r.santriId}__${d}`;
                              const val = harianDrafts[key] ?? "";
                              const isDirty = harianDirtyKeys.has(key);
                              return (
                                <td
                                  key={key}
                                  className="border-r border-slate-100 px-1 py-1.5 text-center"
                                >
                                  <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    step="0.5"
                                    disabled={!canNilai}
                                    value={val}
                                    onWheel={(e) => e.currentTarget.blur()}
                                    onChange={(e) =>
                                      handleHarianDraftChange(r.santriId, d, e.target.value)
                                    }
                                    placeholder="-"
                                    className={`w-14 rounded-lg border px-1 py-1 text-center font-mono text-xs font-semibold transition focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500/30 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${
                                      isDirty
                                        ? "border-amber-400 bg-amber-50 text-amber-950"
                                        : "border-slate-200 bg-white text-slate-800"
                                    }`}
                                  />
                                </td>
                              );
                            })}
                            <td className="border-r border-slate-200 bg-slate-50/60 px-2 py-2 text-center text-slate-600 font-semibold">
                              {liveVals.length}/{harianDates.length}
                            </td>
                            <td className="bg-indigo-50/40 px-2.5 py-2 text-center font-mono text-xs font-black text-indigo-900">
                              {liveAvg !== null ? liveAvg.toFixed(2) : "-"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {canNilai && filteredHarianRows.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3">
                  <div className="text-xs text-slate-500">
                    Setelah disimpan, rata-rata harian otomatis masuk sebagai <strong>50%</strong>{" "}
                    nilai akhir <strong>{activeHarianMapel.namaIndo}</strong> di tab Input Nilai Per Kelas &amp; Syahadah.
                  </div>
                  <button
                    type="button"
                    disabled={savingHarian || harianDirtyKeys.size === 0}
                    onClick={() => void handleSaveHarian()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
                  >
                    <Save className="h-4 w-4" />
                    {savingHarian
                      ? "Menyimpan..."
                      : `Simpan Nilai Harian${harianDirtyKeys.size > 0 ? ` (${harianDirtyKeys.size})` : ""}`}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PERINGKAT */}
      {tab === "ranking" && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
          <table className="w-full text-left text-xs min-w-[680px]">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-bold">Peringkat</th>
                <th className="px-4 py-3 font-bold">Nama Santri</th>
                <th className="px-4 py-3 font-bold">Kelas / Program</th>
                <th className="px-4 py-3 font-bold text-center">Mapel Terisi</th>
                <th className="px-4 py-3 font-bold text-right">Rata-rata Akhir</th>
                <th className="px-4 py-3 font-bold text-right">Predikat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    Memuat peringkat...
                  </td>
                </tr>
              ) : ranking.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    Belum ada nilai yang diinput.
                  </td>
                </tr>
              ) : (
                ranking.map((r) => (
                  <tr key={r.santriId} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-black ${
                          r.rank === 1
                            ? "bg-amber-400 text-amber-950"
                            : r.rank === 2
                              ? "bg-slate-300 text-slate-900"
                              : r.rank === 3
                                ? "bg-orange-200 text-orange-900"
                                : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {r.rank}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-900">{r.nama}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {r.kelasNama} • {r.programNama}
                    </td>
                    <td className="px-4 py-3 text-center text-slate-600">
                      {r.filledCount}/{r.totalMapel}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-extrabold text-emerald-700">
                      {r.average.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-700">
                      {r.averagePredikat.indo}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
