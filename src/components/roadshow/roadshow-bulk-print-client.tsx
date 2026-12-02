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
    <div className="min-h-screen bg-slate-900 py-6 print:bg-white print:py-0">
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
        <div className="flex flex-col items-center">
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
