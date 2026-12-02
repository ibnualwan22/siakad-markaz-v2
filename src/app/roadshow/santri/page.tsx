"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Plus, Pencil, Trash2, Upload, Download, Search, X } from "lucide-react";
import { useRoadshow } from "@/components/roadshow/roadshow-context";

type KelasOpt = {
  id: string;
  nama: string;
  program: { id: string; namaIndo: string };
};

type SantriRow = {
  id: string;
  nama: string;
  namaArab: string | null;
  gender: string;
  tempatLahir: string | null;
  tanggalLahir: string | null;
  alamat: string | null;
  noSyahadah: string | null;
  statusSyahadah: string;
  kelasId: string | null;
  kelas: { id: string; nama: string; program: { namaIndo: string } } | null;
};

export default function RoadshowSantriPage() {
  const { activeEventId, activeEvent, canEdit, refreshEvents } = useRoadshow();
  const [santriList, setSantriList] = useState<SantriRow[]>([]);
  const [kelasList, setKelasList] = useState<KelasOpt[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [filterKelas, setFilterKelas] = useState("");

  // Modal Tambah/Edit
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<SantriRow | null>(null);
  const [nama, setNama] = useState("");
  const [namaArab, setNamaArab] = useState("");
  const [gender, setGender] = useState("BANIN");
  const [kelasId, setKelasId] = useState("");
  const [tempatLahir, setTempatLahir] = useState("");
  const [tanggalLahir, setTanggalLahir] = useState("");
  const [alamat, setAlamat] = useState("");
  const [noSyahadah, setNoSyahadah] = useState("");
  const [saving, setSaving] = useState(false);

  // Modal Import Massal (Paste Excel/TSV/CSV)
  const [showImport, setShowImport] = useState(false);
  const [importKelasId, setImportKelasId] = useState("");
  const [importText, setImportText] = useState("");
  const [importing, setImporting] = useState(false);

  const loadData = useCallback(async () => {
    if (!activeEventId) return;
    setLoading(true);
    try {
      const [sRes, pRes] = await Promise.all([
        fetch(`/api/roadshow/santri?eventId=${activeEventId}`),
        fetch(`/api/roadshow/programs?eventId=${activeEventId}`),
      ]);
      if (sRes.ok) {
        const sData = await sRes.json();
        setSantriList(sData.santriList ?? []);
      }
      if (pRes.ok) {
        const pData = await pRes.json();
        setKelasList(pData.kelasList ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [activeEventId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return santriList.filter((s) => {
      if (filterKelas && (s.kelasId ?? "") !== filterKelas) return false;
      if (!q) return true;
      return (
        s.nama.toLowerCase().includes(q) ||
        (s.alamat ?? "").toLowerCase().includes(q) ||
        (s.tempatLahir ?? "").toLowerCase().includes(q)
      );
    });
  }, [santriList, search, filterKelas]);

  function openCreate() {
    setEditing(null);
    setNama("");
    setNamaArab("");
    setGender("BANIN");
    setKelasId(filterKelas || kelasList[0]?.id || "");
    setTempatLahir("");
    setTanggalLahir("");
    setAlamat("");
    setNoSyahadah("");
    setShowModal(true);
  }

  function openEdit(s: SantriRow) {
    setEditing(s);
    setNama(s.nama);
    setNamaArab(s.namaArab ?? "");
    setGender(s.gender);
    setKelasId(s.kelasId ?? "");
    setTempatLahir(s.tempatLahir ?? "");
    setTanggalLahir(s.tanggalLahir ?? "");
    setAlamat(s.alamat ?? "");
    setNoSyahadah(s.noSyahadah ?? "");
    setShowModal(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!nama.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/roadshow/santri", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editing ? { id: editing.id } : { eventId: activeEventId }),
          nama,
          namaArab,
          gender,
          kelasId: kelasId || null,
          tempatLahir,
          tanggalLahir,
          alamat,
          noSyahadah,
        }),
      });
      if (!res.ok) {
        toast.error("Gagal menyimpan santri");
        return;
      }
      toast.success(editing ? "Data santri diperbarui" : "Santri ditambahkan");
      setShowModal(false);
      await Promise.all([loadData(), refreshEvents()]);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(s: SantriRow) {
    if (!confirm(`Hapus santri "${s.nama}"?`)) return;
    const res = await fetch(`/api/roadshow/santri?id=${s.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Gagal menghapus santri");
      return;
    }
    toast.success("Santri dihapus");
    await Promise.all([loadData(), refreshEvents()]);
  }

  async function handleBulkImport() {
    const lines = importText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      toast.error("Tempel data santri terlebih dahulu");
      return;
    }
    const items = lines.map((line) => {
      const cols = line.includes("\t") ? line.split("\t") : line.split(",");
      return {
        nama: (cols[0] ?? "").trim(),
        tempatLahir: (cols[1] ?? "").trim() || null,
        tanggalLahir: (cols[2] ?? "").trim() || null,
        alamat: (cols[3] ?? "").trim() || null,
        gender:
          (cols[4] ?? "").trim().toUpperCase() === "BANAT" ? "BANAT" : "BANIN",
      };
    });

    setImporting(true);
    try {
      const res = await fetch("/api/roadshow/santri", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: activeEventId,
          kelasId: importKelasId || null,
          items,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Gagal import santri");
        return;
      }
      toast.success(`${data.createdCount} santri berhasil diimpor`);
      setImportText("");
      setShowImport(false);
      await Promise.all([loadData(), refreshEvents()]);
    } finally {
      setImporting(false);
    }
  }

  function handleExportCsv() {
    const header = [
      "No",
      "Nama Lengkap",
      "Gender",
      "Tempat Lahir",
      "Tanggal Lahir",
      "Alamat",
      "Kelas",
      "Program",
    ];
    const rows = filtered.map((s, idx) => [
      idx + 1,
      s.nama,
      s.gender,
      s.tempatLahir ?? "",
      s.tanggalLahir ?? "",
      s.alamat ?? "",
      s.kelas?.nama ?? "",
      s.kelas?.program?.namaIndo ?? "",
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `santri-roadshow-${activeEvent?.nama || "export"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            Data Santri Roadshow
          </h1>
          <p className="text-sm text-slate-500">
            Input nama lengkap santri, tempat &amp; tanggal lahir, alamat, dan kelas
            untuk <strong>{activeEvent.nama}</strong>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => {
                  setImportKelasId(filterKelas || kelasList[0]?.id || "");
                  setShowImport(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
              >
                <Upload className="h-4 w-4" />
                Import Massal
              </button>
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Tambah Santri
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama santri / alamat / tempat lahir..."
            className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <select
          value={filterKelas}
          onChange={(e) => setFilterKelas(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
        >
          <option value="">Semua Kelas ({santriList.length})</option>
          {kelasList.map((k) => (
            <option key={k.id} value={k.id}>
              {k.nama} — {k.program.namaIndo}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full text-left text-xs min-w-[780px]">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-bold">No</th>
              <th className="px-4 py-3 font-bold">Nama Santri</th>
              <th className="px-4 py-3 font-bold">Tempat, Tanggal Lahir</th>
              <th className="px-4 py-3 font-bold">Alamat</th>
              <th className="px-4 py-3 font-bold">Kelas / Program</th>
              {canEdit && <th className="px-4 py-3 font-bold text-right">Aksi</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  Memuat data santri...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  Belum ada data santri.
                </td>
              </tr>
            ) : (
              filtered.map((s, idx) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 text-slate-500">{idx + 1}</td>
                  <td className="px-4 py-3">
                    <div className="font-bold text-slate-900">{s.nama}</div>
                    <div className="text-[11px] text-slate-500">
                      {s.gender}
                      {s.namaArab ? ` • ${s.namaArab}` : ""}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {[s.tempatLahir, s.tanggalLahir].filter(Boolean).join(", ") || "-"}
                  </td>
                  <td className="px-4 py-3 text-slate-600 max-w-xs truncate">
                    {s.alamat || "-"}
                  </td>
                  <td className="px-4 py-3">
                    {s.kelas ? (
                      <span className="inline-flex rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                        {s.kelas.nama} • {s.kelas.program.namaIndo}
                      </span>
                    ) : (
                      <span className="text-slate-400">Belum masuk kelas</span>
                    )}
                  </td>
                  {canEdit && (
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(s)}
                          className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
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

      {/* Create/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <h3 className="text-base font-extrabold text-slate-900">
                {editing ? "Edit Data Santri" : "Tambah Santri Roadshow"}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nama Lengkap Santri *
                </label>
                <input
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Nama Arab (opsional)
                  </label>
                  <input
                    value={namaArab}
                    onChange={(e) => setNamaArab(e.target.value)}
                    dir="rtl"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-right"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Jenis Kelamin
                  </label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="BANIN">BANIN (Putra)</option>
                    <option value="BANAT">BANAT (Putri)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tempat Lahir
                  </label>
                  <input
                    value={tempatLahir}
                    onChange={(e) => setTempatLahir(e.target.value)}
                    placeholder="mis. Kediri"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tanggal Lahir
                  </label>
                  <input
                    value={tanggalLahir}
                    onChange={(e) => setTanggalLahir(e.target.value)}
                    placeholder="mis. 15 Mei 2008"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Alamat Lengkap
                </label>
                <textarea
                  value={alamat}
                  onChange={(e) => setAlamat(e.target.value)}
                  rows={2}
                  placeholder="mis. Jl. Raya Pare No. 10, Kediri"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Kelas
                  </label>
                  <select
                    value={kelasId}
                    onChange={(e) => setKelasId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">— Belum Masuk Kelas —</option>
                    {kelasList.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.nama} ({k.program.namaIndo})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    No. Syahadah (opsional)
                  </label>
                  <input
                    value={noSyahadah}
                    onChange={(e) => setNoSyahadah(e.target.value)}
                    placeholder="mis. RS-001/MA/2026"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  {saving ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Import Modal */}
      {showImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-extrabold text-slate-900">
                Import Massal Santri (Salin dari Excel / CSV)
              </h3>
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Tempel langsung baris dari Excel (dipisah Tab) atau CSV (dipisah koma)
              dengan urutan kolom:
              <br />
              <code className="font-bold text-emerald-700">
                Nama Lengkap, Tempat Lahir, Tanggal Lahir, Alamat, BANIN/BANAT
              </code>
            </p>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Masukkan ke Kelas (opsional)
              </label>
              <select
                value={importKelasId}
                onChange={(e) => setImportKelasId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">— Tanpa Kelas Dulu —</option>
                {kelasList.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.nama} ({k.program.namaIndo})
                  </option>
                ))}
              </select>
            </div>
            <textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              rows={8}
              placeholder={"Ahmad Fauzi, Kediri, 12 Mei 2008, Pare Kediri, BANIN\nSiti Aisyah, Malang, 03 Juni 2009, Lowokwaru Malang, BANAT"}
              className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => void handleBulkImport()}
                className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                {importing ? "Mengimpor..." : "Import Sekarang"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
