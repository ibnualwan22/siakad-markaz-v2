"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import {
  OFFLINE_DEFAULT_FONT_FAMILY,
  OFFLINE_FIELD_KEYS,
  OFFLINE_STAGE_H_MM,
  OFFLINE_STAGE_W_MM,
  OfflineFieldCfg,
  defaultFieldPositionsOffline,
  getOfflineFieldDisplayLabel,
  isOfflineFieldVisible,
} from "@/lib/syahadah-offline";
import SyahadahOfflineStage from "@/components/cetak/SyahadahOfflineStage";
import type {
  BulkOfflinePrintResult,
  OfflinePrintData,
} from "@/lib/syahadah-offline-data";
import { lembagaLabel, type LembagaId } from "@/lib/lembaga";

const STEP_OPTIONS = [0.5, 1, 2, 5] as const;
const BATCH_PRESETS = [20, 30, 50, 100] as const;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function isEditableInputTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

type OfflinePositionsMap = Record<string, Partial<OfflineFieldCfg>>;

type ViewMode = "batch" | "kelas" | "all";

const BULK_PRINT_CSS = `
  .offline-stage-field.is-editable {
    transition: outline 0.12s ease, outline-offset 0.12s ease;
    cursor: move;
  }
  .offline-stage-field.is-editable:hover {
    outline: 2px dashed rgba(59, 130, 246, 0.55);
    outline-offset: 2px;
  }
  .offline-stage-field.is-selected {
    outline: 2.5px solid #2563eb !important;
    outline-offset: 3px !important;
    z-index: 20 !important;
  }
  .offline-field-badge {
    position: absolute;
    top: -22px;
    left: 50%;
    transform: translateX(-50%);
    background: #2563eb;
    color: #ffffff;
    font-size: 10px;
    font-weight: 700;
    font-family: system-ui, -apple-system, sans-serif;
    line-height: 1.2;
    padding: 2px 8px;
    border-radius: 4px;
    white-space: nowrap;
    z-index: 30;
    pointer-events: none;
    direction: ltr;
  }

  @media print {
    @page {
      size: ${OFFLINE_STAGE_W_MM}mm ${OFFLINE_STAGE_H_MM}mm;
      margin: 0;
    }

    html, body {
      background: white !important;
      margin: 0 !important;
      padding: 0 !important;
      width: ${OFFLINE_STAGE_W_MM}mm !important;
      height: auto !important;
      overflow: visible !important;
    }

    .no-print,
    .editor-crosshair,
    .offline-field-badge,
    aside,
    footer,
    header,
    nav {
      display: none !important;
    }

    .offline-bulk-reset {
      margin: 0 !important;
      padding: 0 !important;
      max-width: none !important;
      width: auto !important;
      background: white !important;
      border: none !important;
      box-shadow: none !important;
      display: block !important;
    }

    .offline-bulk-item {
      page-break-after: always;
      break-after: page;
    }

    .offline-bulk-item:last-child {
      page-break-after: auto;
      break-after: auto;
    }

    .offline-bulk-page {
      width: ${OFFLINE_STAGE_W_MM}mm !important;
      height: ${OFFLINE_STAGE_H_MM}mm !important;
      margin: 0 !important;
      padding: 0 !important;
      box-shadow: none !important;
      transform: none !important;
      overflow: hidden !important;
    }

    .offline-stage-field,
    .offline-stage-field:hover,
    .offline-stage-field.is-selected {
      outline: none !important;
      outline-offset: 0 !important;
      cursor: default !important;
    }
  }
`;

