"use client";

import React, { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Plus, Trash2, Users, CalendarDays, X } from "lucide-react";
import { useRoadshow } from "@/components/roadshow/roadshow-context";

const HARI_LIST = ["SENIN", "SELASA", "RABU", "KAMIS", "JUMAT", "SABTU", "AHAD"];

type PengajarItem = {
  id: string;
  userId: string | null;
  nama: string;
  noHp: string | null;
  keterangan: string | null;
};

type SesiItem = { id: string; nomorSesi: number; nama: string; jamMulai: string; jamSelesai: string };
type MapelItem = { id: string; namaIndo: string };
type KelasItem = {
  id: string;
  nama: string;
  program: { id: string; namaIndo: string; mapelList: MapelItem[] };
};
type JadwalItem = {
  id: string;
  kelasId: string;
  hari: string;
  sesiId: string;
  mapelId: string | null;
  pengajarId: string;
  mapel: { id: string; namaIndo: string } | null;
  pengajar: { id: string; nama: string };
};
type SiakadUser = { id: string; name: string; username: string; role: string };

export default function RoadshowJadwalPage() {
  const { activeEventId, activeEvent, canEdit, refreshEvents } = useRoadshow();
  const [pengajarList, setPengajarList] = useState<PengajarItem[]>([]);
  const [jadwalList, setJadwalList] = useState<JadwalItem[]>([]);
  const [sesiList, setSesiList] = useState<SesiItem[]>([]);
  const [kelasList, setKelasList] = useState<KelasItem[]>([]);
  const [siakadUsers, setSiakadUsers] = useState<SiakadUser[]>([]);
  const [selectedKelasId, setSelectedKelasId] = useState("");
  const [loading, setLoading] = useState(false);

  // Add Pengajar form
  const [pickUserId, setPickUserId] = useState("");
  const [pengajarNama, setPengajarNama] = useState("");
  const [pengajarHp, setPengajarHp] = useState("");
  const [pengajarKet, setPengajarKet] = useState("");

  // Cell editor modal (multi-pengajar + mapel)
  const [editCell, setEditCell] = useState<{ hari: string; sesiId: string } | null>(null);
  const [cellMapelId, setCellMapelId] = useState("");
  const [cellPengajarIds, setCellPengajarIds] = useState<string[]>([]);
  const [savingCell, setSavingCell] = useState(false);

  const loadData = useCallback(async () => {
    if (!activeEventId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/roadshow/jadwal?eventId=${activeEventId}`);
      if (!res.ok) return;
      const data = await res.json();
      setPengajarList(data.pengajarList ?? []);
      setJadwalList(data.jadwalList ?? []);
      setSesiList(data.sesiList ?? []);
      const kl: KelasItem[] = data.kelasList ?? [];
      setKelasList(kl);
      setSiakadUsers(data.siakadUsers ?? []);
      setSelectedKelasId((prev) =>
        prev && kl.some((k) => k.id === prev) ? prev : kl[0]?.id ?? ""
      );
    } finally {
      setLoading(false);
    }
  }, [activeEventId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function addPengajar(e: React.FormEvent) {
    e.preventDefault();
    if (!activeEventId || !pengajarNama.trim()) return;
    const res = await fetch("/api/roadshow/jadwal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "pengajar",
        eventId: activeEventId,
        userId: pickUserId || null,
        nama: pengajarNama,
        noHp: pengajarHp || null,
        keterangan: pengajarKet || null,
      }),
    });
    if (!res.ok) {
      toast.error("Gagal menambah pengajar");
      return;
    }
    toast.success("Pengajar ditambahkan");
    setPickUserId("");
    setPengajarNama("");
    setPengajarHp("");
    setPengajarKet("");
    await Promise.all([loadData(), refreshEvents()]);
  }

  async function deletePengajar(p: PengajarItem) {
    if (!confirm(`Hapus pengajar "${p.nama}" dari tim roadshow?`)) return;
    const res = await fetch(`/api/roadshow/jadwal?kind=pengajar&id=${p.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Gagal menghapus pengajar");
      return;
    }
    toast.success("Pengajar dihapus");
    await Promise.all([loadData(), refreshEvents()]);
  }

  const activeKelas = kelasList.find((k) => k.id === selectedKelasId) ?? null;

  function openCellModal(hari: string, sesiId: string) {
    if (!canEdit || !selectedKelasId) return;
    const existing = jadwalList.filter(
      (j) => j.kelasId === selectedKelasId && j.hari === hari && j.sesiId === sesiId
    );
    setCellMapelId(existing[0]?.mapelId ?? "");
    setCellPengajarIds(existing.map((j) => j.pengajarId));
    setEditCell({ hari, sesiId });
  }

  function toggleCellPengajar(pid: string) {
    setCellPengajarIds((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  }

  async function saveCell() {
    if (!editCell || !selectedKelasId || !activeEventId) return;
    setSavingCell(true);
    try {
      const res = await fetch("/api/roadshow/jadwal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "set_cell",
          eventId: activeEventId,
          kelasId: selectedKelasId,
          hari: editCell.hari,
          sesiId: editCell.sesiId,
          mapelId: cellMapelId || null,
          pengajarIds: cellPengajarIds,
        }),
      });
      if (!res.ok) {
        toast.error("Gagal menyimpan jadwal");
        return;
      }
      toast.success("Jadwal sesi disimpan");
      setEditCell(null);
      await loadData();
    } finally {
      setSavingCell(false);
    }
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
          Tim Pengajar &amp; Jadwal Mengajar
        </h1>
        <p className="text-sm text-slate-500">
          Kelola daftar pengajar (dari akun SIAKAD atau pengajar tamu) dan atur
          jadwal per kelas &times; hari &times; sesi (mendukung multi-pengajar).
        </p>
      </div>

      {/* Section 1: Tim Pengajar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="text-sm font-bold text-slate-800 flex items-center gap-2">
          <Users className="h-4 w-4 text-emerald-600" />
          Tim Pengajar ({pengajarList.length})
        </div>

        {canEdit && (
          <form onSubmit={addPengajar} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <select
              value={pickUserId}
              onChange={(e) => {
                const uid = e.target.value;
                setPickUserId(uid);
                const u = siakadUsers.find((x) => x.id === uid);
                if (u) setPengajarNama(u.name);
              }}
              className="sm:col-span-3 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="">— Pilih dari User SIAKAD (opsional) —</option>
              {siakadUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.role})
                </option>
              ))}
            </select>
            <input
              value={pengajarNama}
              onChange={(e) => setPengajarNama(e.target.value)}
              placeholder="Nama Pengajar *"
              required
              className="sm:col-span-3 rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              value={pengajarHp}
              onChange={(e) => setPengajarHp(e.target.value)}
              placeholder="No. HP (opsional)"
              className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              value={pengajarKet}
              onChange={(e) => setPengajarKet(e.target.value)}
              placeholder="Keterangan (mis. Delegasi/Lokal)"
              className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Tambah
            </button>
          </form>
        )}

        <div className="flex flex-wrap gap-2">
          {pengajarList.length === 0 ? (
            <span className="text-xs text-slate-400">
              Belum ada pengajar ditambahkan.
            </span>
          ) : (
            pengajarList.map((p) => (
              <div
                key={p.id}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
              >
                <span className="font-bold text-slate-800">{p.nama}</span>
                {p.keterangan && (
                  <span className="text-[11px] text-slate-500">({p.keterangan})</span>
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => void deletePengajar(p)}
                    className="text-rose-500 hover:text-rose-700 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Section 2: Grid Jadwal per Kelas */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-emerald-600" />
            Grid Jadwal Mengajar (Klik sel untuk atur pengajar &amp; mapel)
          </div>
          <select
            value={selectedKelasId}
            onChange={(e) => setSelectedKelasId(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
          >
            {kelasList.length === 0 ? (
              <option value="">Belum ada kelas</option>
            ) : (
              kelasList.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nama} — {k.program.namaIndo}
                </option>
              ))
            )}
          </select>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-slate-400">
            Memuat jadwal...
          </div>
        ) : !activeKelas || sesiList.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
            Pastikan sudah menambahkan <strong>Kelas</strong> dan{" "}
            <strong>Sesi Jam Masuk</strong> terlebih dahulu.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs min-w-[760px]">
              <thead>
                <tr className="bg-slate-50 text-slate-600">
                  <th className="border border-slate-200 px-3 py-2 text-left font-bold">
                    Sesi / Jam
                  </th>
                  {HARI_LIST.map((h) => (
                    <th
                      key={h}
                      className="border border-slate-200 px-2 py-2 text-center font-bold"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sesiList.map((sesi) => (
                  <tr key={sesi.id}>
                    <td className="border border-slate-200 bg-slate-50/70 px-3 py-2.5 whitespace-nowrap">
                      <div className="font-bold text-slate-900">{sesi.nama}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {sesi.jamMulai} - {sesi.jamSelesai}
                      </div>
                    </td>
                    {HARI_LIST.map((hari) => {
                      const items = jadwalList.filter(
                        (j) =>
                          j.kelasId === selectedKelasId &&
                          j.hari === hari &&
                          j.sesiId === sesi.id
                      );
                      return (
                        <td
                          key={hari}
                          onClick={() => openCellModal(hari, sesi.id)}
                          className={`border border-slate-200 p-2 align-top transition ${
                            canEdit ? "cursor-pointer hover:bg-emerald-50/60" : ""
                          }`}
                        >
                          {items.length === 0 ? (
                            <span className="text-[11px] text-slate-300">—</span>
                          ) : (
                            <div className="space-y-1">
                              {items[0]?.mapel && (
                                <div className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                  {items[0].mapel.namaIndo}
                                </div>
                              )}
                              {items.map((it) => (
                                <div
                                  key={it.id}
                                  className="rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-900"
                                >
                                  {it.pengajar.nama}
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Edit Cell */}
      {editCell && activeKelas && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Atur Jadwal — {editCell.hari}
                </h3>
                <p className="text-xs text-slate-500">
                  {activeKelas.nama} •{" "}
                  {sesiList.find((s) => s.id === editCell.sesiId)?.nama}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditCell(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Mata Pelajaran (opsional)
              </label>
              <select
                value={cellMapelId}
                onChange={(e) => setCellMapelId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">— Tanpa Mapel Khusus —</option>
                {activeKelas.program.mapelList.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.namaIndo}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-2">
                Pilih Pengajar (boleh lebih dari 1)
              </label>
              {pengajarList.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Tambahkan tim pengajar terlebih dahulu di atas.
                </p>
              ) : (
                <div className="max-h-56 overflow-y-auto space-y-1.5">
                  {pengajarList.map((p) => {
                    const checked = cellPengajarIds.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs cursor-pointer ${
                          checked
                            ? "border-emerald-500 bg-emerald-50 font-bold text-emerald-900"
                            : "border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCellPengajar(p.id)}
                          className="h-4 w-4 accent-emerald-600"
                        />
                        <span>{p.nama}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditCell(null)}
                className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingCell}
                onClick={() => void saveCell()}
                className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                {savingCell ? "Menyimpan..." : "Simpan Jadwal"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
