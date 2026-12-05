"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";

export type StickerCacItem = {
  id: string;
  nama: string;
  subtitle?: string;
  qrUrl: string;
  defaultTanggal: string;
};

type PaperSize = "A4" | "F4";
type StickerMode = "both" | "qr" | "date";

const PAPER_DIMS: Record<PaperSize, { w: number; h: number; label: string }> = {
  A4: { w: 210, h: 297, label: "A4 (210×297mm)" },
  F4: { w: 215, h: 330, label: "F4 (215×330mm)" },
};

const BG_PRESETS = [
  { hex: "#ffffff", label: "Putih Kertas" },
  { hex: "#fcfbf8", label: "Putih Hangat" },
  { hex: "#f7f4ec", label: "Krem Tipis" },
] as const;

export default function CetakStikerCacClient({
  items,
  backHref = "/admin/syahadah-non-kelas",
  backLabel = "← Syahadah Non-Kelas",
}: {
  items: StickerCacItem[];
  backHref?: string;
  backLabel?: string;
}) {
  const [paper, setPaper] = useState<PaperSize>("A4");
  const [stickerMode, setStickerMode] = useState<StickerMode>("both");
  const [qrSizeMm, setQrSizeMm] = useState<number>(38);
  const [dateWidthMm, setDateWidthMm] = useState<number>(44);
  const [dateHeightMm, setDateHeightMm] = useState<number>(13);
  const [dateFontPt, setDateFontPt] = useState<number>(9.5);
  const [dateBgColor, setDateBgColor] = useState<string>("#ffffff");
  const [dateGoldBorder, setDateGoldBorder] = useState<boolean>(false);
  const [dateText, setDateText] = useState<string>(
    items[0]?.defaultTanggal || "Issued in Pare",
  );
  const [showCutLine, setShowCutLine] = useState<boolean>(true);
  const [showNameHint, setShowNameHint] = useState<boolean>(true);
  const [copiesPerSantri, setCopiesPerSantri] = useState<1 | 2>(1);

  const dims = PAPER_DIMS[paper];

  const expandedItems = useMemo(() => {
    if (copiesPerSantri === 1) return items;
    return items.flatMap((it) => [
      { ...it, _copyKey: `${it.id}-1`, _copyNum: 1 },
      { ...it, _copyKey: `${it.id}-2`, _copyNum: 2 },
    ]);
  }, [items, copiesPerSantri]);

  const printCss = `
    @media print {
      @page {
        size: ${dims.w}mm ${dims.h}mm portrait;
        margin: 10mm;
      }

      html, body {
        background: white !important;
        margin: 0 !important;
        padding: 0 !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }

      .no-print,
      aside,
      footer,
      header,
      nav {
        display: none !important;
      }

      .stiker-sheet-wrap {
        margin: 0 !important;
        padding: 0 !important;
        width: 100% !important;
        min-height: 0 !important;
        background: white !important;
        box-shadow: none !important;
        border: none !important;
      }

      .stiker-card {
        break-inside: avoid;
        page-break-inside: avoid;
      }
    }
  `;

  return (
    <div className="min-h-screen bg-[#111] text-white print:bg-white print:text-black">
      <style>{printCss}</style>

      {/* Sticky Toolbar */}
      <div className="no-print sticky top-0 z-30 border-b border-neutral-800 bg-neutral-900/95 backdrop-blur px-4 py-3">
        <div className="mx-auto max-w-6xl space-y-3">
          {/* Row 1 */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link
                href={backHref}
                className="rounded-full border border-neutral-600 bg-neutral-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-neutral-700"
              >
                {backLabel}
              </Link>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
                    Lembar Stiker Penutup CAC
                  </span>
                  <h1 className="text-sm font-bold text-white">
                    Stiker QR Berbingkai Emas &amp; Tanggal ({items.length} Santri)
                  </h1>
                </div>
                <p className="text-[11px] text-slate-400">
                  Cetak di kertas stiker HVS/matte doff dengan skala 100% (Actual Size), potong mengikuti garis bantu, lalu tempel tepat menutupi QR &amp; tanggal lama.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-full border border-neutral-700 bg-neutral-950 p-0.5 text-[11px]">
                {(["A4", "F4"] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPaper(p)}
                    className={`rounded-full px-3 py-1 font-bold transition ${
                      paper === p
                        ? "bg-emerald-600 text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {PAPER_DIMS[p].label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => window.print()}
                disabled={items.length === 0}
                className="rounded-full bg-white px-5 py-2 text-xs font-bold text-neutral-900 transition hover:bg-slate-100 disabled:opacity-40 shadow-sm"
              >
                🖨️ Cetak Lembar Stiker
              </button>
            </div>
          </div>

          {/* Row 2: Controls */}
          <div className="flex flex-wrap items-center gap-3 border-t border-neutral-800 pt-2.5 text-[11px]">
            {/* Mode konten */}
            <div className="inline-flex rounded-full border border-neutral-700 bg-neutral-950 p-0.5">
              {(
                [
                  { id: "both" as const, label: "QR + Tanggal" },
                  { id: "qr" as const, label: "Hanya QR" },
                  { id: "date" as const, label: "Hanya Tanggal" },
                ]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setStickerMode(m.id)}
                  className={`rounded-full px-3 py-1 font-bold transition ${
                    stickerMode === m.id
                      ? "bg-blue-600 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Ukuran QR */}
            {stickerMode !== "date" && (
              <div className="flex items-center gap-1.5 rounded-full border border-neutral-700 bg-neutral-800 px-3 py-1">
                <span className="text-slate-300 font-semibold">Ukuran QR (mm):</span>
                <button
                  type="button"
                  onClick={() => setQrSizeMm((v) => Math.max(20, Math.round((v - 0.5) * 10) / 10))}
                  className="rounded bg-neutral-700 px-1.5 py-0.5 font-bold hover:bg-neutral-600"
                >
                  -0.5
                </button>
                <input
                  type="number"
                  step="0.5"
                  min="20"
                  max="80"
                  value={qrSizeMm}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    if (!Number.isNaN(n) && n >= 15 && n <= 90) setQrSizeMm(n);
                  }}
                  className="w-14 rounded bg-neutral-950 border border-neutral-600 px-1.5 py-0.5 text-center font-bold text-white"
                />
                <button
                  type="button"
                  onClick={() => setQrSizeMm((v) => Math.min(80, Math.round((v + 0.5) * 10) / 10))}
                  className="rounded bg-neutral-700 px-1.5 py-0.5 font-bold hover:bg-neutral-600"
                >
                  +0.5
                </button>
              </div>
            )}

            {/* Ukuran & Style Tanggal */}
            {stickerMode !== "qr" && (
              <>
                <div className="flex items-center gap-1.5 rounded-full border border-neutral-700 bg-neutral-800 px-3 py-1">
                  <span className="text-slate-300 font-semibold">Kotak Tgl (mm):</span>
                  <input
                    type="number"
                    step="1"
                    min="20"
                    max="100"
                    value={dateWidthMm}
                    onChange={(e) => setDateWidthMm(Math.max(20, Number(e.target.value) || 44))}
                    title="Lebar kotak tanggal (mm)"
                    className="w-12 rounded bg-neutral-950 border border-neutral-600 px-1 py-0.5 text-center font-bold text-white"
                  />
                  <span className="text-slate-400">×</span>
                  <input
                    type="number"
                    step="0.5"
                    min="8"
                    max="40"
                    value={dateHeightMm}
                    onChange={(e) => setDateHeightMm(Math.max(8, Number(e.target.value) || 13))}
                    title="Tinggi kotak tanggal (mm)"
                    className="w-12 rounded bg-neutral-950 border border-neutral-600 px-1 py-0.5 text-center font-bold text-white"
                  />
                  <span className="text-slate-400 ml-1">Font(pt):</span>
                  <input
                    type="number"
                    step="0.5"
                    min="6"
                    max="18"
                    value={dateFontPt}
                    onChange={(e) => setDateFontPt(Math.max(6, Number(e.target.value) || 9.5))}
                    className="w-12 rounded bg-neutral-950 border border-neutral-600 px-1 py-0.5 text-center font-bold text-white"
                  />
                </div>

                <div className="flex items-center gap-1.5 rounded-full border border-neutral-700 bg-neutral-800 px-3 py-1">
                  <span className="text-slate-300 font-semibold">Warna Latar:</span>
                  {BG_PRESETS.map((p) => (
                    <button
                      key={p.hex}
                      type="button"
                      onClick={() => setDateBgColor(p.hex)}
                      className={`rounded-full px-2 py-0.5 font-bold border ${
                        dateBgColor.toLowerCase() === p.hex
                          ? "border-blue-400 bg-blue-600 text-white"
                          : "border-neutral-600 bg-neutral-900 text-slate-300 hover:bg-neutral-700"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                  <input
                    type="color"
                    value={dateBgColor}
                    onChange={(e) => setDateBgColor(e.target.value)}
                    title="Pilih warna latar kertas custom"
                    className="h-5 w-6 cursor-pointer rounded border border-neutral-600 bg-neutral-950"
                  />
                </div>
              </>
            )}

            {/* Opsi garis potong, nama, & cadangan */}
            <label className="flex items-center gap-1.5 rounded-full border border-neutral-700 bg-neutral-800 px-2.5 py-1 cursor-pointer">
              <input
                type="checkbox"
                checked={showCutLine}
                onChange={(e) => setShowCutLine(e.target.checked)}
              />
              <span>Garis potong</span>
            </label>

            <label className="flex items-center gap-1.5 rounded-full border border-neutral-700 bg-neutral-800 px-2.5 py-1 cursor-pointer">
              <input
                type="checkbox"
                checked={showNameHint}
                onChange={(e) => setShowNameHint(e.target.checked)}
              />
              <span>Label nama</span>
            </label>

            {stickerMode !== "qr" && (
              <label className="flex items-center gap-1.5 rounded-full border border-neutral-700 bg-neutral-800 px-2.5 py-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dateGoldBorder}
                  onChange={(e) => setDateGoldBorder(e.target.checked)}
                />
                <span>Bingkai emas tgl</span>
              </label>
            )}

            <div className="inline-flex items-center gap-1 rounded-full border border-neutral-700 bg-neutral-800 px-2.5 py-1">
              <span className="text-slate-400">Duplikat:</span>
              {([1, 2] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCopiesPerSantri(c)}
                  className={`rounded-full px-2 py-0.5 font-bold ${
                    copiesPerSantri === c
                      ? "bg-emerald-600 text-white"
                      : "bg-neutral-900 text-slate-300"
                  }`}
                >
                  {c}×
                </button>
              ))}
            </div>
          </div>

          {/* Row 3: Editor redaksi tanggal */}
          {stickerMode !== "qr" && (
            <div className="flex flex-wrap items-center gap-2 border-t border-neutral-800 pt-2 text-[11px]">
              <span className="text-slate-400 font-semibold">Teks Tanggal (bisa 2 baris):</span>
              <textarea
                rows={2}
                value={dateText}
                onChange={(e) => setDateText(e.target.value)}
                className="w-72 rounded-xl border border-neutral-700 bg-neutral-950 px-3 py-1 text-xs font-semibold text-white outline-none focus:border-blue-500"
              />
              <span className="text-slate-400">
                💡 Ukur QR &amp; tanggal lama di kertas fisik dengan penggaris, lalu sesuaikan ukuran mm di atas (1–2mm lebih besar agar menutup rapat).
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Preview Kertas Stiker */}
      <div className="py-6 px-4 print:p-0">
        {items.length === 0 ? (
          <div className="no-print mx-auto my-20 max-w-md rounded-3xl border border-neutral-800 bg-neutral-900 p-8 text-center">
            <p className="text-lg font-bold text-white">
              Belum ada penerima Sertifikat CAC periode aktif
            </p>
            <Link
              href={backHref}
              className="mt-4 inline-block rounded-full border border-neutral-700 px-4 py-2 text-xs font-bold text-slate-300 hover:bg-neutral-800"
            >
              {backLabel}
            </Link>
          </div>
        ) : (
          <div
            className="stiker-sheet-wrap mx-auto bg-white text-black shadow-2xl shadow-black/60"
            style={{
              width: `${dims.w}mm`,
              minHeight: `${dims.h}mm`,
              padding: "10mm",
              boxSizing: "border-box",
            }}
          >
            <div className="flex flex-wrap items-start gap-[6mm]">
              {expandedItems.map((it, idx) => {
                const key =
                  "_copyKey" in it
                    ? (it as StickerCacItem & { _copyKey: string })._copyKey
                    : `${it.id}-${idx}`;
                return (
                  <div
                    key={key}
                    className="stiker-card flex flex-col items-center gap-[2.5mm]"
                  >
                    {/* Stiker QR berbingkai emas */}
                    {stickerMode !== "date" && (
                      <div
                        style={{
                          padding: showCutLine ? "0.6mm" : "0mm",
                          border: showCutLine
                            ? "0.2mm dashed #94a3b8"
                            : "none",
                          borderRadius: showCutLine ? "1.5mm" : "0",
                          display: "inline-block",
                        }}
                      >
                        <div
                          className="relative"
                          style={{
                            width: `${qrSizeMm}mm`,
                            height: `${qrSizeMm}mm`,
                          }}
                        >
                          <svg
                            viewBox="0 0 100 100"
                            preserveAspectRatio="none"
                            aria-hidden="true"
                            style={{
                              position: "absolute",
                              inset: 0,
                              width: "100%",
                              height: "100%",
                              display: "block",
                            }}
                          >
                            <defs>
                              <linearGradient
                                id={`stikerQrGold-${idx}`}
                                x1="0%"
                                y1="0%"
                                x2="100%"
                                y2="100%"
                              >
                                <stop offset="0%" stopColor="#a67c32" />
                                <stop offset="50%" stopColor="#c8a24b" />
                                <stop offset="100%" stopColor="#dfca6e" />
                              </linearGradient>
                            </defs>
                            <rect
                              x="0"
                              y="0"
                              width="100"
                              height="100"
                              rx="10"
                              ry="10"
                              fill={`url(#stikerQrGold-${idx})`}
                            />
                            <rect
                              x="4.5"
                              y="4.5"
                              width="91"
                              height="91"
                              rx="6"
                              ry="6"
                              fill="#ffffff"
                            />
                          </svg>
                          <div
                            style={{
                              position: "absolute",
                              inset: "9%",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <QRCodeSVG
                              value={it.qrUrl}
                              size={256}
                              fgColor="#a67c32"
                              bgColor="#ffffff"
                              level="M"
                              style={{
                                width: "100%",
                                height: "100%",
                                display: "block",
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Stiker Kotak Tanggal */}
                    {stickerMode !== "qr" && (
                      <div
                        style={{
                          padding: showCutLine ? "0.5mm" : "0mm",
                          border: showCutLine
                            ? "0.2mm dashed #94a3b8"
                            : "none",
                          display: "inline-block",
                        }}
                      >
                        <div
                          style={{
                            width: `${dateWidthMm}mm`,
                            minHeight: `${dateHeightMm}mm`,
                            backgroundColor: dateBgColor,
                            border: dateGoldBorder
                              ? "0.45mm solid #b8923f"
                              : "none",
                            borderRadius: dateGoldBorder ? "1.5mm" : "0.5mm",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            textAlign: "center",
                            padding: "1mm 2mm",
                            boxSizing: "border-box",
                            fontFamily: "'Inter', 'Segoe UI', sans-serif",
                            fontSize: `${dateFontPt}pt`,
                            fontWeight: 600,
                            lineHeight: 1.3,
                            color: "#1a1815",
                            whiteSpace: "pre-line",
                            WebkitPrintColorAdjust: "exact",
                            printColorAdjust: "exact",
                          }}
                        >
                          {dateText}
                        </div>
                      </div>
                    )}

                    {/* Label nama kecil di luar area tempel agar tidak tertukar */}
                    {showNameHint && (
                      <div
                        style={{
                          fontFamily: "'Inter', sans-serif",
                          fontSize: "7.5pt",
                          color: "#475569",
                          textAlign: "center",
                          maxWidth: `${Math.max(qrSizeMm, dateWidthMm) + 6}mm`,
                          lineHeight: 1.25,
                        }}
                      >
                        <div style={{ fontWeight: 700, color: "#0f172a" }}>
                          {it.nama}
                        </div>
                        {it.subtitle && (
                          <div style={{ fontSize: "6.5pt" }}>{it.subtitle}</div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
