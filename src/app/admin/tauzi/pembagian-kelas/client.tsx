"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import toast from "react-hot-toast";
import * as XLSX from "xlsx";
import {
  Copy,
  FileSpreadsheet,
  LayoutGrid,
  Users,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  PowerOff,
  ChevronDown,
  ChevronUp,
  Search,
  RefreshCw,
  ArrowRight,
  SlidersHorizontal,
  X,
  Plus,
  Minus,
  Check,
  Layers,
} from "lucide-react";
import {
  type TauziSantriItem,
  type PlottedClassBucket,
  isBaninGender,
  isBanatGender,
  isSantriBaru,
  generateClassNames,
  distributeSantriEvenly,
  formatWaByProgram,
  formatWaHasilAkhirByKelas,
} from "@/lib/tauzi-plotting";

interface DufahItem {
  nama: string;
  akbarnasBulan: number;
}

interface SesiItem {
  id: string;
  nama: string;
  dufahNama: string;
  isActive: boolean;
}

interface KelasMeta {
  id: string;
  nama: string;
  isActive: boolean;
  is_akbarnas_b2: boolean;
}

interface ProgramMeta {
  id: string;
  nama_indo: string;
  nama_arab: string;
  kategori: string; // "REGULER" | "TURATS" | "HUFADZ"
  kelasList: KelasMeta[];
}

type LembagaFilter = "ALL" | "REGULER" | "TURATS" | "HUFADZ";

const LEMBAGA_LABELS: Record<LembagaFilter, { tab: string; waTitle: string; badge: string }> = {
  ALL: { tab: "Semua Lembaga", waTitle: "MARKAZ ARABIYAH", badge: "Semua" },
  REGULER: { tab: "Markaz Arabiyah", waTitle: "MARKAZ ARABIYAH", badge: "Arabiyah" },
  TURATS: { tab: "Markaz Turats", waTitle: "MARKAZ TURATS", badge: "Turats" },
  HUFADZ: { tab: "Markaz Hufadz", waTitle: "MARKAZ HUFADZ", badge: "Hufadz" },
};

async function copyTextToClipboard(text: string) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.left = "-9999px";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  document.execCommand("copy");
  document.body.removeChild(ta);
}

function getBucketShortLabel(kelasNama: string, idx: number, totalBuckets: number): string {
  if (totalBuckets === 1) return kelasNama;
  const parts = kelasNama.trim().split(/\s+/);
  const last = parts[parts.length - 1];
  if (last && last.length <= 2) return last;
  return String.fromCharCode(65 + idx);
}