export default function CetakBulkOfflineClient({
  data,
  kelasId,
  lembaga,
}: {
  data: BulkOfflinePrintResult;
  kelasId?: string | null;
  lembaga?: LembagaId | null;
}) {
  const [itemsState, setItemsState] = useState<OfflinePrintData[]>(data.items);
  const [applyOffset, setApplyOffset] = useState<boolean>(true);
  const [previewScale, setPreviewScale] = useState<number>(0.55);

  // Mode tampilan & batching dinamis
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    data.items.length > 30 ? "batch" : "all",
  );
  const [batchSize, setBatchSize] = useState<number>(30);
  const [batchSizeInput, setBatchSizeInput] = useState<string>("30");
  const [activeBatchIdx, setActiveBatchIdx] = useState<number>(0);
  const [activeClassKey, setActiveClassKey] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Penanda batch/kelas sudah dicetak (disimpan di localStorage)
  const storageKey = useMemo(
    () =>
      `syahadah-offline-bulk-printed:${data.scopeLabel}:${kelasId || "all"}:${lembaga || "all"}:${data.items.length}`,
    [data.scopeLabel, kelasId, lembaga, data.items.length],
  );
  const [printedMap, setPrintedMap] = useState<Record<string, boolean>>({});

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") setPrintedMap(parsed);
      }
    } catch {
      /* abaikan error storage */
    }
  }, [storageKey]);

  const updatePrintedMap = useCallback(
    (updater: (prev: Record<string, boolean>) => Record<string, boolean>) => {
      setPrintedMap((prev) => {
        const next = updater(prev);
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          /* abaikan */
        }
        return next;
      });
    },
    [storageKey],
  );

  // Inline Editor state (1 santri aktif pada satu waktu)
  const [editingRiwayatId, setEditingRiwayatId] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>("nama");
  const [stepSize, setStepSize] = useState<number>(1);
  const [editPositions, setEditPositions] = useState<OfflinePositionsMap>({});
  const [editOffsetX, setEditOffsetX] = useState<number>(0);
  const [editOffsetY, setEditOffsetY] = useState<number>(0);
  const [editHistory, setEditHistory] = useState<{
    stack: OfflinePositionsMap[];
    index: number;
  }>({ stack: [], index: 0 });
  const [editDirty, setEditDirty] = useState<boolean>(false);
  const [savingRiwayat, setSavingRiwayat] = useState<boolean>(false);
  const [resettingRiwayat, setResettingRiwayat] = useState<boolean>(false);

  const editPositionsRef = useRef(editPositions);
  editPositionsRef.current = editPositions;

  // Statistik global
  const totalStats = useMemo(() => {
    let lulus = 0;
    let musyarokah = 0;
    let custom = 0;
    for (const item of itemsState) {
      if (item.isMusyarokah) musyarokah++;
      else lulus++;
      if (item.hasCustomLayout) custom++;
    }
    return { lulus, musyarokah, custom, total: itemsState.length };
  }, [itemsState]);

  // Cek background desain yang belum diupload (Lulus & Musyarokah)
  const missingBgList = useMemo(() => {
    const set = new Set<string>();
    for (const item of itemsState) {
      if (!item.template?.backgroundUrl) {
        set.add(
          `${lembagaLabel(item.lembaga)} (${item.isMusyarokah ? "Musyarokah" : "Lulus"})`,
        );
      }
    }
    return [...set];
  }, [itemsState]);

  // Daftar kelas unik sesuai urutan munculnya di itemsState
  const classGroups = useMemo(() => {
    const groups: Array<{
      key: string;
      kelasNama: string;
      programNama: string;
      lembaga: LembagaId;
      startIndex: number;
      count: number;
      lulusCount: number;
      musyarokahCount: number;
    }> = [];
    const byKey = new Map<string, (typeof groups)[number]>();

    itemsState.forEach((item, idx) => {
      const key = `${item.lembaga}__${item.kelasNama}__${item.programNamaIndo}`;
      let g = byKey.get(key);
      if (!g) {
        g = {
          key,
          kelasNama: item.kelasNama,
          programNama: item.programNamaIndo,
          lembaga: item.lembaga,
          startIndex: idx,
          count: 0,
          lulusCount: 0,
          musyarokahCount: 0,
        };
        byKey.set(key, g);
        groups.push(g);
      }
      g.count++;
      if (item.isMusyarokah) g.musyarokahCount++;
      else g.lulusCount++;
    });

    return groups;
  }, [itemsState]);

  useEffect(() => {
    if (!activeClassKey && classGroups.length > 0) {
      setActiveClassKey(classGroups[0].key);
    }
  }, [activeClassKey, classGroups]);

  // Daftar batch dinamis
  const batches = useMemo(() => {
    const size = Math.max(1, batchSize);
    const total = itemsState.length;
    const list: Array<{
      idx: number;
      key: string;
      start: number;
      end: number;
      count: number;
    }> = [];
    for (let start = 0, idx = 0; start < total; start += size, idx++) {
      const end = Math.min(total, start + size);
      list.push({
        idx,
        key: `batch:${size}:${idx}`,
        start,
        end,
        count: end - start,
      });
    }
    return list;
  }, [itemsState.length, batchSize]);

  useEffect(() => {
    if (activeBatchIdx >= batches.length && batches.length > 0) {
      setActiveBatchIdx(0);
    }
  }, [activeBatchIdx, batches.length]);

  const applyCustomBatchSize = (rawVal: string) => {
    setBatchSizeInput(rawVal);
    const parsed = parseInt(rawVal, 10);
    if (!Number.isNaN(parsed) && parsed >= 1) {
      const safe = clamp(parsed, 1, 500);
      setBatchSize(safe);
      setActiveBatchIdx(0);
    }
  };

  // Daftar santri yang sedang tampil di layar & akan dicetak oleh tombol Cetak
  const displayedEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return itemsState
        .map((item, globalIndex) => ({ item, globalIndex }))
        .filter(
          ({ item }) =>
            item.nama.toLowerCase().includes(q) ||
            item.kelasNama.toLowerCase().includes(q) ||
            item.programNamaIndo.toLowerCase().includes(q),
        );
    }

    if (viewMode === "batch" && batches.length > 0) {
      const cur = batches[Math.min(activeBatchIdx, batches.length - 1)];
      return itemsState
        .slice(cur.start, cur.end)
        .map((item, i) => ({ item, globalIndex: cur.start + i }));
    }

    if (viewMode === "kelas" && activeClassKey) {
      return itemsState
        .map((item, globalIndex) => ({ item, globalIndex }))
        .filter(
          ({ item }) =>
            `${item.lembaga}__${item.kelasNama}__${item.programNamaIndo}` ===
            activeClassKey,
        );
    }

    return itemsState.map((item, globalIndex) => ({ item, globalIndex }));
  }, [itemsState, searchQuery, viewMode, batches, activeBatchIdx, activeClassKey]);

  // Key penanda cetak untuk tampilan aktif
  const activePrintTrackKey = useMemo(() => {
    if (searchQuery.trim()) return null;
    if (viewMode === "batch" && batches[activeBatchIdx]) {
      return batches[activeBatchIdx].key;
    }
    if (viewMode === "kelas" && activeClassKey) {
      return `kelas:${activeClassKey}`;
    }
    return null;
  }, [searchQuery, viewMode, batches, activeBatchIdx, activeClassKey]);

  const activePrintLabel = useMemo(() => {
    if (searchQuery.trim()) {
      return `Cetak Hasil Pencarian (${displayedEntries.length})`;
    }
    if (viewMode === "batch" && batches[activeBatchIdx]) {
      const b = batches[activeBatchIdx];
      return `Cetak Batch ${b.idx + 1} · #${b.start + 1}–${b.end} (${b.count})`;
    }
    if (viewMode === "kelas") {
      const g = classGroups.find((c) => c.key === activeClassKey);
      if (g) return `Cetak ${g.kelasNama} (${g.count})`;
    }
    return `Cetak Semua (${displayedEntries.length})`;
  }, [
    searchQuery,
    viewMode,
    batches,
    activeBatchIdx,
    classGroups,
    activeClassKey,
    displayedEntries.length,
  ]);

  const editingItem = useMemo(
    () => itemsState.find((i) => i.riwayatId === editingRiwayatId) ?? null,
    [itemsState, editingRiwayatId],
  );

  const editingVisibleKeys = useMemo(() => {
    if (!editingItem) return [];
    return OFFLINE_FIELD_KEYS.filter((k) =>
      isOfflineFieldVisible(k, editingItem.slotCount, {
        isMusyarokah: editingItem.isMusyarokah,
        isHufadz: editingItem.isHufadz,
      }),
    );
  }, [editingItem]);

  const startEditItem = useCallback(
    (item: OfflinePrintData) => {
      if (editingRiwayatId === item.riwayatId) {
        if (
          editDirty &&
          !window.confirm(
            "Perubahan layout santri ini belum disimpan. Tutup editor tanpa menyimpan?",
          )
        ) {
          return;
        }
        setEditingRiwayatId(null);
        setEditDirty(false);
        return;
      }
      if (
        editingRiwayatId &&
        editDirty &&
        !window.confirm(
          "Perubahan layout santri sebelumnya belum disimpan. Pindah ke santri ini tanpa menyimpan?",
        )
      ) {
        return;
      }
      const initialPos: OfflinePositionsMap = {
        ...defaultFieldPositionsOffline(),
        ...(item.template?.fieldPositions || {}),
      };
      setEditingRiwayatId(item.riwayatId);
      setEditPositions(initialPos);
      setEditOffsetX(Number(item.template?.offsetX) || 0);
      setEditOffsetY(Number(item.template?.offsetY) || 0);
      setEditHistory({ stack: [initialPos], index: 0 });
      setSelectedKey("nama");
      setEditDirty(false);
    },
    [editingRiwayatId, editDirty],
  );

  const pushEditHistory = useCallback((snapshot: OfflinePositionsMap) => {
    setEditHistory((h) => {
      const trimmed = h.stack.slice(0, h.index + 1);
      const nextStack = [...trimmed, snapshot].slice(-60);
      return { stack: nextStack, index: nextStack.length - 1 };
    });
  }, []);

  const commitEditPositions = useCallback(
    (next: OfflinePositionsMap) => {
      setEditPositions(next);
      pushEditHistory(next);
      setEditDirty(true);
    },
    [pushEditHistory],
  );

  const updateEditFieldLive = useCallback(
    (key: string, patch: Partial<OfflineFieldCfg>) => {
      const prev = editPositionsRef.current;
      const next: OfflinePositionsMap = {
        ...prev,
        [key]: { ...(prev[key] || {}), ...patch },
      };
      setEditPositions(next);
      setEditDirty(true);
    },
    [],
  );

  const updateEditFieldCommit = useCallback(
    (key: string, patch: Partial<OfflineFieldCfg>) => {
      const prev = editPositionsRef.current;
      const next: OfflinePositionsMap = {
        ...prev,
        [key]: { ...(prev[key] || {}), ...patch },
      };
      commitEditPositions(next);
    },
    [commitEditPositions],
  );

  const handleEditUndo = useCallback(() => {
    setEditHistory((h) => {
      if (h.index <= 0) return h;
      const nextIndex = h.index - 1;
      setEditPositions(h.stack[nextIndex]);
      setEditDirty(true);
      return { ...h, index: nextIndex };
    });
  }, []);

  const handleSaveSantriLayout = useCallback(async () => {
    if (!editingItem) return;
    setSavingRiwayat(true);
    try {
      const res = await fetch("/api/admin/syahadah-offline/riwayat-layout", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          riwayatId: editingItem.riwayatId,
          hufadzType: editingItem.hufadzType || "program",
          fieldPositions: editPositionsRef.current,
          offsetX: editOffsetX,
          offsetY: editOffsetY,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Gagal menyimpan layout santri");
      }
      const savedPositions = { ...editPositionsRef.current };
      setItemsState((prev) =>
        prev.map((it) =>
          it.riwayatId === editingItem.riwayatId
            ? {
                ...it,
                hasCustomLayout: true,
                template: {
                  ...it.template,
                  fieldPositions: savedPositions,
                  offsetX: editOffsetX,
                  offsetY: editOffsetY,
                },
              }
            : it,
        ),
      );
      setEditDirty(false);
      toast.success(`Layout khusus ${editingItem.nama} tersimpan — siap cetak!`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Gagal menyimpan layout");
    } finally {
      setSavingRiwayat(false);
    }
  }, [editingItem, editOffsetX, editOffsetY]);

  const handleResetSantriLayout = useCallback(async () => {
    if (!editingItem) return;
    if (
      !window.confirm(
        `Kembalikan posisi syahadah ${editingItem.nama} ke template default program?`,
      )
    ) {
      return;
    }
    setResettingRiwayat(true);
    try {
      const res = await fetch(
        `/api/admin/syahadah-offline/riwayat-layout?riwayatId=${encodeURIComponent(editingItem.riwayatId)}&hufadzType=${encodeURIComponent(editingItem.hufadzType || "program")}`,
        { method: "DELETE" },
      );
      if (!res.ok) throw new Error("Gagal mereset layout santri");

      const basePos: OfflinePositionsMap = {
        ...defaultFieldPositionsOffline(),
        ...(editingItem.baseTemplate?.fieldPositions || {}),
      };
      const baseOx = editingItem.baseTemplate?.offsetX ?? 0;
      const baseOy = editingItem.baseTemplate?.offsetY ?? 0;

      setEditPositions(basePos);
      setEditOffsetX(baseOx);
      setEditOffsetY(baseOy);
      setEditHistory({ stack: [basePos], index: 0 });
      setEditDirty(false);
      setItemsState((prev) =>
        prev.map((it) =>
          it.riwayatId === editingItem.riwayatId
            ? {
                ...it,
                hasCustomLayout: false,
                template: {
                  ...it.template,
                  fieldPositions: basePos,
                  offsetX: baseOx,
                  offsetY: baseOy,
                },
              }
            : it,
        ),
      );
      toast.success(`Layout ${editingItem.nama} dikembalikan ke template program`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Gagal mereset layout");
    } finally {
      setResettingRiwayat(false);
    }
  }, [editingItem]);

  // Keyboard shortcuts saat 1 santri sedang dalam mode editor
  useEffect(() => {
    if (!editingItem) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSaveSantriLayout();
        return;
      }
      if (e.key === "Escape") {
        if (isEditableInputTarget(e.target)) {
          (e.target as HTMLElement).blur();
        } else {
          setSelectedKey(null);
        }
        return;
      }
      if (isEditableInputTarget(e.target)) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        handleEditUndo();
        return;
      }
      if (e.key === "Tab") {
        e.preventDefault();
        setSelectedKey((prev) => {
          if (editingVisibleKeys.length === 0) return null;
          if (!prev) return editingVisibleKeys[0];
          const idx = editingVisibleKeys.findIndex((k) => k === prev);
          if (idx < 0) return editingVisibleKeys[0];
          const nextIdx = e.shiftKey
            ? (idx - 1 + editingVisibleKeys.length) % editingVisibleKeys.length
            : (idx + 1) % editingVisibleKeys.length;
          return editingVisibleKeys[nextIdx];
        });
        return;
      }

      if (!selectedKey) return;
      if (
        !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)
      ) {
        return;
      }

      e.preventDefault();
      const multiplier = e.shiftKey ? 5 : 1;
      const deltaMm = stepSize * multiplier;
      const dxPct = (deltaMm / OFFLINE_STAGE_W_MM) * 100;
      const dyPct = (deltaMm / OFFLINE_STAGE_H_MM) * 100;

      const prev = editPositionsRef.current;
      const cur = prev[selectedKey] || { x: 50, y: 50, fontSize: 13 };
      let nx = Number(cur.x ?? 50);
      let ny = Number(cur.y ?? 50);

      switch (e.key) {
        case "ArrowLeft":
          nx = round2(clamp(nx - dxPct, 0, 100));
          break;
        case "ArrowRight":
          nx = round2(clamp(nx + dxPct, 0, 100));
          break;
        case "ArrowUp":
          ny = round2(clamp(ny - dyPct, 0, 100));
          break;
        case "ArrowDown":
          ny = round2(clamp(ny + dyPct, 0, 100));
          break;
      }

      commitEditPositions({
        ...prev,
        [selectedKey]: { ...cur, x: nx, y: ny },
      });
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    editingItem,
    selectedKey,
    stepSize,
    editingVisibleKeys,
    commitEditPositions,
    handleEditUndo,
    handleSaveSantriLayout,
  ]);

  const handlePrintActive = () => {
    if (displayedEntries.length === 0) return;
    if (
      editDirty &&
      !window.confirm(
        "Ada perubahan layout santri yang belum disimpan ke database. Tetap lanjutkan cetak?",
      )
    ) {
      return;
    }
    if (
      displayedEntries.length > 60 &&
      !window.confirm(
        `Anda akan mengirim ${displayedEntries.length} lembar F4 full-desain sekaligus ke driver printer. Disarankan memakai mode Per Batch (mis. 25–50 lembar) agar spooler tidak hang. Tetap lanjutkan cetak semua?`,
      )
    ) {
      return;
    }

    const markKey = activePrintTrackKey;
    const onAfterPrint = () => {
      window.removeEventListener("afterprint", onAfterPrint);
      if (markKey) {
        updatePrintedMap((prev) => ({ ...prev, [markKey]: true }));
      }
    };
    window.addEventListener("afterprint", onAfterPrint);
    window.print();
  };

  const selectedCfg = selectedKey ? editPositions[selectedKey] || {} : null;
  const selectedIsImage =
    selectedKey === "qr" || selectedKey === "tandaTangan";
  const selectedXMm = selectedCfg
    ? round2(((selectedCfg.x ?? 50) / 100) * OFFLINE_STAGE_W_MM)
    : 0;
  const selectedYMm = selectedCfg
    ? round2(((selectedCfg.y ?? 50) / 100) * OFFLINE_STAGE_H_MM)
    : 0;
  const selectedImgMm = selectedCfg
    ? round2(((selectedCfg.maxWidth ?? 11.16) / 100) * OFFLINE_STAGE_W_MM)
    : 24;

  const printedBatchCount = useMemo(
    () => batches.filter((b) => printedMap[b.key]).length,
    [batches, printedMap],
  );
  const printedClassCount = useMemo(
    () => classGroups.filter((g) => printedMap[`kelas:${g.key}`]).length,
    [classGroups, printedMap],
  );

  return (
    <div className="min-h-screen bg-[#111] text-white print:bg-white print:text-black offline-bulk-reset">
      <style>{BULK_PRINT_CSS}</style>

      {/* Sticky Toolbar */}
      <div className="no-print sticky top-0 z-30 border-b border-neutral-800 bg-neutral-900/95 backdrop-blur px-4 py-3">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/admin/syahadah"
              className="rounded-full border border-neutral-600 bg-neutral-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-neutral-700"
            >
              ← Data Syahadah
            </Link>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
                  Global · Lulus &amp; Musyarokah
                </span>
                <h1 className="text-sm font-bold text-white">
                  {data.scopeLabel} — {totalStats.total} Lembar
                </h1>
                <span className="text-[11px] text-slate-400">
                  ({totalStats.lulus} Lulus · {totalStats.musyarokah} Musyarokah
                  {totalStats.custom > 0 ? ` · ${totalStats.custom} Custom` : ""})
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                F4 Portrait ({OFFLINE_STAGE_W_MM}×{OFFLINE_STAGE_H_MM}mm) · Semua dengan desain template · Per kelas: Banin (tertinggi → terendah → Musyarokah) lalu Banat (tertinggi → terendah → Musyarokah)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-bold text-emerald-300">
              ✓ Desain Template Aktif
            </span>

            <label className="flex items-center gap-1.5 rounded-full border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-xs font-semibold text-slate-200 cursor-pointer hover:bg-neutral-700">
              <input
                type="checkbox"
                checked={applyOffset}
                onChange={(e) => setApplyOffset(e.target.checked)}
              />
              <span>Offset printer</span>
            </label>

            <button
              type="button"
              onClick={handlePrintActive}
              disabled={displayedEntries.length === 0}
              className="rounded-full bg-white px-5 py-2 text-xs font-bold text-neutral-900 transition hover:bg-slate-100 disabled:opacity-40 shadow-sm"
            >
              🖨️ {activePrintLabel}
            </button>
          </div>
        </div>

        {/* Baris 2: Mode Batch / Kelas / Semua + Pencarian + Zoom */}
        <div className="mx-auto mt-3 flex max-w-6xl flex-wrap items-center justify-between gap-2.5 border-t border-neutral-800 pt-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full bg-neutral-950 p-0.5 border border-neutral-700">
              {(
                [
                  { id: "batch" as const, label: `📦 Per Batch (${batches.length})` },
                  { id: "kelas" as const, label: `🏫 Per Kelas (${classGroups.length})` },
                  { id: "all" as const, label: `📄 Semua (${totalStats.total})` },
                ]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setViewMode(m.id);
                    setSearchQuery("");
                  }}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                    viewMode === m.id && !searchQuery.trim()
                      ? "bg-emerald-600 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {viewMode === "batch" && !searchQuery.trim() && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-neutral-700 bg-neutral-800/80 px-2.5 py-1 text-[11px]">
                <span className="text-slate-400 font-semibold">Isi/Batch:</span>
                {BATCH_PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setBatchSize(p);
                      setBatchSizeInput(String(p));
                      setActiveBatchIdx(0);
                    }}
                    className={`rounded-full px-2 py-0.5 font-bold transition ${
                      batchSize === p
                        ? "bg-blue-600 text-white"
                        : "bg-neutral-900 text-slate-300 hover:bg-neutral-700"
                    }`}
                  >
                    {p}
                  </button>
                ))}
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={batchSizeInput}
                  onChange={(e) => applyCustomBatchSize(e.target.value)}
                  onBlur={() => setBatchSizeInput(String(batchSize))}
                  aria-label="Jumlah lembar per batch"
                  className="w-14 rounded-full bg-neutral-950 border border-neutral-600 px-2 py-0.5 text-center font-bold text-white outline-none focus:border-blue-500"
                />
                <span className="text-slate-400">lbr</span>
              </div>
            )}

            <div className="relative">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="🔍 Cari nama santri / kelas..."
                className="w-52 rounded-full border border-neutral-700 bg-neutral-950 px-3.5 py-1 text-[11px] text-white placeholder:text-slate-500 outline-none focus:border-sky-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400 hover:text-white"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span>Preview:</span>
            {[0.4, 0.55, 0.75, 1].map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => setPreviewScale(z)}
                className={`rounded px-2 py-0.5 font-bold ${
                  previewScale === z
                    ? "bg-emerald-600 text-white"
                    : "bg-neutral-800 text-slate-400 hover:text-white"
                }`}
              >
                {Math.round(z * 100)}%
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Warning jika ada background desain belum diupload */}
      {missingBgList.length > 0 && (
        <div className="no-print mx-auto mt-4 max-w-6xl px-4">
          <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
            <span>
              ⚠️ Background desain belum diupload untuk:{" "}
              <strong>{missingBgList.join(", ")}</strong>. Karena semua syahadah offline
              wajib menyertakan desain template, harap upload di menu Layout Syahadah terlebih dahulu.
            </span>
            <Link
              href="/admin/syahadah-offline"
              className="rounded-full bg-amber-500 px-3 py-1 text-xs font-bold text-neutral-950 hover:bg-amber-400"
            >
              Buka Layout Syahadah
            </Link>
          </div>
        </div>
      )}

      {/* Warning jika mode Semua & > 50 lembar */}
      {viewMode === "all" && !searchQuery.trim() && totalStats.total > 50 && (
        <div className="no-print mx-auto mt-3 max-w-6xl px-4">
          <div className="rounded-2xl border border-sky-500/40 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-200 flex flex-wrap items-center justify-between gap-2">
            <span>
              💡 Total <strong>{totalStats.total} lembar</strong> full-desain. Agar browser &amp; driver printer aman tidak macet, disarankan cetak menggunakan mode{" "}
              <strong>Per Batch (mis. 30 lembar)</strong> atau <strong>Per Kelas</strong>.
            </span>
            <button
              type="button"
              onClick={() => setViewMode("batch")}
              className="rounded-full bg-sky-500 px-3 py-1 text-xs font-bold text-neutral-950 hover:bg-sky-400"
            >
              Pindah ke Mode Batch
            </button>
          </div>
        </div>
      )}

      {/* Panel Navigasi Batch (saat mode Per Batch) */}
      {viewMode === "batch" && !searchQuery.trim() && batches.length > 0 && (
        <div className="no-print mx-auto mt-4 max-w-6xl px-4">
          <div className="rounded-2xl border border-neutral-800 bg-neutral-900/80 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-bold text-white">
                  Pilih Batch Cetak ({batchSize} lembar/batch)
                </span>
                <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                  ✓ {printedBatchCount}/{batches.length} batch tercetak
                </span>
              </div>
              <div className="flex items-center gap-2">
                {activePrintTrackKey && (
                  <button
                    type="button"
                    onClick={() =>
                      updatePrintedMap((prev) => ({
                        ...prev,
                        [activePrintTrackKey]: !prev[activePrintTrackKey],
                      }))
                    }
                    className={`rounded-full px-3 py-1 text-[11px] font-bold border transition ${
                      printedMap[activePrintTrackKey]
                        ? "border-emerald-500/40 bg-emerald-600/20 text-emerald-300"
                        : "border-neutral-700 bg-neutral-800 text-slate-300 hover:bg-neutral-700"
                    }`}
                  >
                    {printedMap[activePrintTrackKey]
                      ? "✓ Batch Ini Sudah Dicetak"
                      : "Tandai Batch Ini Tercetak"}
                  </button>
                )}
                {printedBatchCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm("Reset semua tanda sudah dicetak?")) {
                        updatePrintedMap(() => ({}));
                      }
                    }}
                    className="rounded-full border border-neutral-700 px-2.5 py-1 text-[11px] font-semibold text-slate-400 hover:text-white"
                  >
                    Reset Tanda
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {batches.map((b) => {
                const isActive = b.idx === activeBatchIdx;
                const isDone = Boolean(printedMap[b.key]);
                return (
                  <button
                    key={b.key}
                    type="button"
                    onClick={() => setActiveBatchIdx(b.idx)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold border transition ${
                      isActive
                        ? "bg-blue-600 text-white border-blue-500 shadow"
                        : isDone
                          ? "bg-emerald-950/60 text-emerald-300 border-emerald-700/50 hover:bg-emerald-900/60"
                          : "bg-neutral-800 text-slate-300 border-neutral-700 hover:bg-neutral-700"
                    }`}
                  >
                    {isDone && <span>✓</span>}
                    <span>Batch {b.idx + 1}</span>
                    <span className="text-[10px] opacity-80">
                      (#{b.start + 1}–{b.end})
                    </span>
                  </button>
                );
              })}
            </div>

            {batches.length > 1 && (
              <div className="flex items-center justify-between pt-1 text-[11px]">
                <button
                  type="button"
                  disabled={activeBatchIdx <= 0}
                  onClick={() => setActiveBatchIdx((i) => Math.max(0, i - 1))}
                  className="rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1 font-bold text-slate-200 hover:bg-neutral-700 disabled:opacity-30"
                >
                  ← Batch Sebelumnya
                </button>
                <span className="text-slate-400">
                  Menampilkan Batch {activeBatchIdx + 1} dari {batches.length}
                </span>
                <button
                  type="button"
                  disabled={activeBatchIdx >= batches.length - 1}
                  onClick={() =>
                    setActiveBatchIdx((i) => Math.min(batches.length - 1, i + 1))
                  }
                  className="rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1 font-bold text-slate-200 hover:bg-neutral-700 disabled:opacity-30"
                >
                  Batch Berikutnya →
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Panel Navigasi Per Kelas */}
      {viewMode === "kelas" && !searchQuery.trim() && classGroups.length > 0 && (
        <div className="no-print mx-auto mt-4 max-w-6xl px-4">
          <div className="rounded-2xl border border-neutral-800 bg-neutral-900/80 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-bold text-white">Pilih Kelas untuk Dicetak</span>
                <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                  ✓ {printedClassCount}/{classGroups.length} kelas tercetak
                </span>
              </div>
              {activePrintTrackKey && (
                <button
                  type="button"
                  onClick={() =>
                    updatePrintedMap((prev) => ({
                      ...prev,
                      [activePrintTrackKey]: !prev[activePrintTrackKey],
                    }))
                  }
                  className={`rounded-full px-3 py-1 text-[11px] font-bold border transition ${
                    printedMap[activePrintTrackKey]
                      ? "border-emerald-500/40 bg-emerald-600/20 text-emerald-300"
                      : "border-neutral-700 bg-neutral-800 text-slate-300 hover:bg-neutral-700"
                  }`}
                >
                  {printedMap[activePrintTrackKey]
                    ? "✓ Kelas Ini Sudah Dicetak"
                    : "Tandai Kelas Ini Tercetak"}
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {classGroups.map((g) => {
                const isActive = g.key === activeClassKey;
                const isDone = Boolean(printedMap[`kelas:${g.key}`]);
                return (
                  <button
                    key={g.key}
                    type="button"
                    onClick={() => setActiveClassKey(g.key)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold border transition ${
                      isActive
                        ? "bg-blue-600 text-white border-blue-500 shadow"
                        : isDone
                          ? "bg-emerald-950/60 text-emerald-300 border-emerald-700/50 hover:bg-emerald-900/60"
                          : "bg-neutral-800 text-slate-200 border-neutral-700 hover:bg-neutral-700"
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        g.lembaga === "ARABIYAH"
                          ? "bg-sky-400"
                          : g.lembaga === "TURATS"
                            ? "bg-amber-400"
                            : "bg-emerald-400"
                      }`}
                    />
                    {isDone && <span>✓</span>}
                    <span>{g.kelasNama}</span>
                    <span className="text-[10px] opacity-80">({g.count})</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Ringkasan Kelas (hanya saat mode Semua tanpa search) */}
      {viewMode === "all" && !searchQuery.trim() && classGroups.length > 0 && (
        <div className="no-print mx-auto mt-4 max-w-6xl px-4">
          <div className="flex flex-wrap gap-2">
            {classGroups.map((cs) => (
              <button
                key={cs.key}
                type="button"
                onClick={() => {
                  setActiveClassKey(cs.key);
                  setViewMode("kelas");
                }}
                className="inline-flex items-center gap-2 rounded-full border border-neutral-700 bg-neutral-800/80 px-3 py-1 text-xs text-slate-200 hover:bg-neutral-700 transition"
                title="Klik untuk fokus cetak kelas ini"
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    cs.lembaga === "ARABIYAH"
                      ? "bg-sky-400"
                      : cs.lembaga === "TURATS"
                        ? "bg-amber-400"
                        : "bg-emerald-400"
                  }`}
                />
                <span className="font-bold">{cs.kelasNama}</span>
                <span className="text-slate-400">
                  ({cs.lulusCount}L{cs.musyarokahCount > 0 ? ` + ${cs.musyarokahCount}M` : ""})
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Empty State */}
      {displayedEntries.length === 0 ? (
        <div className="no-print mx-auto my-20 max-w-md rounded-3xl border border-neutral-800 bg-neutral-900 p-8 text-center">
          <p className="text-lg font-bold text-white">
            {searchQuery.trim()
              ? "Santri tidak ditemukan"
              : "Tidak ada santri untuk dicetak"}
          </p>
          <p className="mt-2 text-xs text-slate-400">
            {searchQuery.trim()
              ? `Tidak ada santri atau kelas yang cocok dengan "${searchQuery}".`
              : "Belum ada santri berstatus LULUS atau MUSYAROKAH yang siap cetak di cakupan ini."}
          </p>
          <div className="mt-5 flex justify-center gap-2">
            {searchQuery.trim() ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="rounded-full bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-500"
              >
                Hapus Pencarian
              </button>
            ) : (
              <Link
                href="/admin/syahadah"
                className="rounded-full border border-neutral-700 px-4 py-2 text-xs font-bold text-slate-300 hover:bg-neutral-800"
              >
                Kembali
              </Link>
            )}
          </div>
        </div>
      ) : (
        /* Daftar Halaman F4 */
        <div className="offline-bulk-reset mx-auto py-6 px-4 print:p-0 space-y-6 print:space-y-0">
          {displayedEntries.map(({ item, globalIndex }, listIdx) => {
            const prev = listIdx > 0 ? displayedEntries[listIdx - 1].item : null;
            const isNewClass =
              !prev ||
              prev.kelasNama !== item.kelasNama ||
              prev.programNamaIndo !== item.programNamaIndo ||
              prev.lembaga !== item.lembaga;
            const isEditing = editingRiwayatId === item.riwayatId;

            const activeTemplate = isEditing
              ? {
                  ...item.template,
                  fieldPositions: editPositions,
                  offsetX: editOffsetX,
                  offsetY: editOffsetY,
                }
              : item.template;

            return (
              <div
                key={`${item.riwayatId}-${globalIndex}`}
                className="offline-bulk-reset offline-bulk-item"
              >
                {/* Pembatas Kelas (hanya di layar, tidak ikut tercetak) */}
                {isNewClass && (
                  <div className="no-print mx-auto mb-3 mt-4 max-w-5xl flex items-center justify-between rounded-xl border border-neutral-700 bg-neutral-800/90 px-4 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          item.lembaga === "ARABIYAH"
                            ? "bg-sky-400"
                            : item.lembaga === "TURATS"
                              ? "bg-amber-400"
                              : "bg-emerald-400"
                        }`}
                      />
                      <span className="font-bold text-white">
                        {item.kelasNama}
                      </span>
                      <span className="text-slate-400">
                        · {item.programNamaIndo} · {lembagaLabel(item.lembaga)}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      Lembar mulai #{globalIndex + 1}
                    </span>
                  </div>
                )}

                {/* Caption & Aksi per santri (hanya di layar) */}
                <div className="no-print mx-auto mb-2 flex max-w-5xl flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-400">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <strong className="text-slate-200">#{globalIndex + 1}</strong>
                    <span>·</span>
                    <strong className="text-white text-xs">{item.nama}</strong>
                    <span className="rounded bg-neutral-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                      {item.gender}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-black uppercase ${
                        item.isMusyarokah
                          ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                          : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                      }`}
                    >
                      {item.isMusyarokah ? "Musyarokah" : "Lulus"}
                    </span>
                    <span>Nilai: {item.nilaiAkumulatif.toFixed(2)}</span>
                    {item.hasCustomLayout && (
                      <span className="rounded-full bg-indigo-500/20 border border-indigo-400/40 px-2 py-0.5 text-[10px] font-bold text-indigo-300">
                        ✨ Custom Layout
                      </span>
                    )}
                    {isEditing && editDirty && (
                      <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                        • Belum disimpan
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => startEditItem(item)}
                      className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                        isEditing
                          ? "bg-blue-600 text-white shadow shadow-blue-600/30 hover:bg-blue-500"
                          : "border border-neutral-700 bg-neutral-800 text-slate-200 hover:bg-neutral-700 hover:text-white"
                      }`}
                    >
                      {isEditing ? "✕ Tutup Editor" : "🎨 Edit Layout"}
                    </button>
                    <Link
                      href={`/cetak-offline/${item.riwayatId}${item.hufadzType === "tahfidz" ? "?jenis=tahfidz" : ""}`}
                      target="_blank"
                      className="text-sky-400 hover:underline"
                    >
                      Buka satuan ↗
                    </Link>
                  </div>
                </div>

                {/* Panel Inline Editor Khusus Santri Ini (hanya muncul saat Edit Layout aktif) */}
                {isEditing && (
                  <div className="no-print mx-auto mb-3 max-w-5xl overflow-hidden rounded-2xl border border-blue-500/40 bg-neutral-800/95 shadow-2xl shadow-black/40">
                    {/* Row 1: Step + X/Y + Undo/Reset/Simpan */}
                    <div className="flex flex-wrap items-center gap-2.5 px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Step
                        </span>
                        <div className="flex rounded-lg bg-neutral-900 p-0.5">
                          {STEP_OPTIONS.map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => setStepSize(s)}
                              className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                                stepSize === s
                                  ? "bg-blue-600 text-white"
                                  : "text-slate-400 hover:text-white"
                              }`}
                            >
                              {s}mm
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="h-5 w-px bg-neutral-700" />

                      {selectedKey && selectedCfg ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md border border-blue-500/30 bg-blue-600/15 px-2 py-0.5 text-[11px] font-bold text-blue-300">
                            {getOfflineFieldDisplayLabel(selectedKey, item.texts)}
                          </span>
                          <label className="flex items-center gap-1 text-[11px] text-slate-400">
                            X(mm)
                            <input
                              type="number"
                              step="0.5"
                              value={selectedXMm}
                              onChange={(e) => {
                                const mm = Number(e.target.value);
                                if (!Number.isNaN(mm)) {
                                  updateEditFieldCommit(selectedKey, {
                                    x: round2(
                                      clamp((mm / OFFLINE_STAGE_W_MM) * 100, 0, 100),
                                    ),
                                  });
                                }
                              }}
                              className="w-16 rounded bg-neutral-900 border border-neutral-700 px-1.5 py-0.5 text-xs font-bold text-white"
                            />
                          </label>
                          <label className="flex items-center gap-1 text-[11px] text-slate-400">
                            Y(mm)
                            <input
                              type="number"
                              step="0.5"
                              value={selectedYMm}
                              onChange={(e) => {
                                const mm = Number(e.target.value);
                                if (!Number.isNaN(mm)) {
                                  updateEditFieldCommit(selectedKey, {
                                    y: round2(
                                      clamp((mm / OFFLINE_STAGE_H_MM) * 100, 0, 100),
                                    ),
                                  });
                                }
                              }}
                              className="w-16 rounded bg-neutral-900 border border-neutral-700 px-1.5 py-0.5 text-xs font-bold text-white"
                            />
                          </label>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          Klik elemen di kertas atau pilih field di bawah
                        </span>
                      )}

                      <div className="ml-auto flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleEditUndo}
                          disabled={editHistory.index <= 0}
                          className="rounded-lg px-2.5 py-1 text-[11px] font-bold text-slate-300 hover:bg-neutral-700 hover:text-white disabled:opacity-25"
                          title="Undo (Ctrl+Z)"
                        >
                          ↩ Undo
                        </button>
                        <button
                          type="button"
                          onClick={handleResetSantriLayout}
                          disabled={resettingRiwayat}
                          className="rounded-lg px-2.5 py-1 text-[11px] font-bold text-amber-400 hover:bg-neutral-700 hover:text-amber-300 disabled:opacity-40"
                        >
                          {resettingRiwayat ? "Mereset..." : "⟲ Reset ke Template"}
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveSantriLayout}
                          disabled={savingRiwayat}
                          className="rounded-lg bg-emerald-600 px-3.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-500 disabled:opacity-50 shadow"
                        >
                          {savingRiwayat ? "Menyimpan..." : "💾 Simpan Santri Ini"}
                        </button>
                      </div>
                    </div>

                    {/* Row 2: Properti field terpilih (Font / Lebar / Rata / Warna / Ukuran QR) */}
                    {selectedKey && selectedCfg && (
                      <div className="flex flex-wrap items-center gap-3 border-t border-neutral-700/60 bg-neutral-900/50 px-4 py-2 text-[11px] text-slate-300">
                        {selectedIsImage ? (
                          <div className="flex items-center gap-1.5">
                            <span className="text-slate-400">
                              {selectedKey === "qr" ? "Ukuran QR (mm):" : "Ukuran TTD (mm):"}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateEditFieldCommit(selectedKey, {
                                  maxWidth: round2(
                                    (Math.max(8, selectedImgMm - 1) / OFFLINE_STAGE_W_MM) *
                                      100,
                                  ),
                                })
                              }
                              className="rounded bg-neutral-700 px-2 py-0.5 font-bold text-white hover:bg-neutral-600"
                            >
                              -1
                            </button>
                            <input
                              type="number"
                              step="1"
                              min="8"
                              max="120"
                              value={Math.round(selectedImgMm)}
                              onChange={(e) => {
                                const mm = Math.max(8, Number(e.target.value) || 8);
                                updateEditFieldCommit(selectedKey, {
                                  maxWidth: round2((mm / OFFLINE_STAGE_W_MM) * 100),
                                });
                              }}
                              className="w-14 rounded bg-neutral-900 border border-neutral-700 px-1.5 py-0.5 text-center font-bold text-white"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateEditFieldCommit(selectedKey, {
                                  maxWidth: round2(
                                    (Math.min(120, selectedImgMm + 1) /
                                      OFFLINE_STAGE_W_MM) *
                                      100,
                                  ),
                                })
                              }
                              className="rounded bg-neutral-700 px-2 py-0.5 font-bold text-white hover:bg-neutral-600"
                            >
                              +1
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-1.5">
                              <span className="text-slate-400">Font (pt):</span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateEditFieldCommit(selectedKey, {
                                    fontSize: Math.max(
                                      1,
                                      (selectedCfg.fontSize ?? 13) - 1,
                                    ),
                                  })
                                }
                                className="rounded bg-neutral-700 px-2 py-0.5 font-bold text-white hover:bg-neutral-600"
                              >
                                -1
                              </button>
                              <input
                                type="number"
                                min="1"
                                step="0.5"
                                value={selectedCfg.fontSize ?? 13}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  if (!Number.isNaN(val) && val > 0) {
                                    updateEditFieldCommit(selectedKey, {
                                      fontSize: val,
                                    });
                                  }
                                }}
                                className="w-16 rounded bg-neutral-900 border border-neutral-700 px-1.5 py-0.5 text-center font-bold text-white"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  updateEditFieldCommit(selectedKey, {
                                    fontSize: (selectedCfg.fontSize ?? 13) + 1,
                                  })
                                }
                                className="rounded bg-neutral-700 px-2 py-0.5 font-bold text-white hover:bg-neutral-600"
                              >
                                +1
                              </button>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <span className="text-slate-400">Lebar (%):</span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateEditFieldCommit(selectedKey, {
                                    maxWidth: round2(
                                      Math.max(4, (selectedCfg.maxWidth ?? 20) - 2),
                                    ),
                                  })
                                }
                                className="rounded bg-neutral-700 px-2 py-0.5 font-bold text-white hover:bg-neutral-600"
                              >
                                -2
                              </button>
                              <input
                                type="number"
                                step="1"
                                min="4"
                                max="100"
                                value={selectedCfg.maxWidth ?? 20}
                                onChange={(e) =>
                                  updateEditFieldCommit(selectedKey, {
                                    maxWidth: clamp(
                                      Number(e.target.value) || 4,
                                      4,
                                      100,
                                    ),
                                  })
                                }
                                className="w-14 rounded bg-neutral-900 border border-neutral-700 px-1.5 py-0.5 text-center font-bold text-white"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  updateEditFieldCommit(selectedKey, {
                                    maxWidth: round2(
                                      Math.min(100, (selectedCfg.maxWidth ?? 20) + 2),
                                    ),
                                  })
                                }
                                className="rounded bg-neutral-700 px-2 py-0.5 font-bold text-white hover:bg-neutral-600"
                              >
                                +2
                              </button>
                            </div>

                            <div className="flex items-center gap-1">
                              <span className="text-slate-400">Rata:</span>
                              {(["right", "center", "left"] as const).map((al) => (
                                <button
                                  key={al}
                                  type="button"
                                  onClick={() =>
                                    updateEditFieldCommit(selectedKey, { align: al })
                                  }
                                  className={`rounded px-2 py-0.5 font-bold uppercase ${
                                    (selectedCfg.align || "center") === al
                                      ? "bg-blue-600 text-white"
                                      : "bg-neutral-700 text-slate-300 hover:bg-neutral-600"
                                  }`}
                                >
                                  {al === "right"
                                    ? "Kanan"
                                    : al === "center"
                                      ? "Tengah"
                                      : "Kiri"}
                                </button>
                              ))}
                            </div>

                            <label className="flex items-center gap-1.5">
                              <span className="text-slate-400">Warna:</span>
                              <input
                                type="color"
                                value={
                                  /^#[0-9a-fA-F]{6}$/.test(selectedCfg.color || "")
                                    ? selectedCfg.color
                                    : "#000000"
                                }
                                onChange={(e) =>
                                  updateEditFieldCommit(selectedKey, {
                                    color: e.target.value,
                                  })
                                }
                                className="h-6 w-7 cursor-pointer rounded border border-neutral-700 bg-neutral-900 p-0.5"
                              />
                            </label>

                            <span className="text-[10px] text-slate-500">
                              Font: {selectedCfg.fontFamily || OFFLINE_DEFAULT_FONT_FAMILY}
                            </span>
                          </>
                        )}

                        <div className="ml-auto flex items-center gap-1.5 text-[10px] text-slate-400">
                          <span>Offset(mm):</span>
                          <input
                            type="number"
                            step="0.5"
                            value={editOffsetX}
                            onChange={(e) => {
                              setEditOffsetX(Number(e.target.value) || 0);
                              setEditDirty(true);
                            }}
                            title="Offset X (mm)"
                            className="w-12 rounded bg-neutral-900 border border-neutral-700 px-1 py-0.5 text-center font-bold text-white"
                          />
                          <input
                            type="number"
                            step="0.5"
                            value={editOffsetY}
                            onChange={(e) => {
                              setEditOffsetY(Number(e.target.value) || 0);
                              setEditDirty(true);
                            }}
                            title="Offset Y (mm)"
                            className="w-12 rounded bg-neutral-900 border border-neutral-700 px-1 py-0.5 text-center font-bold text-white"
                          />
                        </div>
                      </div>
                    )}

                    {/* Row 3: Quick field selector chips + shortcut hint */}
                    <div className="border-t border-neutral-700/60 bg-neutral-900/70 px-4 py-2 space-y-1.5">
                      <div className="flex flex-wrap gap-1">
                        {editingVisibleKeys.map((k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setSelectedKey(k)}
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition ${
                              selectedKey === k
                                ? "bg-blue-600 text-white"
                                : "bg-neutral-800 text-slate-300 hover:bg-neutral-700 hover:text-white"
                            }`}
                          >
                            {getOfflineFieldDisplayLabel(k, item.texts)}
                          </button>
                        ))}
                      </div>
                      <p className="text-[10px] text-slate-400">
                        💡 Drag elemen langsung di kertas atau tekan Panah keyboard (Shift = 5× cepat) ·{" "}
                        <kbd className="rounded bg-neutral-800 px-1 text-slate-200">Ctrl+S</kbd> Simpan ·{" "}
                        <kbd className="rounded bg-neutral-800 px-1 text-slate-200">Ctrl+Z</kbd> Undo ·{" "}
                        Perubahan hanya berlaku untuk <strong>{item.nama}</strong> (tidak mengubah santri lain).
                      </p>
                    </div>
                  </div>
                )}

                {/* Wrapper ukuran preview di layar; saat print menjadi tepat 215x330mm */}
                <div
                  className="offline-bulk-reset mx-auto print:mx-0"
                  style={{
                    width: `${OFFLINE_STAGE_W_MM * previewScale}mm`,
                    height: `${OFFLINE_STAGE_H_MM * previewScale}mm`,
                  }}
                >
                  <div
                    className={`offline-bulk-page relative overflow-hidden bg-white shadow-2xl shadow-black/60 ${
                      isEditing ? "ring-2 ring-blue-500" : ""
                    }`}
                    style={{
                      width: `${OFFLINE_STAGE_W_MM}mm`,
                      height: `${OFFLINE_STAGE_H_MM}mm`,
                      transform: `scale(${previewScale})`,
                      transformOrigin: "top left",
                    }}
                  >
                    <SyahadahOfflineStage
                      texts={item.texts}
                      qrDataUrl={item.qrDataUrl}
                      qrUrl={item.qrUrl}
                      signatureUrl={item.signatureUrl}
                      isMusyarokah={item.isMusyarokah}
                      isHufadz={item.isHufadz}
                      template={activeTemplate}
                      showBackground
                      hideBackgroundOnPrint={false}
                      applyOffset={applyOffset}
                      showQrPlaceholder={false}
                      slotCount={item.slotCount}
                      editable={isEditing}
                      selectedKey={isEditing ? selectedKey : null}
                      onSelectKey={isEditing ? setSelectedKey : undefined}
                      onFieldMove={
                        isEditing
                          ? (key, x, y) => updateEditFieldLive(key, { x, y })
                          : undefined
                      }
                      onFieldDragEnd={
                        isEditing
                          ? () => pushEditHistory(editPositionsRef.current)
                          : undefined
                      }
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
