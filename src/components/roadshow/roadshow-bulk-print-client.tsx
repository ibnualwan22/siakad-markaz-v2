"use client";

import React, { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import Link from "next/link";
import { Download, FileImage, FileText, Loader2, Printer } from "lucide-react";
import { SyahadahDocument } from "@/components/syahadah-document";
import type { LayoutData } from "@/lib/syahadah-layout";
import {
  downloadBatchSyahadahPdf,
  downloadBatchSyahadahPngZip,
  downloadSyahadahPdf,
  downloadSyahadahPng,
} from "@/lib/syahadah-export";

type SyahadahDocData = ComponentProps<typeof SyahadahDocument>["data"];

type BatchProgress = {
  mode: "pdf" | "png";
  current: number;
  total: number;
  label: string;
};

export function RoadshowBulkPrintClient({
  title,
  items,
}: {
  title: string;
  items: Array<{
    santriId: string;
    qrUrl: string;
    data: SyahadahDocData;
    layout: LayoutData;
  }>;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const autoTriggeredRef = useRef(false);
  const [batchProgress, setBatchProgress] = useState<BatchProgress | null>(null);
  const [singleBusy, setSingleBusy] = useState<string | null>(null);
  const [exportError, setExportError] = useState("");

  const collectDocElements = useCallback(() => {
    const root = listRef.current;
    if (!root) return [];
    const results: Array<{
      santriId: string;
      el: HTMLElement;
      nama: string;
      program: string;
    }> = [];

    for (const item of items) {
      const wrapper = root.querySelector(
        `[data-santri-id="${CSS.escape(item.santriId)}"]`
      ) as HTMLElement | null;
      const docEl = wrapper?.querySelector(".doc-syahadah") as HTMLElement | null;
      if (docEl) {
        results.push({
          santriId: item.santriId,
          el: docEl,
          nama: item.data.masterSantri.nama,
          program: item.data.program.nama_indo,
        });
      }
    }
    return results;
  }, [items]);

  const handleBatchDownload = useCallback(
    async (mode: "pdf" | "png") => {
      if (batchProgress || singleBusy || items.length === 0) return;
      const targets = collectDocElements();
      if (targets.length === 0) {
        setExportError("Dokumen syahadah belum siap untuk diunduh.");
        return;
      }

      setExportError("");
      setBatchProgress({
        mode,
        current: 0,
        total: targets.length,
        label: "Menyiapkan aset & font...",
      });

      try {
        const baseName = `Syahadah-Roadshow-${title}`;
        if (mode === "pdf") {
          await downloadBatchSyahadahPdf(
            targets.map((t) => ({ el: t.el, label: t.nama })),
            baseName,
            (current, total, label) => {
              setBatchProgress({ mode: "pdf", current, total, label });
            }
          );
        } else {
          await downloadBatchSyahadahPngZip(
            targets.map((t) => ({
              el: t.el,
              filenameBase: `${t.nama}-${t.program}`,
              label: t.nama,
            })),
            baseName,
            (current, total, label) => {
              setBatchProgress({ mode: "png", current, total, label });
            }
          );
        }
      } catch (err) {
        console.error(`Batch ${mode.toUpperCase()} export failed:`, err);
        setExportError(
          `Gagal membuat batch ${mode.toUpperCase()}. Pastikan seluruh gambar template sudah termuat lalu coba lagi.`
        );
      } finally {
        setBatchProgress(null);
      }
    },
    [batchProgress, singleBusy, items.length, collectDocElements, title]
  );

  const handleSingleDownload = useCallback(
    async (santriId: string, nama: string, mode: "pdf" | "png") => {
      if (batchProgress || singleBusy) return;
      const wrapper = listRef.current?.querySelector(
        `[data-santri-id="${CSS.escape(santriId)}"]`
      ) as HTMLElement | null;
      const docEl = wrapper?.querySelector(".doc-syahadah") as HTMLElement | null;
      if (!docEl) return;

      setExportError("");
      setSingleBusy(`${santriId}:${mode}`);
      try {
        const fileBase = `Syahadah-Roadshow-${nama}`;
        if (mode === "pdf") {
          await downloadSyahadahPdf(docEl, fileBase, 3);
        } else {
          await downloadSyahadahPng(docEl, fileBase, 3);
        }
      } catch (err) {
        console.error(`Single ${mode.toUpperCase()} export failed:`, err);
        setExportError(`Gagal mengunduh ${mode.toUpperCase()} untuk ${nama}.`);
      } finally {
        setSingleBusy(null);
      }
    },
    [batchProgress, singleBusy]
  );

  useEffect(() => {
    if (autoTriggeredRef.current || items.length === 0) return;
    if (typeof window === "undefined") return;
    const auto = new URLSearchParams(window.location.search).get("auto");
    if (auto !== "pdf" && auto !== "png") return;

    autoTriggeredRef.current = true;
    const timer = setTimeout(() => {
      void handleBatchDownload(auto);
    }, 500);
    return () => clearTimeout(timer);
  }, [items.length, handleBatchDownload]);

  const isBusy = batchProgress !== null || singleBusy !== null;
  const progressPct =
    batchProgress && batchProgress.total > 0
      ? Math.round((batchProgress.current / batchProgress.total) * 100)
      : 0;

  return (
    <div className="roadshow-bulk-root min-h-screen bg-slate-900 py-6 px-3 print:bg-white print:p-0">
      <style>{`
        @page {
          size: 330mm 215mm;
          margin: 0;
        }
        @media print {
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          html, body {
            background: white !important;
            margin: 0 !important;
            padding: 0 !important;
            width: 330mm !important;
            height: auto !important;
            overflow: visible !important;
          }
          .no-print, aside, footer, header, nav, [data-rht-toaster] {
            display: none !important;
          }
          .roadshow-bulk-root, .roadshow-bulk-list {
            display: block !important;
            width: 330mm !important;
            margin: 0 !important;
            padding: 0 !important;
            min-height: 0 !important;
            background: white !important;
          }
          .roadshow-bulk-item {
            display: block !important;
            width: 330mm !important;
            height: 215mm !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: hidden !important;
            page-break-after: always !important;
            break-after: page !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
          .roadshow-bulk-item:last-child {
            page-break-after: auto !important;
            break-after: auto !important;
          }
          .container-syahadah {
            display: block !important;
            width: 330mm !important;
            height: 215mm !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: hidden !important;
            box-shadow: none !important;
            page-break-after: auto !important;
            break-after: auto !important;
          }
          .doc-syahadah {
            width: 330mm !important;
            height: 215mm !important;
            transform: none !important;
            margin: 0 !important;
            padding: 0 !important;
            box-shadow: none !important;
            overflow: hidden !important;
          }
        }
      `}</style>

      {/* Top Action Bar */}
      <div className="no-print sticky top-3 z-30 mx-auto mb-5 flex max-w-6xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-700/80 bg-slate-800/95 px-5 py-3.5 text-white shadow-xl backdrop-blur">
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
            Cetak &amp; Unduh Massal Syahadah Roadshow — F4 (330 × 215 mm)
          </div>
          <div className="truncate text-sm font-bold">
            {title} ({items.length} syahadah)
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/roadshow/syahadah"
            className="rounded-xl border border-slate-600 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
          >
            ← Kembali
          </Link>
          {items.length > 0 && (
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleBatchDownload("pdf")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
                title="Unduh 1 file PDF multi-halaman ukuran F4 Landscape (330 × 215 mm)"
              >
                {batchProgress?.mode === "pdf" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileText className="h-3.5 w-3.5" />
                )}
                <span>Unduh Batch PDF (F4)</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleBatchDownload("png")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
                title="Unduh paket ZIP berisi gambar PNG ukuran F4 untuk semua santri"
              >
                {batchProgress?.mode === "png" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileImage className="h-3.5 w-3.5" />
                )}
                <span>Unduh Batch PNG (ZIP)</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-bold text-slate-900 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Cetak ({items.length})</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Batch Progress Indicator */}
      {batchProgress && (
        <div className="no-print mx-auto mb-5 max-w-6xl rounded-2xl border border-emerald-500/40 bg-slate-800 px-5 py-4 text-white shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-2 font-bold text-emerald-300">
              <Loader2 className="h-4 w-4 animate-spin" />
              {batchProgress.mode === "pdf"
                ? "Membuat Batch PDF (F4 330 × 215 mm)..."
                : "Membuat Paket ZIP PNG (F4 330 × 215 mm)..."}
            </span>
            <span className="font-mono text-slate-300">
              {batchProgress.current} / {batchProgress.total} ({progressPct}%)
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-700">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="mt-1.5 truncate text-[11px] text-slate-400">
            Sedang memproses: {batchProgress.label}
          </div>
        </div>
      )}

      {/* Export Error */}
      {exportError && (
        <div className="no-print mx-auto mb-5 max-w-6xl rounded-xl border border-rose-500/40 bg-rose-950/70 px-4 py-3 text-xs font-semibold text-rose-200">
          {exportError}
        </div>
      )}

      {items.length === 0 ? (
        <div className="mx-auto max-w-md rounded-2xl bg-white p-8 text-center text-sm text-slate-600">
          Tidak ada santri yang sesuai filter cetak massal.
        </div>
      ) : (
        <div ref={listRef} className="roadshow-bulk-list flex flex-col items-center">
          {items.map((item, idx) => {
            const pdfKey = `${item.santriId}:pdf`;
            const pngKey = `${item.santriId}:png`;
            return (
              <div
                key={item.santriId}
                data-santri-id={item.santriId}
                className="roadshow-bulk-item w-full flex flex-col items-center"
              >
                {/* Per-item quick download bar (hidden on print) */}
                <div
                  className="no-print mb-2 flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700/70 bg-slate-800/80 px-4 py-2 text-xs text-slate-200"
                  style={{ maxWidth: "330mm" }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="rounded-md bg-slate-700 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
                      #{idx + 1}
                    </span>
                    <span className="truncate font-bold text-white">
                      {item.data.masterSantri.nama}
                    </span>
                    <span className="hidden sm:inline text-slate-400">
                      • {item.data.program.nama_indo} ({item.data.status})
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleSingleDownload(
                          item.santriId,
                          item.data.masterSantri.nama,
                          "pdf"
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/90 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                    >
                      {singleBusy === pdfKey ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Download className="h-3 w-3" />
                      )}
                      PDF
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleSingleDownload(
                          item.santriId,
                          item.data.masterSantri.nama,
                          "png"
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-sky-600/90 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-sky-500 disabled:opacity-50 cursor-pointer"
                    >
                      {singleBusy === pngKey ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Download className="h-3 w-3" />
                      )}
                      PNG
                    </button>
                  </div>
                </div>

                <SyahadahDocument
                  qrUrl={item.qrUrl}
                  data={item.data}
                  layout={item.layout}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
