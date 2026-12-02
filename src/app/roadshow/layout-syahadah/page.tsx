"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Sliders, ArrowRight } from "lucide-react";
import { useRoadshow } from "@/components/roadshow/roadshow-context";

type ProgramOpt = {
  id: string;
  namaIndo: string;
  namaArab: string;
  mapelList: Array<{ id: string }>;
};

export default function RoadshowLayoutSyahadahPage() {
  const { activeEventId, activeEvent } = useRoadshow();
  const [programs, setPrograms] = useState<ProgramOpt[]>([]);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    if (!activeEventId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/roadshow/programs?eventId=${activeEventId}`);
      if (!res.ok) return;
      const data = await res.json();
      setPrograms(data.programs ?? []);
    } finally {
      setLoading(false);
    }
  }, [activeEventId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (!activeEvent) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Pilih kegiatan Roadshow terlebih dahulu.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">
          Atur Layout Syahadah Roadshow
        </h1>
        <p className="text-sm text-slate-500">
          Geser posisi elemen (QR Code, Tabel Nilai, Nama Santri, Teks Kegiatan,
          Stempel, TTD, Tanggal) seperti editor layout syahadah Markaz Arabiyah
          reguler.
        </p>
      </div>

      {/* Global Event Layout Card */}
      <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50/40 p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-0.5 text-[11px] font-bold text-white">
            <Sliders className="h-3.5 w-3.5" />
            Template Global Kegiatan
          </div>
          <h2 className="mt-2 text-lg font-extrabold text-slate-900">
            Layout Global — {activeEvent.nama}
          </h2>
          <p className="text-xs text-slate-600">
            Berlaku untuk seluruh program di kegiatan ini (kecuali program yang
            punya layout khusus sendiri).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/roadshow/layout-syahadah/editor?eventId=${activeEventId}&mode=REGULER`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
          >
            Edit Layout Lulus
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <Link
            href={`/roadshow/layout-syahadah/editor?eventId=${activeEventId}&mode=MUSYAROKAH`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
          >
            Edit Layout Musyarokah
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Per-Program Layout Cards */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <h2 className="text-base font-extrabold text-slate-900">
          Layout Khusus Per Program (Opsional)
        </h2>
        {loading ? (
          <div className="py-8 text-center text-xs text-slate-400">
            Memuat daftar program...
          </div>
        ) : programs.length === 0 ? (
          <p className="text-xs text-slate-500">
            Belum ada program pada kegiatan ini.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {programs.map((p) => (
              <div
                key={p.id}
                className="rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-extrabold text-slate-900">
                    {p.namaIndo}
                  </div>
                  <div className="text-xs text-slate-500">
                    <span dir="rtl" className="font-arabic text-sm text-emerald-800">
                      {p.namaArab}
                    </span>{" "}
                    • {p.mapelList.length} mapel
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/roadshow/layout-syahadah/editor?eventId=${activeEventId}&programId=${p.id}&mode=REGULER`}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    Layout Lulus
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    href={`/roadshow/layout-syahadah/editor?eventId=${activeEventId}&programId=${p.id}&mode=MUSYAROKAH`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    Layout Musyarokah
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
