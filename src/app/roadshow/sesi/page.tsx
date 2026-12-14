"use client";

import React, { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Plus, Trash2, Clock, Pencil } from "lucide-react";
import { useRoadshow } from "@/components/roadshow/roadshow-context";

type SesiItem = {
  id: string;
  nomorSesi: number;
  nama: string;
  jamMulai: string;
  jamSelesai: string;
};

export default function RoadshowSesiPage() {
  const { activeEventId, activeEvent, canEdit, refreshEvents } = useRoadshow();
  const [sesiList, setSesiList] = useState<SesiItem[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nomorSesi, setNomorSesi] = useState("1");
  const [nama, setNama] = useState("");
  const [jamMulai, setJamMulai] = useState("08:00");
  const [jamSelesai, setJamSelesai] = useState("09:30");
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    if (!activeEventId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/roadshow/sesi?eventId=${activeEventId}`);
      if (!res.ok) return;
      const data = await res.json();
      const list: SesiItem[] = data.sesiList ?? [];
      setSesiList(list);
      const nextNo =
        list.length > 0 ? Math.max(...list.map((s) => s.nomorSesi)) + 1 : 1;
      setNomorSesi(String(nextNo));
    } finally {
      setLoading(false);
    }
  }, [activeEventId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function startEdit(s: SesiItem) {
    setEditingId(s.id);
    setNomorSesi(String(s.nomorSesi));
    setNama(s.nama);
    setJamMulai(s.jamMulai);
    setJamSelesai(s.jamSelesai);
  }

  function cancelEdit() {
    setEditingId(null);
    setNama("");
    setJamMulai("08:00");
    setJamSelesai("09:30");
    const nextNo =
      sesiList.length > 0 ? Math.max(...sesiList.map((s) => s.nomorSesi)) + 1 : 1;
    setNomorSesi(String(nextNo));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!activeEventId) return;
    const res = await fetch("/api/roadshow/sesi", {
      method: editingId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(editingId ? { id: editingId } : { eventId: activeEventId }),
        nomorSesi: Number(nomorSesi),
        nama: nama.trim() || `Sesi ${nomorSesi}`,
        jamMulai,
        jamSelesai,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      toast.error(err?.error || "Gagal menyimpan sesi");
      return;
    }
    toast.success(editingId ? "Sesi diperbarui" : "Sesi jam masuk disimpan");
    setEditingId(null);
    setNama("");
    await Promise.all([loadData(), refreshEvents()]);
  }

  async function handleDelete(s: SesiItem) {
    if (!confirm(`Hapus ${s.nama}?`)) return;
    const res = await fetch(`/api/roadshow/sesi?id=${s.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Gagal menghapus sesi");
      return;
    }
    toast.success("Sesi dihapus");
    await Promise.all([loadData(), refreshEvents()]);
  }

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
          Pengaturan Sesi Jam Masuk
        </h1>
        <p className="text-sm text-slate-500">
          Atur daftar sesi dan jam masuk/selesai untuk{" "}
          <strong>{activeEvent.nama}</strong>.
        </p>
      </div>

      {canEdit && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
        >
          <div className="flex items-center justify-between text-sm font-bold text-slate-800">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-emerald-600" />
              {editingId ? "Edit Sesi Jam Masuk" : "Tambah / Update Sesi"}
            </div>
            {editingId && (
              <button
                type="button"
                onClick={cancelEdit}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Batal Edit
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-12 gap-3">
            <div className="col-span-1 sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                No. Sesi
              </label>
              <input
                type="number"
                min={1}
                value={nomorSesi}
                onChange={(e) => setNomorSesi(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="col-span-1 sm:col-span-4">
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                Nama Sesi
              </label>
              <input
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                placeholder={`Sesi ${nomorSesi}`}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="col-span-1 sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                Jam Mulai
              </label>
              <input
                type="time"
                value={jamMulai}
                onChange={(e) => setJamMulai(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="col-span-1 sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                Jam Selesai
              </label>
              <input
                type="time"
                value={jamSelesai}
                onChange={(e) => setJamSelesai(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="col-span-2 sm:col-span-2 flex items-end">
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                {editingId ? "Update" : "Simpan"}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
            <tr>
              <th className="px-4 py-3 font-bold">Sesi</th>
              <th className="px-4 py-3 font-bold">Nama</th>
              <th className="px-4 py-3 font-bold">Jam Masuk</th>
              <th className="px-4 py-3 font-bold">Jam Selesai</th>
              {canEdit && <th className="px-4 py-3 font-bold text-right">Aksi</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-400">
                  Memuat sesi...
                </td>
              </tr>
            ) : sesiList.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-400">
                  Belum ada sesi jam masuk.
                </td>
              </tr>
            ) : (
              sesiList.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-black text-emerald-700">
                    #{s.nomorSesi}
                  </td>
                  <td className="px-4 py-3 font-bold text-slate-900">{s.nama}</td>
                  <td className="px-4 py-3 font-mono text-slate-700">{s.jamMulai}</td>
                  <td className="px-4 py-3 font-mono text-slate-700">{s.jamSelesai}</td>
                  {canEdit && (
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(s)}
                          title="Edit sesi"
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(s)}
                          title="Hapus sesi"
                          className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
