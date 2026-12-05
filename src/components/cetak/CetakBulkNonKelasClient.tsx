"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import {
  NON_KELAS_H_MM,
  NON_KELAS_KEY_CAC,
  NON_KELAS_W_MM,
  defaultNonKelasPositions,
  getNonKelasFieldSchema,
  type NonKelasFieldCfg,
} from "@/lib/syahadah-non-kelas";
import SyahadahNonKelasStage from "@/components/cetak/SyahadahNonKelasStage";
import type {
  BulkNonKelasPrintResult,
  NonKelasPrintItem,
} from "@/lib/syahadah-non-kelas-data";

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

type PositionsMap = Record<string, Partial<NonKelasFieldCfg>>;
type ViewMode = "batch" | "kategori" | "all";

const BULK_NON_KELAS_PRINT_CSS = `
  .nonkelas-stage-field.is-editable {
    transition: outline 0.12s ease, outline-offset 0.12s ease;
    cursor: move;
  }
  .nonkelas-stage-field.is-editable:hover {
    outline: 2px dashed rgba(59, 130, 246, 0.55);
    outline-offset: 2px;
  }
  .nonkelas-stage-field.is-selected {
    outline: 2.5px solid #2563eb !important;
    outline-offset: 3px !important;
    z-index: 20 !important;
  }
  .nonkelas-field-badge {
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
      size: ${NON_KELAS_W_MM}mm ${NON_KELAS_H_MM}mm;
      margin: 0;
    }

    html, body {
      background: white !important;
      margin: 0 !important;
      padding: 0 !important;
      width: ${NON_KELAS_W_MM}mm !important;
      height: auto !important;
      overflow: visible !important;
    }

    .no-print,
    .editor-crosshair,
    .nonkelas-field-badge,
    aside,
    footer,
    header,
    nav {
      display: none !important;
    }

    .nonkelas-bulk-reset {
      margin: 0 !important;
      padding: 0 !important;
      max-width: none !important;
      width: auto !important;
      background: white !important;
      border: none !important;
      box-shadow: none !important;
      display: block !important;
    }

    .nonkelas-bulk-item {
      page-break-after: always;
      break-after: page;
    }

    .nonkelas-bulk-item:last-child {
      page-break-after: auto;
      break-after: auto;
    }

    .nonkelas-bulk-page {
      width: ${NON_KELAS_W_MM}mm !important;
      height: ${NON_KELAS_H_MM}mm !important;
      margin: 0 !important;
      padding: 0 !important;
      box-shadow: none !important;
      transform: none !important;
      overflow: hidden !important;
    }

    .nonkelas-bg-print-hidden {
      display: none !important;
    }

    .nonkelas-stage-field,
    .nonkelas-stage-field:hover,
    .nonkelas-stage-field.is-selected {
      outline: none !important;
      outline-offset: 0 !important;
      cursor: default !important;
    }
  }
`;

