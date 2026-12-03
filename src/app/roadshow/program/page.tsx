"use client";

import React, { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Plus, Trash2, BookOpen, Users, Layers } from "lucide-react";
import { useRoadshow } from "@/components/roadshow/roadshow-context";

type MapelItem = {
  id: string;
  namaIndo: string;
  namaArab: string;
  urutan: number;
  hasHarian: boolean;
};
type KelasItem = {
  id: string;
  nama: string;
  waliKelas: string | null;
  programId: string;
  _count?: { santriList: number };
};
type ProgramItem = {
  id: string;
  namaIndo: string;
  namaArab: string;
  kkm: number;
  mapelList: MapelItem[];
  kelasList: KelasItem[];
};

export default function RoadshowProgramPage() {
  const { activeEventId, activeEvent, canEdit, refreshEvents } = useRoadshow();
  const [programs, setPrograms] = useState<ProgramItem[]>([]);
  const [loading, setLoading] = useState(false);

  // Form Program baru
  const [progIndo, setProgIndo] = useState("");
  const [progArab, setProgArab] = useState("");
  const [progKkm, setProgKkm] = useState("60");

  // Form Mapel per program
  const [mapelDraft, setMapelDraft] = useState<
    Record<string, { indo: string; arab: string; hasHarian: boolean }>
  >({});
  // Form Kelas per program
  const [kelasDraft, setKelasDraft] = useState<Record<string, { nama: string; wali: string }>>({});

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

  async function addProgram(e: React.FormEvent) {
    e.preventDefault();
    if (!activeEventId || !progIndo.trim()) return;
    const res = await fetch("/api/roadshow/programs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "program",
        eventId: activeEventId,
        namaIndo: progIndo,
        namaArab: progArab || progIndo,
        kkm: Number(progKkm) || 60,
      }),
    });
    if (!res.ok) {
      toast.error("Gagal menambah program");
      return;
    }
    toast.success("Program ditambahkan");
    setProgIndo("");
    setProgArab("");
    setProgKkm("60");
    await Promise.all([loadData(), refreshEvents()]);
  }

  async function deleteItem(kind: "program" | "mapel" | "kelas", id: string, label: string) {
    if (!confirm(`Hapus ${kind} "${label}"?`)) return;
    const res = await fetch(`/api/roadshow/programs?kind=${kind}&id=${id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Gagal menghapus");
      return;
    }
    toast.success("Terhapus");
    await Promise.all([loadData(), refreshEvents()]);
  }

  async function addMapel(programId: string) {
    const d = mapelDraft[programId];
    if (!d?.indo?.trim()) {
      toast.error("Nama mapel (Indonesia) wajib diisi");
      return;
    }
    const res = await fetch("/api/roadshow/programs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "mapel",
        programId,
        namaIndo: d.indo,
        namaArab: d.arab || d.indo,
        hasHarian: Boolean(d.hasHarian),
      }),
    });
    if (!res.ok) {
      toast.error("Gagal menambah mapel");
      return;
    }
    toast.success("Mapel ditambahkan");
    setMapelDraft((prev) => ({
      ...prev,
      [programId]: { indo: "", arab: "", hasHarian: false },
    }));
    await loadData();
  }

  async function toggleMapelHarian(m: MapelItem) {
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
      toast.error("Gagal mengubah mode nilai harian");
      return;
    }
    toast.success(
      !m.hasHarian
        ? `"${m.namaIndo}" diaktifkan untuk Nilai Harian (50% Harian + 50% Usbu'i)`
        : `Nilai Harian untuk "${m.namaIndo}" dinonaktifkan`
    );
    await loadData();
  }

  async function addKelas(programId: string) {
    const d = kelasDraft[programId];
    if (!d?.nama?.trim()) {
      toast.error("Nama kelas wajib diisi");
      return;
    }
    const res = await fetch("/api/roadshow/programs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "kelas",
        eventId: activeEventId,
        programId,
        nama: d.nama,
        waliKelas: d.wali || null,
      }),
    });
    if (!res.ok) {
      toast.error("Gagal menambah kelas");
      return;
    }
    toast.success("Kelas ditambahkan");
    setKelasDraft((prev) => ({ ...prev, [programId]: { nama: "", wali: "" } }));
    await Promise.all([loadData(), refreshEvents()]);
  }

  if (!activeEvent) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Pilih atau buat kegiatan Roadshow terlebih dahulu di menu{" "}
        <strong>Kegiatan Roadshow</strong>.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">
          Program, Mapel &amp; Kelas Roadshow
        </h1>
        <p className="text-sm text-slate-500">
          Struktur program mandiri untuk <strong>{activeEvent.nama}</strong> —
          terpisah dari program reguler SIAKAD, namun memakai format mapel
          Indonesia &amp; Arab yang sama untuk Syahadah.
        </p>
      </div>

      {canEdit && (
        <form
          onSubmit={addProgram}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
        >
          <div className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <Layers className="h-4 w-4 text-emerald-600" />
            Tambah Program Baru
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <input
              value={progIndo}
              onChange={(e) => setProgIndo(e.target.value)}
              placeholder="Nama Program (Indo), mis. I'dad Dasar"
              required
              className="sm:col-span-5 rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              value={progArab}
              onChange={(e) => setProgArab(e.target.value)}
              placeholder="Nama Program (Arab), mis. الإعداد الأول"
              dir="rtl"
              className="sm:col-span-4 rounded-xl border border-slate-300 px-3 py-2 text-sm text-right font-arabic"
            />
            <input
              type="number"
              value={progKkm}
              onChange={(e) => setProgKkm(e.target.value)}
              placeholder="KKM"
              className="sm:col-span-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Tambah
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="py-10 text-center text-sm text-slate-500">
          Memuat program...
        </div>
      ) : programs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          Belum ada program pada kegiatan ini.
        </div>
      ) : (
        <div className="space-y-5">
          {programs.map((prog) => {
            const md = mapelDraft[prog.id] ?? { indo: "", arab: "", hasHarian: false };
            const kd = kelasDraft[prog.id] ?? { nama: "", wali: "" };
            return (
              <div
                key={prog.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">
                      {prog.namaIndo}
                    </h2>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      <span dir="rtl" className="font-arabic text-base text-emerald-800">
                        {prog.namaArab}
                      </span>
                      <span>• KKM: {prog.kkm}</span>
                      <span>• {prog.mapelList.length} mapel</span>
                      <span>• {prog.kelasList.length} kelas</span>
                    </div>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => void deleteItem("program", prog.id, prog.namaIndo)}
                      className="rounded-lg p-2 text-rose-500 hover:bg-rose-50 cursor-pointer"
                      title="Hapus program"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {/* Mapel List */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                      <BookOpen className="h-3.5 w-3.5 text-emerald-600" />
                      Daftar Mata Pelajaran (untuk Nilai &amp; Syahadah)
                    </div>
                    {prog.mapelList.length === 0 ? (
                      <p className="text-xs text-slate-400">Belum ada mapel.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {prog.mapelList.map((m, i) => (
                          <div
                            key={m.id}
                            className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-bold text-slate-400">{i + 1}.</span>
                              <span className="font-bold text-slate-800 truncate">
                                {m.namaIndo}
                              </span>
                              <span dir="rtl" className="font-arabic text-sm text-emerald-800">
                                ({m.namaArab})
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {canEdit ? (
                                <button
                                  type="button"
                                  onClick={() => void toggleMapelHarian(m)}
                                  title="Aktifkan/nonaktifkan Nilai Harian (akumulasi 50% Harian + 50% Usbu'i)"
                                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold border transition cursor-pointer ${
                                    m.hasHarian
                                      ? "bg-indigo-100 border-indigo-300 text-indigo-800 hover:bg-indigo-200"
                                      : "bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100"
                                  }`}
                                >
                                  {m.hasHarian ? "✓ Harian 50:50" : "+ Nilai Harian"}
                                </button>
                              ) : m.hasHarian ? (
                                <span className="rounded-full bg-indigo-100 border border-indigo-200 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                                  Harian 50:50
                                </span>
                              ) : null}
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => void deleteItem("mapel", m.id, m.namaIndo)}
                                  className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {canEdit && (
                      <div className="space-y-2 pt-1">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                          <input
                            value={md.indo}
                            onChange={(e) =>
                              setMapelDraft((p) => ({
                                ...p,
                                [prog.id]: { ...md, indo: e.target.value },
                              }))
                            }
                            placeholder="Mapel Indo (mis. Ashfudzihni)"
                            className="sm:col-span-5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                          <input
                            value={md.arab}
                            onChange={(e) =>
                              setMapelDraft((p) => ({
                                ...p,
                                [prog.id]: { ...md, arab: e.target.value },
                              }))
                            }
                            placeholder="Mapel Arab (mis. عصف ذهني)"
                            dir="rtl"
                            className="sm:col-span-5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-right"
                          />
                          <button
                            type="button"
                            onClick={() => void addMapel(prog.id)}
                            className="sm:col-span-2 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                          >
                            + Mapel
                          </button>
                        </div>
                        <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-indigo-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={md.hasHarian}
                            onChange={(e) =>
                              setMapelDraft((p) => ({
                                ...p,
                                [prog.id]: { ...md, hasHarian: e.target.checked },
                              }))
                            }
                            className="h-3.5 w-3.5 accent-indigo-600"
                          />
                          <span>Aktifkan Nilai Harian (akumulasi 50% Harian + 50% Usbu&apos;i)</span>
                        </label>
                      </div>
                    )}
                  </div>

                  {/* Kelas List */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-emerald-600" />
                      Daftar Kelas
                    </div>
                    {prog.kelasList.length === 0 ? (
                      <p className="text-xs text-slate-400">Belum ada kelas.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {prog.kelasList.map((k) => (
                          <div
                            key={k.id}
                            className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                          >
                            <div>
                              <span className="font-bold text-slate-900">{k.nama}</span>
                              {k.waliKelas && (
                                <span className="ml-2 text-slate-500">
                                  Wali: {k.waliKelas}
                                </span>
                              )}
                              <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                                {k._count?.santriList ?? 0} santri
                              </span>
                            </div>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => void deleteItem("kelas", k.id, k.nama)}
                                className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    {canEdit && (
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
                        <input
                          value={kd.nama}
                          onChange={(e) =>
                            setKelasDraft((p) => ({
                              ...p,
                              [prog.id]: { ...kd, nama: e.target.value },
                            }))
                          }
                          placeholder="Nama Kelas (mis. Kelas A)"
                          className="sm:col-span-5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <input
                          value={kd.wali}
                          onChange={(e) =>
                            setKelasDraft((p) => ({
                              ...p,
                              [prog.id]: { ...kd, wali: e.target.value },
                            }))
                          }
                          placeholder="Wali Kelas (opsional)"
                          className="sm:col-span-5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => void addKelas(prog.id)}
                          className="sm:col-span-2 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                        >
                          + Kelas
                        </button>
                      </div>
                    )}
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
