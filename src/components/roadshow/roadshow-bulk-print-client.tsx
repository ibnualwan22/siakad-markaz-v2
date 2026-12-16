"use client";

import React, { type ComponentProps } from "react";
import Link from "next/link";
import { SyahadahDocument } from "@/components/syahadah-document";
import type { LayoutData } from "@/lib/syahadah-layout";

type SyahadahDocData = ComponentProps<typeof SyahadahDocument>["data"];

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
  return (
    <div className="roadshow-bulk-root min-h-screen bg-slate-900 py-6 print:bg-white print:py-0">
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
          .container-syahadah {
            display: block !important;
            width: 330mm !important;
            height: 215mm !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: hidden !important;
            box-shadow: none !important;
            page-break-after: always !important;
            break-after: page !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
          .container-syahadah:last-child {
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
      <div className="no-print mx-auto mb-6 flex max-w-5xl flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-800 px-5 py-3 text-white shadow-lg">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-emerald-400">
            Cetak Massal Syahadah Roadshow
          </div>
          <div className="text-sm font-bold">
            {title} ({items.length} syahadah)
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/roadshow/syahadah"
            className="rounded-xl border border-slate-600 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
          >
            ← Kembali
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-xl bg-emerald-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer"
          >
            Cetak Semua ({items.length})
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="mx-auto max-w-md rounded-2xl bg-white p-8 text-center text-sm text-slate-600">
          Tidak ada santri yang sesuai filter cetak massal.
        </div>
      ) : (
        <div className="roadshow-bulk-list flex flex-col items-center">
          {items.map((item) => (
            <SyahadahDocument
              key={item.santriId}
              qrUrl={item.qrUrl}
              data={item.data}
              layout={item.layout}
            />
          ))}
        </div>
      )}
    </div>
  );
}