export default function CetakBulkNonKelasClient({
  data,
  backHref = "/admin/syahadah-non-kelas",
  backLabel = "← Syahadah Non-Kelas",
}: {
  data: BulkNonKelasPrintResult;
  backHref?: string;
  backLabel?: string;
}) {
  const [itemsState, setItemsState] = useState<NonKelasPrintItem[]>(data.items);
  const isCacOnly =
    data.jenisFilter === "cac" || data.jenisFilter === NON_KELAS_KEY_CAC;
  const hasCacItems = useMemo(
    () => itemsState.some((it) => it.programKey === NON_KELAS_KEY_CAC),
    [itemsState],
  );
  const hasNonCacItems = useMemo(
    () => itemsState.some((it) => it.programKey !== NON_KELAS_KEY_CAC),
    [itemsState],
  );

  // Untuk CAC-only: default tidak menyertakan desain (kertas pre-printed).
  // Untuk non-kelas lainnya: default menyertakan desain; jika campuran dengan CAC,
  // tersedia opsi terpisah agar CAC tetap bisa pre-printed saat cetak global.
  const [cetakDenganDesain, setCetakDenganDesain] = useState<boolean>(!isCacOnly);
  const [cacDenganDesain, setCacDenganDesain] = useState<boolean>(false);
  const [applyOffset, setApplyOffset] = useState<boolean>(true);
  const [previewScale, setPreviewScale] = useState<number>(0.55);

  // Mode batching dinamis / per kategori / semua
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    data.items.length > 30 ? "batch" : "all",
  );
  const [batchSize, setBatchSize] = useState<number>(30);
  const [batchSizeInput, setBatchSizeInput] = useState<string>("30");
  const [activeBatchIdx, setActiveBatchIdx] = useState<number>(0);
  const [activeCategoryKey, setActiveCategoryKey] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Penanda batch/kategori sudah dicetak (tersimpan di localStorage)
  const storageKey = useMemo(
    () =>
      `syahadah-nonkelas-bulk-printed:${data.jenisFilter}:${data.items.length}`,
    [data.jenisFilter, data.items.length],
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
      /* abaikan */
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

  // Inline Editor state (1 penerima aktif pada satu waktu)
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>("nama");
  const [stepSize, setStepSize] = useState<number>(1);
  const [editPositions, setEditPositions] = useState<PositionsMap>({});
  const [editOffsetX, setEditOffsetX] = useState<number>(0);
  const [editOffsetY, setEditOffsetY] = useState<number>(0);
  const [editHistory, setEditHistory] = useState<{
    stack: PositionsMap[];
    index: number;
  }>({ stack: [], index: 0 });
  const [editDirty, setEditDirty] = useState<boolean>(false);
  const [savingItem, setSavingItem] = useState<boolean>(false);
  const [resettingItem, setResettingItem] = useState<boolean>(false);

  const editPositionsRef = useRef(editPositions);
  editPositionsRef.current = editPositions;

  // Daftar kategori unik sesuai urutan muncul di itemsState
  const categoryGroups = useMemo(() => {
    const groups: Array<{
      programKey: string;
      label: string;
      count: number;
      startIndex: number;
    }> = [];
    const byKey = new Map<string, (typeof groups)[number]>();
    itemsState.forEach((it, idx) => {
      let g = byKey.get(it.programKey);
      if (!g) {
        g = {
          programKey: it.programKey,
          label: it.jenisLabel,
          count: 0,
          startIndex: idx,
        };
        byKey.set(it.programKey, g);
        groups.push(g);
      }
      g.count++;
    });
    return groups;
  }, [itemsState]);

  useEffect(() => {
    if (!activeCategoryKey && categoryGroups.length > 0) {
      setActiveCategoryKey(categoryGroups[0].programKey);
    }
  }, [activeCategoryKey, categoryGroups]);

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

  // Daftar item yang sedang tampil di layar & akan dicetak
  const displayedEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return itemsState
        .map((item, globalIndex) => ({ item, globalIndex }))
        .filter(
          ({ item }) =>
            item.nama.toLowerCase().includes(q) ||
            item.jenisLabel.toLowerCase().includes(q) ||
            (item.subtitle || "").toLowerCase().includes(q),
        );
    }
    if (viewMode === "batch" && batches.length > 0) {
      const cur = batches[Math.min(activeBatchIdx, batches.length - 1)];
      return itemsState
        .slice(cur.start, cur.end)
        .map((item, i) => ({ item, globalIndex: cur.start + i }));
    }
    if (viewMode === "kategori" && activeCategoryKey) {
      return itemsState
        .map((item, globalIndex) => ({ item, globalIndex }))
        .filter(({ item }) => item.programKey === activeCategoryKey);
    }
    return itemsState.map((item, globalIndex) => ({ item, globalIndex }));
  }, [itemsState, searchQuery, viewMode, batches, activeBatchIdx, activeCategoryKey]);

  const activePrintTrackKey = useMemo(() => {
    if (searchQuery.trim()) return null;
    if (viewMode === "batch" && batches[activeBatchIdx]) {
      return batches[activeBatchIdx].key;
    }
    if (viewMode === "kategori" && activeCategoryKey) {
      return `kategori:${activeCategoryKey}`;
    }
    return null;
  }, [searchQuery, viewMode, batches, activeBatchIdx, activeCategoryKey]);

  const activePrintLabel = useMemo(() => {
    if (searchQuery.trim()) {
      return `Cetak Hasil Pencarian (${displayedEntries.length})`;
    }
    if (viewMode === "batch" && batches[activeBatchIdx]) {
      const b = batches[activeBatchIdx];
      return `Cetak Batch ${b.idx + 1} · #${b.start + 1}–${b.end} (${b.count})`;
    }
    if (viewMode === "kategori") {
      const g = categoryGroups.find((c) => c.programKey === activeCategoryKey);
      if (g) return `Cetak ${g.label} (${g.count})`;
    }
    return `Cetak Semua (${displayedEntries.length})`;
  }, [
    searchQuery,
    viewMode,
    batches,
    activeBatchIdx,
    categoryGroups,
    activeCategoryKey,
    displayedEntries.length,
  ]);

  const editingItem = useMemo(
    () => itemsState.find((i) => i.id === editingItemId) ?? null,
    [itemsState, editingItemId],
  );

  const editingSchema = useMemo(
    () => (editingItem ? getNonKelasFieldSchema(editingItem.programKey) : []),
    [editingItem],
  );

  const editingVisibleKeys = useMemo(
    () => editingSchema.map((s) => s.key),
    [editingSchema],
  );

  const startEditItem = useCallback(
    (item: NonKelasPrintItem) => {
      if (editingItemId === item.id) {
        if (
          editDirty &&
          !window.confirm(
            "Perubahan layout santri ini belum disimpan. Tutup editor tanpa menyimpan?",
          )
        ) {
          return;
        }
        setEditingItemId(null);
        setEditDirty(false);
        return;
      }
      if (
        editingItemId &&
        editDirty &&
        !window.confirm(
          "Perubahan layout santri sebelumnya belum disimpan. Pindah ke santri ini tanpa menyimpan?",
        )
      ) {
        return;
      }
      const initialPos: PositionsMap = {
        ...defaultNonKelasPositions(item.programKey),
        ...(item.template?.fieldPositions || {}),
      };
      setEditingItemId(item.id);
      setEditPositions(initialPos);
      setEditOffsetX(Number(item.template?.offsetX) || 0);
      setEditOffsetY(Number(item.template?.offsetY) || 0);
      setEditHistory({ stack: [initialPos], index: 0 });
      setSelectedKey("nama");
      setEditDirty(false);
    },
    [editingItemId, editDirty],
  );

  const pushEditHistory = useCallback((snapshot: PositionsMap) => {
    setEditHistory((h) => {
      const trimmed = h.stack.slice(0, h.index + 1);
      const nextStack = [...trimmed, snapshot].slice(-60);
      return { stack: nextStack, index: nextStack.length - 1 };
    });
  }, []);

  const commitEditPositions = useCallback(
    (next: PositionsMap) => {
      setEditPositions(next);
      pushEditHistory(next);
      setEditDirty(true);
    },
    [pushEditHistory],
  );

  const updateEditFieldLive = useCallback(
    (key: string, patch: Partial<NonKelasFieldCfg>) => {
      const prev = editPositionsRef.current;
      setEditPositions({
        ...prev,
        [key]: { ...(prev[key] || {}), ...patch },
      });
      setEditDirty(true);
    },
    [],
  );

  const updateEditFieldCommit = useCallback(
    (key: string, patch: Partial<NonKelasFieldCfg>) => {
      const prev = editPositionsRef.current;
      commitEditPositions({
        ...prev,
        [key]: { ...(prev[key] || {}), ...patch },
      });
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

  const handleSaveItemLayout = useCallback(async () => {
    if (!editingItem) return;
    setSavingItem(true);
    try {
      const res = await fetch("/api/admin/syahadah-non-kelas/item-layout", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: editingItem.id,
          fieldPositions: editPositionsRef.current,
          offsetX: editOffsetX,
          offsetY: editOffsetY,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Gagal menyimpan layout santri");
      }
      const savedPositions = {
        ...defaultNonKelasPositions(editingItem.programKey),
        ...editPositionsRef.current,
      } as Record<string, NonKelasFieldCfg>;
      setItemsState((prev) =>
        prev.map((it) =>
          it.id === editingItem.id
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
      setSavingItem(false);
    }
  }, [editingItem, editOffsetX, editOffsetY]);

  const handleResetItemLayout = useCallback(async () => {
    if (!editingItem) return;
    if (
      !window.confirm(
        `Kembalikan posisi syahadah ${editingItem.nama} ke template default ${editingItem.jenisLabel}?`,
      )
    ) {
      return;
    }
    setResettingItem(true);
    try {
      const res = await fetch(
        `/api/admin/syahadah-non-kelas/item-layout?itemId=${encodeURIComponent(editingItem.id)}`,
        { method: "DELETE" },
      );
      if (!res.ok) throw new Error("Gagal mereset layout santri");

      const basePos: Record<string, NonKelasFieldCfg> = {
        ...defaultNonKelasPositions(editingItem.programKey),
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
          it.id === editingItem.id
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
      toast.success(`Layout ${editingItem.nama} dikembalikan ke template kategori`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Gagal mereset layout");
    } finally {
      setResettingItem(false);
    }
  }, [editingItem]);

  // Keyboard shortcuts saat 1 item sedang dalam mode editor
  useEffect(() => {
    if (!editingItem) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSaveItemLayout();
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
      const dxPct = (deltaMm / NON_KELAS_W_MM) * 100;
      const dyPct = (deltaMm / NON_KELAS_H_MM) * 100;

      const prev = editPositionsRef.current;
      const cur = prev[selectedKey] || { x: 50, y: 50, fontSize: 16 };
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
    handleSaveItemLayout,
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
        `Anda akan mengirim ${displayedEntries.length} lembar F4 Landscape sekaligus ke driver printer. Disarankan memakai mode Per Batch (mis. 25–50 lembar) agar spooler tidak macet. Tetap lanjutkan cetak semua?`,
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

  const selectedMeta = selectedKey
    ? editingSchema.find((s) => s.key === selectedKey) || null
    : null;
  const selectedCfg = selectedKey ? editPositions[selectedKey] || {} : null;
  const selectedIsImage =
    selectedMeta?.kind === "qr" ||
    selectedMeta?.kind === "signature" ||
    selectedMeta?.kind === "stamp";
  const selectedXMm = selectedCfg
    ? round2(((selectedCfg.x ?? 50) / 100) * NON_KELAS_W_MM)
    : 0;
  const selectedYMm = selectedCfg
    ? round2(((selectedCfg.y ?? 50) / 100) * NON_KELAS_H_MM)
    : 0;
  const selectedImgMm = selectedCfg
    ? round2(((selectedCfg.maxWidth ?? 12) / 100) * NON_KELAS_W_MM)
    : 35;

  const printedBatchCount = useMemo(
    () => batches.filter((b) => printedMap[b.key]).length,
    [batches, printedMap],
  );
  const printedCategoryCount = useMemo(
    () =>
      categoryGroups.filter((g) => printedMap[`kategori:${g.programKey}`])
        .length,
    [categoryGroups, printedMap],
  );

  // Tentukan apakah item tertentu menyembunyikan background saat print
  const shouldHideBgOnPrint = (item: NonKelasPrintItem): boolean => {
    if (item.programKey === NON_KELAS_KEY_CAC) {
      return isCacOnly ? !cetakDenganDesain : !cacDenganDesain;
    }
    return !cetakDenganDesain;
  };

  return (
    <div className="min-h-screen bg-[#111] text-white print:bg-white print:text-black nonkelas-bulk-reset">
      <style>{BULK_NON_KELAS_PRINT_CSS}</style>

      {/* Sticky Toolbar */}
      <div className="no-print sticky top-0 z-30 border-b border-neutral-800 bg-neutral-900/95 backdrop-blur px-4 py-3">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href={backHref}
              className="rounded-full border border-neutral-600 bg-neutral-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-neutral-700"
            >
              {backLabel}
            </Link>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
                  F4 Landscape
                </span>
                <h1 className="text-sm font-bold text-white">
                  {data.scopeLabel} — {itemsState.length} Lembar
                </h1>
              </div>
              <p className="text-[11px] text-slate-400">
                Ukuran {NON_KELAS_W_MM}×{NON_KELAS_H_MM}mm ·{" "}
                {isCacOnly
                  ? cetakDenganDesain
                    ? "CAC Dengan Desain: background template AKAN ikut tercetak"
                    : "CAC Tanpa Desain (Pre-Printed): hanya Nama Lengkap, Tanggal, & QR"
                  : cetakDenganDesain
                    ? "Desain background AKAN ikut tercetak"
                    : "Tanpa desain (Pre-Printed: hanya teks/QR/TTD)"}{" "}
                · Skala 100% Landscape
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Toggle desain utama */}
            <label
              className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold cursor-pointer transition ${
                cetakDenganDesain
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                  : "border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
              }`}
            >
              <input
                type="checkbox"
                checked={cetakDenganDesain}
                onChange={(e) => setCetakDenganDesain(e.target.checked)}
              />
              <span>
                {isCacOnly
                  ? cetakDenganDesain
                    ? "Sertakan desain CAC (Aktif)"
                    : "Sertakan desain CAC (Nonaktif · Pre-Printed)"
                  : cetakDenganDesain
                    ? "Sertakan desain (Aktif)"
                    : "Sertakan desain (Nonaktif)"}
              </span>
            </label>

            {/* Jika campuran mengandung CAC + non-CAC, beri kontrol khusus desain CAC */}
            {!isCacOnly && hasCacItems && hasNonCacItems && (
              <label
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold cursor-pointer transition ${
                  cacDenganDesain
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                    : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                }`}
              >
                <input
                  type="checkbox"
                  checked={cacDenganDesain}
                  onChange={(e) => setCacDenganDesain(e.target.checked)}
                />
                <span>
                  CAC: {cacDenganDesain ? "Dengan Desain" : "Tanpa Desain"}
                </span>
              </label>
            )}

            <label className="flex items-center gap-1.5 rounded-full border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-xs font-semibold text-slate-200 cursor-pointer hover:bg-neutral-700">
              <input
                type="checkbox"
                checked={applyOffset}
                onChange={(e) => setApplyOffset(e.target.checked)}
              />
              <span>Offset printer</span>
            </label>

            {(isCacOnly || hasCacItems) && (
              <a
                href="/cetak-non-kelas/stiker-cac"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
              >
                🏷️ Stiker QR &amp; Tgl CAC
              </a>
            )}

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

        {/* Baris 2: Mode Batch / Kategori / Semua + Pencarian + Zoom */}
        <div className="mx-auto mt-3 flex max-w-6xl flex-wrap items-center justify-between gap-2.5 border-t border-neutral-800 pt-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full bg-neutral-950 p-0.5 border border-neutral-700">
              {(
                [
                  { id: "batch" as const, label: `📦 Per Batch (${batches.length})` },
                  ...(categoryGroups.length > 1
                    ? [
                        {
                          id: "kategori" as const,
                          label: `🏷️ Per Kategori (${categoryGroups.length})`,
                        },
                      ]
                    : []),
                  { id: "all" as const, label: `📄 Semua (${itemsState.length})` },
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
                placeholder="🔍 Cari nama santri / kategori..."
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

      {/* Warning jika mode Semua & > 50 lembar */}
      {viewMode === "all" && !searchQuery.trim() && itemsState.length > 50 && (
        <div className="no-print mx-auto mt-3 max-w-6xl px-4">
          <div className="rounded-2xl border border-sky-500/40 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-200 flex flex-wrap items-center justify-between gap-2">
            <span>
              💡 Total <strong>{itemsState.length} lembar</strong>. Disarankan mencetak menggunakan mode{" "}
              <strong>Per Batch</strong> atau <strong>Per Kategori</strong> agar driver printer tetap stabil.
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

      {/* Panel Navigasi Batch */}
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

      {/* Panel Navigasi Per Kategori */}
      {viewMode === "kategori" && !searchQuery.trim() && categoryGroups.length > 0 && (
        <div className="no-print mx-auto mt-4 max-w-6xl px-4">
          <div className="rounded-2xl border border-neutral-800 bg-neutral-900/80 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-bold text-white">
                  Pilih Kategori untuk Dicetak
                </span>
                <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                  ✓ {printedCategoryCount}/{categoryGroups.length} kategori tercetak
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
                    ? "✓ Kategori Ini Sudah Dicetak"
                    : "Tandai Kategori Ini Tercetak"}
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {categoryGroups.map((g) => {
                const isActive = g.programKey === activeCategoryKey;
                const isDone = Boolean(printedMap[`kategori:${g.programKey}`]);
                return (
                  <button
                    key={g.programKey}
                    type="button"
                    onClick={() => setActiveCategoryKey(g.programKey)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold border transition ${
                      isActive
                        ? "bg-blue-600 text-white border-blue-500 shadow"
                        : isDone
                          ? "bg-emerald-950/60 text-emerald-300 border-emerald-700/50 hover:bg-emerald-900/60"
                          : "bg-neutral-800 text-slate-200 border-neutral-700 hover:bg-neutral-700"
                    }`}
                  >
                    {isDone && <span>✓</span>}
                    <span>{g.label}</span>
                    <span className="text-[10px] opacity-80">({g.count})</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Ringkasan kategori saat mode Semua */}
      {viewMode === "all" && !searchQuery.trim() && categoryGroups.length > 1 && (
        <div className="no-print mx-auto mt-4 max-w-6xl px-4">
          <div className="flex flex-wrap gap-1.5">
            {categoryGroups.map((s) => (
              <button
                key={s.programKey}
                type="button"
                onClick={() => {
                  setActiveCategoryKey(s.programKey);
                  setViewMode("kategori");
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-neutral-700 bg-neutral-800 px-3 py-1 text-xs text-slate-200 hover:bg-neutral-700 transition"
                title="Klik untuk fokus cetak kategori ini"
              >
                <strong className="text-white">{s.label}</strong>
                <span className="text-emerald-400 font-bold">{s.count}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {displayedEntries.length === 0 ? (
        <div className="no-print mx-auto my-20 max-w-md rounded-3xl border border-neutral-800 bg-neutral-900 p-8 text-center">
          <p className="text-lg font-bold text-white">
            {searchQuery.trim()
              ? "Santri tidak ditemukan"
              : "Belum ada data syahadah non-kelas siap cetak"}
          </p>
          <p className="mt-2 text-xs text-slate-400">
            {searchQuery.trim()
              ? `Tidak ada data yang cocok dengan "${searchQuery}".`
              : "Pastikan peserta/pengurus/juara untuk periode aktif sudah tercatat di menu masing-masing."}
          </p>
          <div className="mt-5 flex justify-center gap-2">
            {searchQuery.trim() ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="rounded-full bg-sky-600 px-5 py-2 text-xs font-bold text-white hover:bg-sky-500"
              >
                Hapus Pencarian
              </button>
            ) : (
              <Link
                href={backHref}
                className="rounded-full border border-neutral-700 px-5 py-2 text-xs font-bold text-slate-300 hover:bg-neutral-800"
              >
                {backLabel}
              </Link>
            )}
          </div>
        </div>
      ) : (
        <div className="nonkelas-bulk-reset mx-auto py-6 px-4 print:p-0 space-y-6 print:space-y-0">
          {displayedEntries.map(({ item, globalIndex }, listIdx) => {
            const prev = listIdx > 0 ? displayedEntries[listIdx - 1].item : null;
            const isNewSection = !prev || prev.programKey !== item.programKey;
            const isEditing = editingItemId === item.id;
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
                key={item.id}
                className="nonkelas-bulk-reset nonkelas-bulk-item"
              >
                {isNewSection && (
                  <div className="no-print mx-auto mb-3 mt-4 max-w-5xl flex items-center justify-between rounded-xl border border-neutral-700 bg-neutral-800/90 px-4 py-2 text-xs">
                    <span className="font-bold text-white">
                      📄 {item.jenisLabel}
                    </span>
                    <span className="text-slate-400">
                      Mulai lembar #{globalIndex + 1}
                    </span>
                  </div>
                )}

                <div className="no-print mx-auto mb-2 flex max-w-5xl flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-400">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <strong className="text-slate-200">#{globalIndex + 1}</strong>
                    <span>·</span>
                    <strong className="text-white text-xs">{item.nama}</strong>
                    {item.subtitle && <span>· {item.subtitle}</span>}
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
                    {item.singlePrintHref && (
                      <Link
                        href={item.singlePrintHref}
                        target="_blank"
                        className="text-sky-400 hover:underline"
                      >
                        Buka satuan ↗
                      </Link>
                    )}
                  </div>
                </div>

                {/* Panel Inline Editor Khusus Santri Ini */}
                {isEditing && (
                  <div className="no-print mx-auto mb-3 max-w-5xl overflow-hidden rounded-2xl border border-blue-500/40 bg-neutral-800/95 shadow-2xl shadow-black/40">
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

                      {selectedKey && selectedMeta && selectedCfg ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md border border-blue-500/30 bg-blue-600/15 px-2 py-0.5 text-[11px] font-bold text-blue-300">
                            {selectedMeta.label}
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
                                      clamp((mm / NON_KELAS_W_MM) * 100, 0, 100),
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
                                      clamp((mm / NON_KELAS_H_MM) * 100, 0, 100),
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
                          onClick={handleResetItemLayout}
                          disabled={resettingItem}
                          className="rounded-lg px-2.5 py-1 text-[11px] font-bold text-amber-400 hover:bg-neutral-700 hover:text-amber-300 disabled:opacity-40"
                        >
                          {resettingItem ? "Mereset..." : "⟲ Reset ke Template"}
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveItemLayout}
                          disabled={savingItem}
                          className="rounded-lg bg-emerald-600 px-3.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-500 disabled:opacity-50 shadow"
                        >
                          {savingItem ? "Menyimpan..." : "💾 Simpan Santri Ini"}
                        </button>
                      </div>
                    </div>

                    {selectedKey && selectedMeta && selectedCfg && (
                      <div className="flex flex-wrap items-center gap-3 border-t border-neutral-700/60 bg-neutral-900/50 px-4 py-2 text-[11px] text-slate-300">
                        {selectedIsImage ? (
                          <div className="flex items-center gap-1.5">
                            <span className="text-slate-400">Ukuran (mm):</span>
                            <button
                              type="button"
                              onClick={() =>
                                updateEditFieldCommit(selectedKey, {
                                  maxWidth: round2(
                                    (Math.max(10, selectedImgMm - 1) /
                                      NON_KELAS_W_MM) *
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
                              min="10"
                              max="150"
                              value={Math.round(selectedImgMm)}
                              onChange={(e) => {
                                const mm = Math.max(10, Number(e.target.value) || 10);
                                updateEditFieldCommit(selectedKey, {
                                  maxWidth: round2((mm / NON_KELAS_W_MM) * 100),
                                });
                              }}
                              className="w-14 rounded bg-neutral-900 border border-neutral-700 px-1.5 py-0.5 text-center font-bold text-white"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateEditFieldCommit(selectedKey, {
                                  maxWidth: round2(
                                    (Math.min(150, selectedImgMm + 1) /
                                      NON_KELAS_W_MM) *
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
                                      6,
                                      (selectedCfg.fontSize ?? 16) - 1,
                                    ),
                                  })
                                }
                                className="rounded bg-neutral-700 px-2 py-0.5 font-bold text-white hover:bg-neutral-600"
                              >
                                -1
                              </button>
                              <input
                                type="number"
                                min="6"
                                step="0.5"
                                value={selectedCfg.fontSize ?? 16}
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
                                    fontSize: (selectedCfg.fontSize ?? 16) + 1,
                                  })
                                }
                                className="rounded bg-neutral-700 px-2 py-0.5 font-bold text-white hover:bg-neutral-600"
                              >
                                +1
                              </button>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <span className="text-slate-400">Lebar (%):</span>
                              <input
                                type="number"
                                step="2"
                                min="8"
                                max="100"
                                value={selectedCfg.maxWidth ?? 60}
                                onChange={(e) =>
                                  updateEditFieldCommit(selectedKey, {
                                    maxWidth: clamp(
                                      Number(e.target.value) || 8,
                                      8,
                                      100,
                                    ),
                                  })
                                }
                                className="w-14 rounded bg-neutral-900 border border-neutral-700 px-1.5 py-0.5 text-center font-bold text-white"
                              />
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

                    <div className="border-t border-neutral-700/60 bg-neutral-900/70 px-4 py-2 space-y-1.5">
                      <div className="flex flex-wrap gap-1">
                        {editingSchema.map((meta) => (
                          <button
                            key={meta.key}
                            type="button"
                            onClick={() => setSelectedKey(meta.key)}
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition ${
                              selectedKey === meta.key
                                ? "bg-blue-600 text-white"
                                : "bg-neutral-800 text-slate-300 hover:bg-neutral-700 hover:text-white"
                            }`}
                          >
                            {meta.label}
                          </button>
                        ))}
                      </div>
                      <p className="text-[10px] text-slate-400">
                        💡 Drag elemen di kertas atau tekan Panah keyboard (Shift = 5× cepat) ·{" "}
                        <kbd className="rounded bg-neutral-800 px-1 text-slate-200">Ctrl+S</kbd> Simpan ·{" "}
                        <kbd className="rounded bg-neutral-800 px-1 text-slate-200">Ctrl+Z</kbd> Undo ·{" "}
                        Perubahan hanya berlaku untuk <strong>{item.nama}</strong>.
                      </p>
                    </div>
                  </div>
                )}

                <div
                  className="nonkelas-bulk-reset mx-auto print:mx-0"
                  style={{
                    width: `${NON_KELAS_W_MM * previewScale}mm`,
                    height: `${NON_KELAS_H_MM * previewScale}mm`,
                  }}
                >
                  <div
                    className={`nonkelas-bulk-page relative overflow-hidden bg-white shadow-2xl shadow-black/60 ${
                      isEditing ? "ring-2 ring-blue-500" : ""
                    }`}
                    style={{
                      width: `${NON_KELAS_W_MM}mm`,
                      height: `${NON_KELAS_H_MM}mm`,
                      transform: `scale(${previewScale})`,
                      transformOrigin: "top left",
                    }}
                  >
                    <SyahadahNonKelasStage
                      programKey={item.programKey}
                      texts={item.texts}
                      qrUrl={item.qrUrl}
                      signatureUrl={item.signatureUrl}
                      stampUrl={item.stampUrl}
                      template={activeTemplate}
                      showBackground
                      hideBackgroundOnPrint={shouldHideBgOnPrint(item)}
                      applyOffset={applyOffset}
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