export default function PembagianKelasTauziClient({
  canExecute,
}: {
  canExecute: boolean;
}) {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [dufahList, setDufahList] = useState<DufahItem[]>([]);
  const [sesiList, setSesiList] = useState<SesiItem[]>([]);
  const [selectedDufahNama, setSelectedDufahNama] = useState<string>("");
  const [selectedSesiTauziId, setSelectedSesiTauziId] = useState<string | null>(null);
  const [programs, setPrograms] = useState<ProgramMeta[]>([]);
  const [santriList, setSantriList] = useState<TauziSantriItem[]>([]);

  const [lembagaFilter, setLembagaFilter] = useState<LembagaFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [onlyBelumTauzi, setOnlyBelumTauzi] = useState(false);

  // Jumlah kelas per program yang diinput user: { [programId]: number }
  const [classCountByProgram, setClassCountByProgram] = useState<Record<string, number>>({});
  // Draft pembagian kelas yang sudah di-preview / diatur manual: { [programId]: PlottedClassBucket[] }
  const [draftBucketsByProgram, setDraftBucketsByProgram] = useState<
    Record<string, PlottedClassBucket[]>
  >({});

  // UI states
  const [expandedPrograms, setExpandedPrograms] = useState<Record<string, boolean>>({});
  const [previewProgramId, setPreviewProgramId] = useState<string | null>(null);
  const [previewBuckets, setPreviewBuckets] = useState<PlottedClassBucket[]>([]);
  const [executing, setExecuting] = useState(false);
  const [updatingSantriId, setUpdatingSantriId] = useState<string | null>(null);

  // Modal konfirmasi nonaktifkan semua kelas
  const [showDeactivateModal, setShowDeactivateModal] = useState(false);
  const [keepAkbarnasB2, setKeepAkbarnasB2] = useState(false);
  const [deactivatingAll, setDeactivatingAll] = useState(false);

  // Modal batch execute semua program
  const [showBatchModal, setShowBatchModal] = useState(false);

  // Modal preview teks WA (opsional jika ingin lihat sebelum/setelah copy)
  const [waPreviewModal, setWaPreviewModal] = useState<{
    title: string;
    subtitle: string;
    text: string;
  } | null>(null);

  const fetchData = useCallback(async (dufahParam?: string) => {
    setRefreshing(true);
    try {
      const qs = dufahParam ? `?dufahNama=${encodeURIComponent(dufahParam)}` : "";
      const res = await fetch(`/api/admin/tauzi/pembagian-kelas${qs}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Gagal memuat data pembagian kelas");
      }
      const data = await res.json();
      setDufahList(data.dufahList || []);
      setSesiList(data.sesiList || []);
      setSelectedDufahNama(data.selectedDufahNama || "");
      setSelectedSesiTauziId(data.selectedSesiTauziId || null);
      setKeepAkbarnasB2((data.selectedDufahAkbarnasBulan ?? 1) === 2);
      setPrograms(data.programs || []);
      setSantriList(data.santriList || []);

      // Inisialisasi default jumlah kelas per program:
      // gunakan jumlah kelas aktif saat ini jika ada, else estimasi 1 kelas per ~20 santri (min 1)
      const countByProg = new Map<string, number>();
      for (const s of (data.santriList || []) as TauziSantriItem[]) {
        if (s.effectiveProgramId) {
          countByProg.set(
            s.effectiveProgramId,
            (countByProg.get(s.effectiveProgramId) || 0) + 1
          );
        }
      }
      setClassCountByProgram((prev) => {
        const next: Record<string, number> = { ...prev };
        for (const p of (data.programs || []) as ProgramMeta[]) {
          if (dufahParam || next[p.id] === undefined) {
            const activeCount = p.kelasList.filter((k) => k.isActive).length;
            const totalSantri = countByProg.get(p.id) || 0;
            next[p.id] =
              activeCount > 0
                ? activeCount
                : Math.max(1, Math.round(totalSantri / 20) || 1);
          }
        }
        return next;
      });
      setDraftBucketsByProgram({});
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Gagal memuat data");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const programMap = useMemo(() => {
    const m = new Map<string, ProgramMeta>();
    for (const p of programs) m.set(p.id, p);
    return m;
  }, [programs]);

  const santriMap = useMemo(() => {
    const m = new Map<string, TauziSantriItem>();
    for (const s of santriList) m.set(s.santriId, s);
    return m;
  }, [santriList]);

  // Filter santri by lembaga
  const santriByLembaga = useMemo(() => {
    if (lembagaFilter === "ALL") return santriList;
    return santriList.filter((s) => {
      if (!s.effectiveProgramId) return true; // tetap tampilkan yang belum ada program
      return (s.effectiveProgramKategori || "REGULER") === lembagaFilter;
    });
  }, [santriList, lembagaFilter]);

  // Filter untuk tampilan card (search + belum tauzi)
  const visibleSantri = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return santriByLembaga.filter((s) => {
      if (onlyBelumTauzi && !s.belumTauzi) return false;
      if (q) {
        const matchNama = s.nama.toLowerCase().includes(q);
        const matchNis = s.santriId.toLowerCase().includes(q);
        const matchProg = (s.effectiveProgramNama || "").toLowerCase().includes(q);
        const matchKelas = (s.currentKelasNama || "").toLowerCase().includes(q);
        if (!matchNama && !matchNis && !matchProg && !matchKelas) return false;
      }
      return true;
    });
  }, [santriByLembaga, searchQuery, onlyBelumTauzi]);

  // Grouping santri penuh per program (untuk kalkulasi ploting yang akurat, tidak terpotong search)
  const fullSantriByProgram = useMemo(() => {
    const map = new Map<string, TauziSantriItem[]>();
    for (const s of santriByLembaga) {
      const key = s.effectiveProgramId || "__UNASSIGNED__";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(s);
    }
    return map;
  }, [santriByLembaga]);

  // Grouping santri yang sedang tampil (dengan search / filter belum tauzi)
  const visibleSantriByProgram = useMemo(() => {
    const map = new Map<string, TauziSantriItem[]>();
    for (const s of visibleSantri) {
      const key = s.effectiveProgramId || "__UNASSIGNED__";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(s);
    }
    return map;
  }, [visibleSantri]);

  // Program cards yang ditampilkan (semua program yang punya santri sesuai filter)
  const programCards = useMemo(() => {
    const cards: Array<{
      program: ProgramMeta;
      allSantri: TauziSantriItem[];
      shownSantri: TauziSantriItem[];
      baninCount: number;
      banatCount: number;
      belumTauziCount: number;
      plottedCount: number;
      baruCount: number;
      lamaCount: number;
    }> = [];

    for (const prog of programs) {
      if (lembagaFilter !== "ALL" && prog.kategori !== lembagaFilter) continue;
      const all = fullSantriByProgram.get(prog.id) || [];
      if (all.length === 0) continue;

      const shown = visibleSantriByProgram.get(prog.id) || [];
      if ((searchQuery.trim() !== "" || onlyBelumTauzi) && shown.length === 0) continue;

      const baninCount = all.filter((s) => isBaninGender(s.gender)).length;
      const banatCount = all.filter((s) => isBanatGender(s.gender)).length;
      const belumTauziCount = all.filter((s) => s.belumTauzi).length;
      const plottedCount = all.filter((s) => Boolean(s.currentKelasId)).length;
      const baruCount = all.filter((s) => isSantriBaru(s)).length;
      const lamaCount = all.length - baruCount;

      cards.push({
        program: prog,
        allSantri: all,
        shownSantri: shown,
        baninCount,
        banatCount,
        belumTauziCount,
        plottedCount,
        baruCount,
        lamaCount,
      });
    }

    return cards;
  }, [programs, lembagaFilter, fullSantriByProgram, visibleSantriByProgram, searchQuery, onlyBelumTauzi]);

  const unassignedSantri = useMemo(() => {
    return visibleSantriByProgram.get("__UNASSIGNED__") || [];
  }, [visibleSantriByProgram]);

  const allUnassignedCount = useMemo(() => {
    return (fullSantriByProgram.get("__UNASSIGNED__") || []).length;
  }, [fullSantriByProgram]);

  // KPI Global
  const stats = useMemo(() => {
    const total = santriByLembaga.length;
    const banin = santriByLembaga.filter((s) => isBaninGender(s.gender)).length;
    const banat = santriByLembaga.filter((s) => isBanatGender(s.gender)).length;
    const belumTauzi = santriByLembaga.filter((s) => s.belumTauzi).length;
    const sudahTauzi = total - belumTauzi;
    const terplot = santriByLembaga.filter((s) => Boolean(s.currentKelasId)).length;
    const baru = santriByLembaga.filter((s) => isSantriBaru(s)).length;
    const lama = total - baru;
    return { total, banin, banat, belumTauzi, sudahTauzi, terplot, baru, lama };
  }, [santriByLembaga]);

  // Hitung dampak ke Manajemen Ruang Kelas untuk 1 program & target classNames
  const computeClassImpact = useCallback(
    (prog: ProgramMeta, targetNames: string[]) => {
      const targetLower = new Set(targetNames.map((n) => n.trim().toLowerCase()));
      const existingByLower = new Map(
        prog.kelasList.map((k) => [k.nama.trim().toLowerCase(), k])
      );

      const willCreate: string[] = [];
      const willActivate: string[] = [];
      const alreadyActive: string[] = [];

      for (const name of targetNames) {
        const found = existingByLower.get(name.trim().toLowerCase());
        if (!found) {
          willCreate.push(name);
        } else if (!found.isActive) {
          willActivate.push(found.nama);
        } else {
          alreadyActive.push(found.nama);
        }
      }

      const willDeactivate = prog.kelasList
        .filter((k) => k.isActive && !targetLower.has(k.nama.trim().toLowerCase()))
        .map((k) => k.nama);

      return { willCreate, willActivate, alreadyActive, willDeactivate };
    },
    []
  );

  // ── 1. Copy WA Santri Lama / Santri Baru (Grouped by Program) ──
  const handleCopyWaByCategory = async (category: "LAMA" | "BARU") => {
    const { text, totalSantri, totalPrograms } = formatWaByProgram(
      santriByLembaga.map((s) => ({
        nama: s.nama,
        gender: s.gender,
        bulanKe: s.bulanKe,
        kategori: s.kategori,
        programNama: s.effectiveProgramNama,
      })),
      category
    );

    if (!text || totalSantri === 0) {
      toast.error(
        `Tidak ada data ${category === "LAMA" ? "Santri Lama" : "Santri Baru"} untuk disalin`
      );
      return;
    }

    try {
      await copyTextToClipboard(text);
      toast.success(
        `Laporan WA ${category === "LAMA" ? "Santri Lama" : "Santri Baru"} disalin (${totalSantri} santri • ${totalPrograms} program)`
      );
      setWaPreviewModal({
        title: `Laporan WA ${category === "LAMA" ? "Santri Lama" : "Santri Baru"}`,
        subtitle: `Sudah disalin ke clipboard (${totalSantri} santri • ${totalPrograms} program)`,
        text,
      });
    } catch {
      toast.error("Gagal menyalin ke clipboard");
    }
  };

  // ── 2. Copy WA Hasil Akhir Tauzi' Fusul (Grouped by Kelas, Numbered) ──
  const handleCopyWaHasilAkhir = async () => {
    // Gunakan kelas yang sudah terplot di DB (atau fallback ke draft preview jika ada program yg belum dieksekusi?
    // Lebih aman dan akurat gunakan kelas aktual di DB; jika belum ada yg terplot sama sekali, beri tahu user!)
    const plottedItems = santriByLembaga.filter((s) => Boolean(s.currentKelasNama));

    if (plottedItems.length === 0) {
      toast.error(
        "Belum ada santri yang terplot ke kelas. Eksekusi pembagian kelas terlebih dahulu."
      );
      return;
    }

    const lembagaTitle = LEMBAGA_LABELS[lembagaFilter].waTitle;
    const { text, totalSantri, totalKelas } = formatWaHasilAkhirByKelas(
      plottedItems.map((s) => ({
        nama: s.nama,
        kelasNama: s.currentKelasNama,
        belumTauzi: s.belumTauzi,
      })),
      selectedDufahNama || "DUF'AH",
      lembagaTitle
    );

    if (!text) {
      toast.error("Tidak ada data kelas untuk disalin");
      return;
    }

    try {
      await copyTextToClipboard(text);
      const unplotted = santriByLembaga.length - plottedItems.length;
      toast.success(
        `WA Hasil Akhir disalin (${totalSantri} santri • ${totalKelas} kelas)` +
          (unplotted > 0 ? ` — ${unplotted} santri belum punya kelas` : "")
      );
      setWaPreviewModal({
        title: "Laporan WA Hasil Akhir Tauzi' Fusul",
        subtitle:
          `Sudah disalin ke clipboard (${totalSantri} santri • ${totalKelas} kelas)` +
          (unplotted > 0 ? ` • Catatan: ${unplotted} santri belum terplot kelas` : ""),
        text,
      });
    } catch {
      toast.error("Gagal menyalin ke clipboard");
    }
  };

  // ── 3. Export Excel Rekomendasi Tauzi' untuk Manajer Program ──
  const handleExportExcelManajer = () => {
    if (santriByLembaga.length === 0) {
      toast.error("Tidak ada data santri untuk diekspor");
      return;
    }

    // Sheet 1: Rekap per Program
    const rekapRows = programCards.map((c, idx) => ({
      No: idx + 1,
      "Program Rekomendasi": c.program.nama_indo,
      Lembaga:
        c.program.kategori === "TURATS"
          ? "Markaz Turats"
          : c.program.kategori === "HUFADZ"
            ? "Markaz Hufadz"
            : "Markaz Arabiyah",
      "Total Santri": c.allSantri.length,
      Banin: c.baninCount,
      Banat: c.banatCount,
      "Santri Baru": c.baruCount,
      "Santri Lama": c.lamaCount,
      "Sudah Tauzi'": c.allSantri.length - c.belumTauziCount,
      "Belum Tauzi'": c.belumTauziCount,
      "Rencana Jumlah Kelas": classCountByProgram[c.program.id] || 1,
      "Kelas Aktif Saat Ini":
        c.program.kelasList
          .filter((k) => k.isActive)
          .map((k) => k.nama)
          .join(", ") || "-",
    }));

    if (allUnassignedCount > 0) {
      const unassignedAll = fullSantriByProgram.get("__UNASSIGNED__") || [];
      rekapRows.push({
        No: rekapRows.length + 1,
        "Program Rekomendasi": "Belum Ada Program",
        Lembaga: "-",
        "Total Santri": unassignedAll.length,
        Banin: unassignedAll.filter((s) => isBaninGender(s.gender)).length,
        Banat: unassignedAll.filter((s) => isBanatGender(s.gender)).length,
        "Santri Baru": unassignedAll.filter((s) => isSantriBaru(s)).length,
        "Santri Lama": unassignedAll.filter((s) => !isSantriBaru(s)).length,
        "Sudah Tauzi'": unassignedAll.filter((s) => s.sudahTauzi).length,
        "Belum Tauzi'": unassignedAll.filter((s) => s.belumTauzi).length,
        "Rencana Jumlah Kelas": 0,
        "Kelas Aktif Saat Ini": "-",
      });
    }

    // Sheet 2: Detail Santri (diurutkan per Program Rekomendasi -> Nama A-Z)
    const sortedDetail = santriByLembaga.slice().sort((a, b) => {
      const pa = a.effectiveProgramNama || "ZZZ_Belum Ada Program";
      const pb = b.effectiveProgramNama || "ZZZ_Belum Ada Program";
      const cmp = pa.localeCompare(pb, "id", { sensitivity: "base" });
      if (cmp !== 0) return cmp;
      return a.nama.localeCompare(b.nama, "id", { sensitivity: "base" });
    });

    const detailRows = sortedDetail.map((s, idx) => ({
      No: idx + 1,
      NIS: s.santriId,
      "Nama Santri": s.nama,
      Gender: s.gender || "-",
      Kategori: isSantriBaru(s) ? "Santri Baru" : "Santri Lama",
      "Status Tauzi'": s.belumTauzi ? "Belum Tauzi'" : "Sudah Tauzi'",
      "Program Pilihan Awal": s.programAsalNama || "-",
      "Rekomendasi Penguji": s.programRekomendasiNama || (s.belumTauzi ? "Belum Tauzi'" : "-"),
      "Program Efektif": s.effectiveProgramNama || "Belum Ada Program",
      "Nilai Tahriri": s.nilaiTahriri ?? "-",
      "Nilai Muqobalah": s.nilaiMuqobalah ?? "-",
      "Riwayat Terakhir": s.riwayatTerakhir
        ? `${s.riwayatTerakhir.kelasNama || "-"} (Duf'ah ${s.riwayatTerakhir.dufahNomor})`
        : "-",
      "Nilai Akumulatif Terakhir": s.riwayatTerakhir
        ? (s.riwayatTerakhir.nilaiAkumulatif ?? "Tidak ikut ujian")
        : "-",
      Penyimak: s.penyimakNama || "-",
      "Kelas Saat Ini": s.currentKelasNama || "Belum Diplot",
    }));

    const wb = XLSX.utils.book_new();

    const wsRekap = XLSX.utils.json_to_sheet(rekapRows);
    wsRekap["!cols"] = [
      { wch: 5 },
      { wch: 24 },
      { wch: 18 },
      { wch: 13 },
      { wch: 9 },
      { wch: 9 },
      { wch: 12 },
      { wch: 12 },
      { wch: 13 },
      { wch: 13 },
      { wch: 18 },
      { wch: 30 },
    ];
    XLSX.utils.book_append_sheet(wb, wsRekap, "Rekap Per Program");

    const wsDetail = XLSX.utils.json_to_sheet(detailRows);
    wsDetail["!cols"] = [
      { wch: 5 },
      { wch: 14 },
      { wch: 28 },
      { wch: 10 },
      { wch: 13 },
      { wch: 14 },
      { wch: 20 },
      { wch: 22 },
      { wch: 20 },
      { wch: 13 },
      { wch: 15 },
      { wch: 24 },
      { wch: 22 },
      { wch: 22 },
      { wch: 20 },
    ];
    XLSX.utils.book_append_sheet(wb, wsDetail, "Rekomendasi Tauzi");

    const safeDufah = (selectedDufahNama || "Tauzi").replace(/[^a-zA-Z0-9_-]+/g, "_");
    const safeLembaga = lembagaFilter === "ALL" ? "Semua" : lembagaFilter;
    XLSX.writeFile(wb, `Rekomendasi_Tauzi_${safeDufah}_${safeLembaga}.xlsx`);
    toast.success("File Excel untuk Manajer Program berhasil diunduh");
  };

  // ── 4. Buka Preview & Manual Rebalance untuk 1 Program ──
  const openPreviewModal = (programId: string) => {
    const prog = programMap.get(programId);
    if (!prog) return;
    const members = fullSantriByProgram.get(programId) || [];
    if (members.length === 0) {
      toast.error("Belum ada santri di program ini");
      return;
    }

    const desiredCount = Math.max(1, classCountByProgram[programId] || 1);
    const existingDraft = draftBucketsByProgram[programId];

    // Pakai draft jika masih valid (jumlah kelas sama & daftar santriId persis sama)
    if (existingDraft && existingDraft.length === desiredCount) {
      const draftIds = new Set(existingDraft.flatMap((b) => b.santriIds));
      const sameMembers =
        draftIds.size === members.length && members.every((m) => draftIds.has(m.santriId));
      if (sameMembers) {
        setPreviewProgramId(programId);
        setPreviewBuckets(existingDraft);
        return;
      }
    }

    const classNames = generateClassNames(prog.nama_indo, desiredCount);
    const buckets = distributeSantriEvenly(members, classNames);
    setPreviewProgramId(programId);
    setPreviewBuckets(buckets);
  };

  const regeneratePreviewForCount = (programId: string, newCount: number) => {
    const prog = programMap.get(programId);
    if (!prog) return;
    const clamped = Math.max(1, Math.min(20, newCount));
    setClassCountByProgram((prev) => ({ ...prev, [programId]: clamped }));

    const members = fullSantriByProgram.get(programId) || [];
    const classNames = generateClassNames(prog.nama_indo, clamped);
    const buckets = distributeSantriEvenly(members, classNames);
    setPreviewBuckets(buckets);
  };

  const recalculateBucketStats = useCallback(
    (kelasNama: string, santriIds: string[]): PlottedClassBucket => {
      const sortedIds = santriIds.slice().sort((a, b) => {
        const na = santriMap.get(a)?.nama || a;
        const nb = santriMap.get(b)?.nama || b;
        return na.localeCompare(nb, "id", { sensitivity: "base" });
      });
      let baninCount = 0;
      let banatCount = 0;
      for (const id of sortedIds) {
        const g = santriMap.get(id)?.gender;
        if (isBaninGender(g)) baninCount++;
        else if (isBanatGender(g)) banatCount++;
      }
      return {
        kelasNama,
        santriIds: sortedIds,
        baninCount,
        banatCount,
        unknownGenderCount: sortedIds.length - baninCount - banatCount,
        total: sortedIds.length,
      };
    },
    [santriMap]
  );

  const handleMoveSantriBetweenBuckets = (
    santriId: string,
    fromIdx: number,
    toIdx: number
  ) => {
    if (fromIdx === toIdx) return;
    setPreviewBuckets((prev) => {
      return prev.map((bucket, idx) => {
        if (idx === fromIdx) {
          return recalculateBucketStats(
            bucket.kelasNama,
            bucket.santriIds.filter((id) => id !== santriId)
          );
        }
        if (idx === toIdx) {
          return recalculateBucketStats(bucket.kelasNama, [...bucket.santriIds, santriId]);
        }
        return bucket;
      });
    });
  };

  const handleSaveDraftOnly = () => {
    if (!previewProgramId) return;
    setDraftBucketsByProgram((prev) => ({
      ...prev,
      [previewProgramId]: previewBuckets,
    }));
    toast.success("Draft pembagian kelas disimpan (belum dieksekusi ke database)");
    setPreviewProgramId(null);
  };

  // ── 5. Eksekusi Ploting (Single Program) ──
  const handleExecuteSingleProgram = async () => {
    if (!previewProgramId || !selectedDufahNama) return;
    setExecuting(true);
    try {
      const res = await fetch("/api/admin/tauzi/pembagian-kelas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "execute-plotting",
          dufahNama: selectedDufahNama,
          sesiTauziId: selectedSesiTauziId,
          programs: [
            {
              programId: previewProgramId,
              classes: previewBuckets.map((b) => ({
                kelasNama: b.kelasNama,
                santriIds: b.santriIds,
              })),
            },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mengeksekusi ploting");

      const parts: string[] = [`${data.plottedSantriCount} santri terplot`];
      if (data.createdClasses?.length) parts.push(`${data.createdClasses.length} kelas baru dibuat`);
      if (data.activatedClasses?.length) parts.push(`${data.activatedClasses.length} kelas diaktifkan`);
      if (data.deactivatedClasses?.length)
        parts.push(`${data.deactivatedClasses.length} kelas lama dinonaktifkan`);

      toast.success(`Ploting berhasil! ${parts.join(" • ")}`, { duration: 5000 });
      setPreviewProgramId(null);
      await fetchData(selectedDufahNama);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Gagal mengeksekusi ploting");
    } finally {
      setExecuting(false);
    }
  };

  // ── 6. Eksekusi Ploting Semua Program yang Tampil Sekaligus ──
  const batchPlan = useMemo(() => {
    return programCards.map((c) => {
      const count = Math.max(1, classCountByProgram[c.program.id] || 1);
      const existingDraft = draftBucketsByProgram[c.program.id];
      let buckets: PlottedClassBucket[];
      if (existingDraft && existingDraft.length === count) {
        const draftIds = new Set(existingDraft.flatMap((b) => b.santriIds));
        const same =
          draftIds.size === c.allSantri.length &&
          c.allSantri.every((m) => draftIds.has(m.santriId));
        buckets = same
          ? existingDraft
          : distributeSantriEvenly(c.allSantri, generateClassNames(c.program.nama_indo, count));
      } else {
        buckets = distributeSantriEvenly(
          c.allSantri,
          generateClassNames(c.program.nama_indo, count)
        );
      }
      const impact = computeClassImpact(
        c.program,
        buckets.map((b) => b.kelasNama)
      );
      return {
        program: c.program,
        buckets,
        impact,
        totalSantri: c.allSantri.length,
        hasManualDraft: Boolean(existingDraft),
      };
    });
  }, [programCards, classCountByProgram, draftBucketsByProgram, computeClassImpact]);

  const handleExecuteAllPrograms = async () => {
    if (!selectedDufahNama || batchPlan.length === 0) return;
    setExecuting(true);
    try {
      const res = await fetch("/api/admin/tauzi/pembagian-kelas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "execute-plotting",
          dufahNama: selectedDufahNama,
          sesiTauziId: selectedSesiTauziId,
          programs: batchPlan.map((item) => ({
            programId: item.program.id,
            classes: item.buckets.map((b) => ({
              kelasNama: b.kelasNama,
              santriIds: b.santriIds,
            })),
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mengeksekusi ploting massal");

      toast.success(
        `Berhasil plot ${data.plottedSantriCount} santri! ` +
          `(+${data.createdClasses?.length || 0} kelas baru, ` +
          `${data.activatedClasses?.length || 0} diaktifkan, ` +
          `${data.deactivatedClasses?.length || 0} dinonaktifkan)`,
        { duration: 6000 }
      );
      setShowBatchModal(false);
      await fetchData(selectedDufahNama);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Gagal mengeksekusi ploting massal");
    } finally {
      setExecuting(false);
    }
  };

  // ── 7. Ubah Program 1 Santri Secara Langsung ──
  const handleChangeStudentProgram = async (santriId: string, newProgramId: string) => {
    if (!selectedDufahNama) return;
    setUpdatingSantriId(santriId);
    try {
      const res = await fetch("/api/admin/tauzi/pembagian-kelas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update-student-program",
          dufahNama: selectedDufahNama,
          sesiTauziId: selectedSesiTauziId,
          santriId,
          programId: newProgramId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mengubah program santri");
      toast.success("Program santri diperbarui");
      await fetchData(selectedDufahNama);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Gagal mengubah program santri");
    } finally {
      setUpdatingSantriId(null);
    }
  };

  // ── 8. Nonaktifkan Semua Kelas (Persiapan Duf'ah Baru) ──
  const handleDeactivateAllClasses = async () => {
    setDeactivatingAll(true);
    try {
      const res = await fetch("/api/admin/tauzi/pembagian-kelas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "deactivate-all-classes",
          keepAkbarnasB2,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menonaktifkan kelas");
      toast.success(
        `${data.deactivatedCount} ruang kelas dinonaktifkan. Riwayat Duf'ah sebelumnya tetap aman.`
      );
      setShowDeactivateModal(false);
      await fetchData(selectedDufahNama);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Gagal menonaktifkan kelas");
    } finally {
      setDeactivatingAll(false);
    }
  };

  const previewProgram = previewProgramId ? programMap.get(previewProgramId) || null : null;
  const previewImpact = useMemo(() => {
    if (!previewProgram) return null;
    return computeClassImpact(
      previewProgram,
      previewBuckets.map((b) => b.kelasNama)
    );
  }, [previewProgram, previewBuckets, computeClassImpact]);

  if (loading) {
    return (
      <div className="p-8 text-center text-sm font-semibold" style={{ color: "var(--color-text-muted)" }}>
        Memuat data Pembagian Kelas Tauzi&apos;...
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4">
        <div>
          <h1
            className="text-2xl font-bold font-display flex items-center gap-2.5"
            style={{ color: "var(--color-text)" }}
          >
            <LayoutGrid className="text-indigo-600" size={26} />
            Pembagian Kelas &amp; Laporan Tauzi&apos;
          </h1>
          <p className="text-sm mt-1" style={{ color: "var(--color-text-subtle)" }}>
            Rekap rekomendasi program penguji, export Excel Manajer Program, ploting kelas otomatis
            merata Banin/Banat, dan copy laporan WA.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => handleCopyWaByCategory("LAMA")}
            className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 bg-amber-500 hover:bg-amber-600 text-white shadow-sm transition-colors cursor-pointer"
          >
            <Copy size={14} /> Copy WA Santri Lama ({stats.lama})
          </button>
          <button
            onClick={() => handleCopyWaByCategory("BARU")}
            className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white shadow-sm transition-colors cursor-pointer"
          >
            <Copy size={14} /> Copy WA Santri Baru ({stats.baru})
          </button>
          <button
            onClick={handleExportExcelManajer}
            className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors cursor-pointer"
          >
            <FileSpreadsheet size={14} /> Export Excel (Manajer Program)
          </button>
          <button
            onClick={handleCopyWaHasilAkhir}
            className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-colors cursor-pointer"
          >
            <Copy size={14} /> Copy WA Hasil Akhir
          </button>
          {canExecute && (
            <button
              onClick={() => setShowDeactivateModal(true)}
              className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-colors cursor-pointer"
              title="Nonaktifkan semua ruang kelas sebagai persiapan Duf'ah baru"
            >
              <PowerOff size={14} /> Nonaktifkan Semua Kelas
            </button>
          )}
        </div>
      </div>

      {/* Filter & KPI Bar */}
      <div className="neu-card p-4 rounded-2xl space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          {/* Duf'ah selector */}
          <div className="md:col-span-4">
            <label
              className="block text-[11px] font-bold uppercase tracking-wider mb-1.5"
              style={{ color: "var(--color-text-muted)" }}
            >
              Pilih Duf&apos;ah / Sesi Tauzi&apos;
            </label>
            <div className="flex items-center gap-2">
              <select
                value={selectedDufahNama}
                onChange={(e) => fetchData(e.target.value)}
                className="neu-input w-full py-2 text-sm font-bold"
              >
                {dufahList.map((d) => {
                  const hasSesi = sesiList.some((s) => s.dufahNama === d.nama);
                  return (
                    <option key={d.nama} value={d.nama}>
                      {d.nama}
                      {hasSesi ? " • Ada Sesi Tauzi'" : " • Belum ada sesi"}
                      {d.akbarnasBulan === 2 ? " (Akbarnas Bln 2)" : ""}
                    </option>
                  );
                })}
              </select>
              <button
                onClick={() => fetchData(selectedDufahNama)}
                disabled={refreshing}
                className="p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
                title="Muat ulang data"
              >
                <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} />
              </button>
            </div>
          </div>

          {/* Search */}
          <div className="md:col-span-5">
            <label
              className="block text-[11px] font-bold uppercase tracking-wider mb-1.5"
              style={{ color: "var(--color-text-muted)" }}
            >
              Cari Santri / Program / Kelas
            </label>
            <div className="relative">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ketik nama santri, NIS, program, atau kelas..."
                className="neu-input w-full pl-9 py-2 text-sm"
              />
            </div>
          </div>

          {/* Toggle belum tauzi & batch execute */}
          <div className="md:col-span-3 flex flex-wrap items-center justify-end gap-2">
            <button
              onClick={() => setOnlyBelumTauzi((v) => !v)}
              className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                onlyBelumTauzi
                  ? "bg-amber-100 border-amber-300 text-amber-800"
                  : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <AlertCircle size={14} />
              Belum Tauzi&apos; ({stats.belumTauzi})
            </button>

            {canExecute && programCards.length > 0 && (
              <button
                onClick={() => setShowBatchModal(true)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white shadow-sm transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Sparkles size={14} /> Eksekusi Semua
              </button>
            )}
          </div>
        </div>

        {/* Lembaga tabs + Summary chips */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            {(["ALL", "REGULER", "TURATS", "HUFADZ"] as LembagaFilter[]).map((key) => (
              <button
                key={key}
                onClick={() => setLembagaFilter(key)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                  lembagaFilter === key
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {LEMBAGA_LABELS[key].tab}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700">
              Total: {stats.total}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700">
              Banin: {stats.banin}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-pink-50 text-pink-700">
              Banat: {stats.banat}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700">
              Terplot Kelas: {stats.terplot}/{stats.total}
            </span>
            {stats.belumTauzi > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">
                Belum Tauzi&apos;: {stats.belumTauzi}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Warning Card untuk Santri yang Belum Ada Program sama sekali */}
      {unassignedSantri.length > 0 && (
        <div className="neu-card p-5 rounded-2xl border-2 border-amber-300 bg-amber-50/40">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="text-amber-600" size={20} />
              <h2 className="font-bold text-base text-amber-950">
                Belum Ada Program ({unassignedSantri.length} santri)
              </h2>
            </div>
            <p className="text-xs text-amber-800">
              Pilih program langsung di bawah ini agar santri masuk ke card program &amp; ikut
              terplot otomatis.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
            {unassignedSantri.map((s) => (
              <div
                key={s.santriId}
                className="flex items-center justify-between gap-2 bg-white p-2.5 rounded-xl border border-amber-200"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-800 truncate">{s.nama}</div>
                  <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        isBaninGender(s.gender)
                          ? "bg-blue-100 text-blue-700"
                          : "bg-pink-100 text-pink-700"
                      }`}
                    >
                      {s.gender || "-"}
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                      {isSantriBaru(s) ? "BARU" : "LAMA"}
                    </span>
                    {s.belumTauzi && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                        Belum Tauzi&apos;
                      </span>
                    )}
                  </div>
                </div>
                {canExecute && (
                  <select
                    value=""
                    disabled={updatingSantriId === s.santriId}
                    onChange={(e) => handleChangeStudentProgram(s.santriId, e.target.value)}
                    className="text-xs font-semibold border border-slate-200 rounded-lg px-2 py-1.5 bg-slate-50 max-w-[140px]"
                  >
                    <option value="">+ Pilih Program</option>
                    {programs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nama_indo}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Program Cards Grid */}
      {programCards.length === 0 ? (
        <div className="neu-card p-12 rounded-2xl text-center">
          <Users size={36} className="mx-auto text-slate-300 mb-3" />
          <p className="font-bold text-slate-600">Tidak ada data santri untuk filter ini.</p>
          <p className="text-xs text-slate-400 mt-1">
            Pastikan Duf&apos;ah sudah memiliki data santri atau ubah filter pencarian.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5">
          {programCards.map((card) => {
            const { program, allSantri, shownSantri } = card;
            const classCount = Math.max(1, classCountByProgram[program.id] || 1);
            const targetNames = generateClassNames(program.nama_indo, classCount);
            const impact = computeClassImpact(program, targetNames);
            const activeClasses = program.kelasList.filter((k) => k.isActive);
            const isExpanded = Boolean(expandedPrograms[program.id]);
            const hasDraft = Boolean(draftBucketsByProgram[program.id]);

            return (
              <div
                key={program.id}
                className="neu-card rounded-2xl p-5 flex flex-col justify-between gap-4 border border-slate-100"
              >
                <div className="space-y-3.5">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3
                          className="text-lg font-extrabold truncate"
                          style={{ color: "var(--color-text)" }}
                        >
                          {program.nama_indo}
                        </h3>
                        <span
                          className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md ${
                            program.kategori === "TURATS"
                              ? "bg-amber-100 text-amber-800"
                              : program.kategori === "HUFADZ"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-indigo-100 text-indigo-700"
                          }`}
                        >
                          {program.kategori === "TURATS"
                            ? "Turats"
                            : program.kategori === "HUFADZ"
                              ? "Hufadz"
                              : "Arabiyah"}
                        </span>
                      </div>
                      <div className="text-[11px] mt-1 text-slate-500">
                        Kelas aktif saat ini:{" "}
                        {activeClasses.length > 0 ? (
                          <span className="font-bold text-emerald-700">
                            {activeClasses.map((k) => k.nama).join(", ")}
                          </span>
                        ) : (
                          <span className="italic text-slate-400">Belum ada kelas aktif</span>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-2xl font-black text-indigo-700 leading-none">
                        {allSantri.length}
                      </div>
                      <div className="text-[10px] font-bold uppercase text-slate-400 mt-0.5">
                        Santri
                      </div>
                    </div>
                  </div>

                  {/* Stats Chips */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                    <span className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700">
                      Banin: {card.baninCount}
                    </span>
                    <span className="px-2 py-1 rounded-lg bg-pink-50 text-pink-700">
                      Banat: {card.banatCount}
                    </span>
                    <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600">
                      Baru {card.baruCount} • Lama {card.lamaCount}
                    </span>
                    {card.belumTauziCount > 0 && (
                      <span className="px-2 py-1 rounded-lg bg-amber-100 text-amber-800 border border-amber-200">
                        Belum Tauzi&apos;: {card.belumTauziCount}
                      </span>
                    )}
                    {card.plottedCount === allSantri.length && allSantri.length > 0 ? (
                      <span className="px-2 py-1 rounded-lg bg-emerald-100 text-emerald-800 flex items-center gap-1">
                        <CheckCircle2 size={12} /> Semua Terplot
                      </span>
                    ) : (
                      <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-500">
                        Terplot: {card.plottedCount}/{allSantri.length}
                      </span>
                    )}
                  </div>

                  {/* Pembagian Kelas Input Box */}
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700">
                        Bagi menjadi berapa kelas?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setClassCountByProgram((prev) => ({
                              ...prev,
                              [program.id]: Math.max(1, (prev[program.id] || 1) - 1),
                            }))
                          }
                          className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                        >
                          <Minus size={13} />
                        </button>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={classCount}
                          onChange={(e) => {
                            const val = Math.max(1, Math.min(20, parseInt(e.target.value, 10) || 1));
                            setClassCountByProgram((prev) => ({ ...prev, [program.id]: val }));
                          }}
                          className="w-12 h-7 text-center text-sm font-extrabold bg-white border border-slate-200 rounded-lg text-indigo-700"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setClassCountByProgram((prev) => ({
                              ...prev,
                              [program.id]: Math.min(20, (prev[program.id] || 1) + 1),
                            }))
                          }
                          className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                        >
                          <Plus size={13} />
                        </button>
                      </div>
                    </div>

                    {/* Preview Nama Kelas + Estimasi per kelas */}
                    <div className="text-[11px] space-y-1">
                      <div className="flex flex-wrap gap-1">
                        {targetNames.map((nama) => {
                          const isNew = impact.willCreate.includes(nama);
                          const isReactivate = impact.willActivate.some(
                            (x) => x.toLowerCase() === nama.toLowerCase()
                          );
                          return (
                            <span
                              key={nama}
                              className={`px-2 py-0.5 rounded-md font-bold border ${
                                isNew
                                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                  : isReactivate
                                    ? "bg-sky-50 text-sky-800 border-sky-200"
                                    : "bg-white text-slate-700 border-slate-200"
                              }`}
                            >
                              {nama}
                              {isNew ? " (+Baru)" : isReactivate ? " (Aktifkan)" : ""}
                            </span>
                          );
                        })}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        Estimasi rata-rata: ~{Math.ceil(allSantri.length / classCount)} santri/kelas
                        (Banin ~{Math.round(card.baninCount / classCount)}, Banat ~
                        {Math.round(card.banatCount / classCount)})
                      </div>
                      {impact.willDeactivate.length > 0 && (
                        <div className="text-[10px] text-amber-700 font-semibold">
                          Otomatis dinonaktifkan: {impact.willDeactivate.join(", ")}
                        </div>
                      )}
                      {hasDraft && (
                        <div className="text-[10px] text-indigo-700 font-bold">
                          ✓ Ada penyesuaian manual tersimpan di draft
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Card Footer Buttons */}
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => openPreviewModal(program.id)}
                      className="flex-1 py-2.5 px-3 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <SlidersHorizontal size={14} /> Preview &amp; Atur Kelas
                    </button>
                    <button
                      onClick={() =>
                        setExpandedPrograms((prev) => ({
                          ...prev,
                          [program.id]: !prev[program.id],
                        }))
                      }
                      className="py-2.5 px-3 rounded-xl text-xs font-bold bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 flex items-center gap-1 cursor-pointer"
                    >
                      {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      Daftar ({shownSantri.length})
                    </button>
                  </div>

                  {/* Expandable Daftar Santri */}
                  {isExpanded && (
                    <div className="border-t border-slate-100 pt-2.5 max-h-72 overflow-y-auto space-y-1.5 pr-1">
                      {shownSantri.map((s, idx) => (
                        <div
                          key={s.santriId}
                          className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50/80 hover:bg-slate-100/80 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-slate-800 truncate">
                              {idx + 1}. {s.nama}
                            </div>
                            <div className="flex items-center gap-1 flex-wrap mt-0.5">
                              <span
                                className={`text-[9px] font-black px-1.5 py-0.5 rounded ${
                                  isBaninGender(s.gender)
                                    ? "bg-blue-100 text-blue-700"
                                    : "bg-pink-100 text-pink-700"
                                }`}
                              >
                                {s.gender || "-"}
                              </span>
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-600">
                                {isSantriBaru(s) ? "BARU" : "LAMA"}
                              </span>
                              {s.belumTauzi && (
                                <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200">
                                  Belum Tauzi&apos;
                                </span>
                              )}
                              {s.currentKelasNama && (
                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                  {s.currentKelasNama}
                                </span>
                              )}
                              {(s.nilaiTahriri !== null || s.nilaiMuqobalah !== null) && (
                                <span className="text-[9px] text-slate-500">
                                  T:{s.nilaiTahriri ?? "-"} / M:{s.nilaiMuqobalah ?? "-"}
                                </span>
                              )}
                            </div>
                          </div>

                          {canExecute && (
                            <select
                              value={s.effectiveProgramId || ""}
                              disabled={updatingSantriId === s.santriId}
                              onChange={(e) =>
                                handleChangeStudentProgram(s.santriId, e.target.value)
                              }
                              className="text-[11px] font-semibold border border-slate-200 rounded-lg px-1.5 py-1 bg-white max-w-[115px] text-slate-700"
                              title="Pindahkan santri ke program lain"
                            >
                              {programs.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.nama_indo}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL 1: PREVIEW & MANUAL REBALANCE PER PROGRAM */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {previewProgram && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                  <Layers className="text-indigo-600" size={20} />
                  Preview &amp; Atur Kelas — {previewProgram.nama_indo}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pindahkan santri antar kelas secara manual jika diperlukan sebelum eksekusi ke
                  database &amp; Manajemen Ruang Kelas.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5">
                  <span className="text-xs font-bold text-slate-600">Jumlah Kelas:</span>
                  <button
                    type="button"
                    onClick={() =>
                      regeneratePreviewForCount(previewProgram.id, previewBuckets.length - 1)
                    }
                    className="w-6 h-6 rounded-md bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
                  >
                    <Minus size={12} />
                  </button>
                  <span className="w-7 text-center text-sm font-extrabold text-indigo-700">
                    {previewBuckets.length}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      regeneratePreviewForCount(previewProgram.id, previewBuckets.length + 1)
                    }
                    className="w-6 h-6 rounded-md bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
                  >
                    <Plus size={12} />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    regeneratePreviewForCount(previewProgram.id, previewBuckets.length)
                  }
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw size={13} /> Ratakan Ulang Banin/Banat
                </button>

                <button
                  type="button"
                  onClick={() => setPreviewProgramId(null)}
                  className="p-2 rounded-xl hover:bg-slate-200 text-slate-500 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Modal Body: Side-by-side Class Buckets */}
            <div className="flex-1 overflow-y-auto p-5 bg-slate-50/50">
              <div
                className={`grid gap-4 ${
                  previewBuckets.length === 1
                    ? "grid-cols-1 max-w-2xl mx-auto"
                    : previewBuckets.length === 2
                      ? "grid-cols-1 md:grid-cols-2"
                      : "grid-cols-1 md:grid-cols-2 xl:grid-cols-3"
                }`}
              >
                {previewBuckets.map((bucket, bucketIdx) => {
                  const isNew = previewImpact?.willCreate.includes(bucket.kelasNama);
                  const isReactivate = previewImpact?.willActivate.some(
                    (x) => x.toLowerCase() === bucket.kelasNama.toLowerCase()
                  );

                  return (
                    <div
                      key={bucket.kelasNama}
                      className="bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col overflow-hidden"
                    >
                      {/* Column Header */}
                      <div className="p-3.5 border-b border-slate-100 bg-slate-50/80">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-extrabold text-sm text-slate-900">
                            {bucket.kelasNama}
                          </h3>
                          {isNew ? (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                              Buat Baru
                            </span>
                          ) : isReactivate ? (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">
                              Akan Diaktifkan
                            </span>
                          ) : (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                              Aktif
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-2 text-[11px] font-bold">
                          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">
                            Total: {bucket.total}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                            Banin: {bucket.baninCount}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-pink-50 text-pink-700">
                            Banat: {bucket.banatCount}
                          </span>
                        </div>
                      </div>

                      {/* Members List */}
                      <div className="p-2.5 space-y-1.5 max-h-[46vh] overflow-y-auto flex-1">
                        {bucket.santriIds.length === 0 ? (
                          <div className="text-center py-6 text-xs text-slate-400 italic">
                            Belum ada santri di kelas ini
                          </div>
                        ) : (
                          bucket.santriIds.map((id, idx) => {
                            const s = santriMap.get(id);
                            if (!s) return null;
                            return (
                              <div
                                key={id}
                                className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-50 hover:bg-indigo-50/50 border border-slate-100 transition-colors"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-bold text-slate-800 truncate">
                                    {idx + 1}. {s.nama}
                                  </div>
                                  <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                                    <span
                                      className={`text-[9px] font-black px-1.5 py-0.5 rounded ${
                                        isBaninGender(s.gender)
                                          ? "bg-blue-100 text-blue-700"
                                          : "bg-pink-100 text-pink-700"
                                      }`}
                                    >
                                      {isBaninGender(s.gender)
                                        ? "BANIN"
                                        : isBanatGender(s.gender)
                                          ? "BANAT"
                                          : "-"}
                                    </span>
                                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-600">
                                      {isSantriBaru(s) ? "BARU" : "LAMA"}
                                    </span>
                                    {s.belumTauzi && (
                                      <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                                        Belum Tauzi&apos;
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {/* Manual Transfer Controls */}
                                {previewBuckets.length > 1 && (
                                  <div className="shrink-0">
                                    {previewBuckets.length <= 4 ? (
                                      <div className="flex items-center gap-1">
                                        {previewBuckets.map((targetBucket, targetIdx) => {
                                          if (targetIdx === bucketIdx) return null;
                                          const lbl = getBucketShortLabel(
                                            targetBucket.kelasNama,
                                            targetIdx,
                                            previewBuckets.length
                                          );
                                          return (
                                            <button
                                              key={targetBucket.kelasNama}
                                              type="button"
                                              onClick={() =>
                                                handleMoveSantriBetweenBuckets(
                                                  id,
                                                  bucketIdx,
                                                  targetIdx
                                                )
                                              }
                                              className="px-2 py-1 rounded-lg text-[10px] font-extrabold bg-white hover:bg-indigo-600 hover:text-white text-indigo-700 border border-indigo-200 transition-colors cursor-pointer"
                                              title={`Pindah ke ${targetBucket.kelasNama}`}
                                            >
                                              → {lbl}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    ) : (
                                      <select
                                        value={bucketIdx}
                                        onChange={(e) =>
                                          handleMoveSantriBetweenBuckets(
                                            id,
                                            bucketIdx,
                                            Number(e.target.value)
                                          )
                                        }
                                        className="text-[11px] font-bold border border-slate-200 rounded-lg px-1.5 py-1 bg-white"
                                      >
                                        {previewBuckets.map((tb, tIdx) => (
                                          <option key={tb.kelasNama} value={tIdx}>
                                            → {getBucketShortLabel(tb.kelasNama, tIdx, previewBuckets.length)}
                                          </option>
                                        ))}
                                      </select>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Modal Footer with Impact Summary */}
            <div className="px-6 py-4 border-t border-slate-200 bg-white space-y-3">
              {previewImpact && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {previewImpact.willCreate.length > 0 && (
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-bold border border-emerald-200">
                      + Buat Kelas Baru: {previewImpact.willCreate.join(", ")}
                    </span>
                  )}
                  {previewImpact.willActivate.length > 0 && (
                    <span className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-800 font-bold border border-sky-200">
                      Aktifkan Kelas: {previewImpact.willActivate.join(", ")}
                    </span>
                  )}
                  {previewImpact.willDeactivate.length > 0 && (
                    <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 font-bold border border-amber-200">
                      Nonaktifkan Otomatis: {previewImpact.willDeactivate.join(", ")} (riwayat lalu
                      aman)
                    </span>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewProgramId(null)}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleSaveDraftOnly}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 cursor-pointer"
                >
                  Simpan Draft Saja
                </button>
                {canExecute && (
                  <button
                    type="button"
                    disabled={executing}
                    onClick={handleExecuteSingleProgram}
                    className="px-5 py-2.5 rounded-xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white shadow-sm flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check size={15} />
                    {executing ? "Mengeksekusi..." : "Eksekusi Ploting & Aktifkan Kelas"}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL 2: EKSEKUSI SEMUA PROGRAM SEKALIGUS */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {showBatchModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  Konfirmasi Eksekusi Ploting Massal ({batchPlan.length} Program)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Semua program yang sedang tampil akan langsung diplot &amp; ruang kelasnya
                  disinkronkan otomatis untuk {selectedDufahNama}.
                </p>
              </div>
              <button
                onClick={() => setShowBatchModal(false)}
                className="p-2 rounded-xl hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-2.5 flex-1">
              {batchPlan.map((item) => (
                <div
                  key={item.program.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
                      {item.program.nama_indo}
                      <span className="text-xs font-semibold text-indigo-700">
                        ({item.totalSantri} santri → {item.buckets.length} kelas)
                      </span>
                      {item.hasManualDraft && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-bold">
                          Pakai Draft Manual
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {item.buckets.map((b) => (
                      <span
                        key={b.kelasNama}
                        className="px-2 py-0.5 rounded bg-white border border-slate-200 font-semibold text-slate-700"
                      >
                        {b.kelasNama}: {b.total} ({b.baninCount}L / {b.banatCount}P)
                      </span>
                    ))}
                  </div>
                  {(item.impact.willCreate.length > 0 ||
                    item.impact.willDeactivate.length > 0) && (
                    <div className="text-[11px] flex flex-wrap gap-2 pt-0.5">
                      {item.impact.willCreate.length > 0 && (
                        <span className="text-emerald-700 font-semibold">
                          + Buat baru: {item.impact.willCreate.join(", ")}
                        </span>
                      )}
                      {item.impact.willDeactivate.length > 0 && (
                        <span className="text-amber-700 font-semibold">
                          • Nonaktifkan: {item.impact.willDeactivate.join(", ")}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-2 bg-white">
              <button
                onClick={() => setShowBatchModal(false)}
                className="px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                disabled={executing}
                onClick={handleExecuteAllPrograms}
                className="px-5 py-2.5 rounded-xl text-xs font-extrabold bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white shadow-sm flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowRight size={15} />
                {executing ? "Memproses..." : `Eksekusi ${batchPlan.length} Program Sekarang`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL 3: NONAKTIFKAN SEMUA KELAS */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {showDeactivateModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="p-5 space-y-3">
              <div className="flex items-center gap-2.5 text-rose-700">
                <PowerOff size={22} />
                <h2 className="text-base font-extrabold">
                  Nonaktifkan Semua Ruang Kelas?
                </h2>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Semua ruang kelas akan disetel menjadi <strong>Nonaktif</strong> terlebih dahulu
                untuk persiapan Duf&apos;ah baru. Data riwayat santri dan nilai di Duf&apos;ah
                sebelumnya <strong>tidak akan berubah atau terhapus</strong>. Nantinya kelas akan
                aktif kembali secara otomatis saat Anda mengeksekusi ploting Tauzi&apos;.
              </p>
              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={keepAkbarnasB2}
                  onChange={(e) => setKeepAkbarnasB2(e.target.checked)}
                  className="w-4 h-4 accent-amber-600"
                />
                Pertahankan kelas Akbarnas tetap aktif (khusus Akbarnas Bulan 2)
              </label>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setShowDeactivateModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-white border border-slate-200 text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                disabled={deactivatingAll}
                onClick={handleDeactivateAllClasses}
                className="px-4 py-2 rounded-xl text-xs font-extrabold bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white cursor-pointer"
              >
                {deactivatingAll ? "Menonaktifkan..." : "Ya, Nonaktifkan Semua"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL 4: PREVIEW TEKS WA YANG DISALIN */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {waPreviewModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  {waPreviewModal.title}
                </h2>
                <p className="text-xs text-emerald-700 font-semibold mt-0.5">
                  ✓ {waPreviewModal.subtitle}
                </p>
              </div>
              <button
                onClick={() => setWaPreviewModal(null)}
                className="p-1.5 rounded-xl hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4 flex-1 overflow-y-auto">
              <textarea
                readOnly
                value={waPreviewModal.text}
                rows={16}
                className="w-full text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-800 focus:outline-none"
              />
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 flex justify-end gap-2 bg-white">
              <button
                onClick={async () => {
                  await copyTextToClipboard(waPreviewModal.text);
                  toast.success("Teks WA disalin ulang!");
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Copy size={13} /> Salin Lagi
              </button>
              <button
                onClick={() => setWaPreviewModal(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
