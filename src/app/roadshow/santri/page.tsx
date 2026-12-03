"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import * as XLSX from "xlsx";
import {
  Plus,
  Pencil,
  Trash2,
  Upload,
  Download,
  FileSpreadsheet,
  Search,
  X,
} from "lucide-react";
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

type ParsedImportItem = {
  nama: string;
  namaArab: string | null;
  gender: "BANIN" | "BANAT";
  tempatLahir: string | null;
  tanggalLahir: string | null;
  alamat: string | null;
};

function normalizeGender(raw: string): "BANIN" | "BANAT" {
  const v = raw.trim().toUpperCase();
  if (v === "BANAT" || v === "P" || v === "PEREMPUAN" || v === "PUTRI") {
    return "BANAT";
  }
  return "BANIN";
}

function parseExcelRows(matrix: unknown[][]): ParsedImportItem[] {
  const nonEmpty = matrix.filter(
    (row) => Array.isArray(row) && row.some((c) => String(c ?? "").trim() !== "")
  );
  if (nonEmpty.length === 0) return [];

  const firstRow = nonEmpty[0].map((c) => String(c ?? "").trim().toLowerCase());
  const looksLikeHeader = firstRow.some(
    (h) =>
      h.includes("nama") ||
      h.includes("tempat") ||
      h.includes("tanggal") ||
      h.includes("alamat") ||
      h.includes("gender") ||
      h.includes("kelamin")
  );

  let idxNama = 0;
  let idxNamaArab = 1;
  let idxGender = 2;
  let idxTempat = 3;
  let idxTanggal = 4;
  let idxAlamat = 5;

  const dataRows = looksLikeHeader ? nonEmpty.slice(1) : nonEmpty;

  if (looksLikeHeader) {
    const findIdx = (pred: (h: string) => boolean) => firstRow.findIndex(pred);
    const fNama = findIdx(
      (h) => (h.includes("nama") && !h.includes("arab")) || h === "santri"
    );
    const fNamaArab = findIdx((h) => h.includes("arab"));
    const fGender = findIdx(
      (h) => h.includes("gender") || h.includes("kelamin") || h === "jk" || h === "l/p"
    );
    const fTempat = findIdx((h) => h.includes("tempat"));
    const fTanggal = findIdx((h) => h.includes("tanggal") || h.includes("tgl"));
    const fAlamat = findIdx((h) => h.includes("alamat"));

    if (fNama >= 0) idxNama = fNama;
    idxNamaArab = fNamaArab;
    idxGender = fGender;
    idxTempat = fTempat;
    idxTanggal = fTanggal;
    idxAlamat = fAlamat;
  }

  const items: ParsedImportItem[] = [];
  for (const row of dataRows) {
    const cell = (i: number) => (i >= 0 ? String(row[i] ?? "").trim() : "");
    const nama = cell(idxNama);
    if (!nama) continue;
    items.push({
      nama,
      namaArab: cell(idxNamaArab) || null,
      gender: normalizeGender(cell(idxGender)),
      tempatLahir: cell(idxTempat) || null,
      tanggalLahir: cell(idxTanggal) || null,
      alamat: cell(idxAlamat) || null,
    });
  }
  return items;
}

export default function RoadshowSantriPage() {
  const { activeEventId, activeEvent, canEdit, refreshEvents } = useRoadshow();
  const [santriList, setSantriList] = useState<SantriRow[]>([]);
  const [kelasList, setKelasList] = useState<KelasOpt[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [filterKelas, setFilterKelas] = useState("");

  // Modal Tambah/Edit (Nomor Syahadah digenerate otomatis sistem)
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<SantriRow | null>(null);
  const [nama, setNama] = useState("");
  const [namaArab, setNamaArab] = useState("");
  const [gender, setGender] = useState("BANIN");
  const [kelasId, setKelasId] = useState("");
  const [tempatLahir, setTempatLahir] = useState("");
  const [tanggalLahir, setTanggalLahir] = useState("");
  const [alamat, setAlamat] = useState("");
  const [saving, setSaving] = useState(false);

  // Modal Import Excel
  const [showImport, setShowImport] = useState(false);
  const [importKelasId, setImportKelasId] = useState("");
  const [importFileName, setImportFileName] = useState("");
  const [parsedItems, setParsedItems] = useState<ParsedImportItem[]>([]);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  function handleDownloadTemplate() {
    const aoa = [
      [
        "Nama Lengkap",
        "Nama Arab",
        "Gender (BANIN/BANAT)",
        "Tempat Lahir",
        "Tanggal Lahir",
        "Alamat",
      ],
      [
        "Ahmad Fauzi",
        "أحمد فوزي",
        "BANIN",
        "Kediri",
        "12 Mei 2008",
        "Jl. Raya Pare No. 10, Kediri",
      ],
      [
        "Siti Aisyah",
        "سيتي عائشة",
        "BANAT",
        "Malang",
        "03 Juni 2009",
        "Lowokwaru, Kota Malang",
      ],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [
      { wch: 26 },
      { wch: 22 },
      { wch: 22 },
      { wch: 18 },
      { wch: 18 },
      { wch: 36 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Template Santri");
    XLSX.writeFile(wb, "template-import-santri-roadshow.xlsx");
    toast.success("Template Excel berhasil diunduh");
  }

  function handleExcelFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = new Uint8Array(ev.target?.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: "array" });
        const firstSheetName = wb.SheetNames[0];
        if (!firstSheetName) {
          toast.error("File Excel kosong");
          setParsedItems([]);
          return;
        }
        const sheet = wb.Sheets[firstSheetName];
        const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
          header: 1,
          raw: false,
          defval: "",
        });
        const items = parseExcelRows(matrix);
        if (items.length === 0) {
          toast.error("Tidak ada baris data santri valid pada file Excel.");
          setParsedItems([]);
          return;
        }
        setParsedItems(items);
        toast.success(`${items.length} baris santri siap diimpor`);
      } catch (err) {
        console.error(err);
        toast.error("Gagal membaca file Excel. Pastikan format .xlsx / .xls valid.");
        setParsedItems([]);
      }
    };
    reader.readAsArrayBuffer(file);
  }

  async function handleBulkImport() {
    if (parsedItems.length === 0) {
      toast.error("Pilih file Excel terlebih dahulu");
      return;
    }

    setImporting(true);
    try {
      const res = await fetch("/api/roadshow/santri", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: activeEventId,
          kelasId: importKelasId || null,
          items: parsedItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Gagal import santri");
        return;
      }
      toast.success(`${data.createdCount} santri berhasil diimpor`);
      setParsedItems([]);
      setImportFileName("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      setShowImport(false);
      await Promise.all([loadData(), refreshEvents()]);
    } finally {
      setImporting(false);
    }
  }

  function handleExportExcel() {
    const header = [
      "No",
      "Nama Lengkap",
      "Nama Arab",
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
      s.namaArab ?? "",
      s.gender,
      s.tempatLahir ?? "",
      s.tanggalLahir ?? "",
      s.alamat ?? "",
      s.kelas?.nama ?? "",
      s.kelas?.program?.namaIndo ?? "",
    ]);
    const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
    ws["!cols"] = [
      { wch: 5 },
      { wch: 26 },
      { wch: 22 },
      { wch: 10 },
      { wch: 18 },
      { wch: 18 },
      { wch: 34 },
      { wch: 18 },
      { wch: 22 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Data Santri");
    const safeName = (activeEvent?.nama || "roadshow").replace(/[^a-zA-Z0-9-_ ]/g, "").trim();
    XLSX.writeFile(wb, `santri-roadshow-${safeName || "export"}.xlsx`);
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
            Kelola data santri untuk <strong>{activeEvent.nama}</strong>. Nomor
            syahadah digenerate otomatis oleh sistem.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Template Excel
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            Export Excel
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => {
                  setImportKelasId(filterKelas || kelasList[0]?.id || "");
                  setParsedItems([]);
                  setImportFileName("");
                  setShowImport(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
              >
                <Upload className="h-4 w-4" />
                Import Excel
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

      {/* Create/Edit Modal (tanpa input No. Syahadah — auto-generated sistem) */}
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

      {/* Excel Import Modal */}
      {showImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Import Santri dari Excel (.xlsx)
                </h3>
                <p className="text-xs text-slate-500">
                  Nomor syahadah akan digenerate otomatis oleh sistem.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
              <div className="text-xs text-emerald-900">
                <div className="font-bold">Belum punya format Excel?</div>
                <div className="text-emerald-800/80">
                  Kolom: Nama Lengkap, Nama Arab, Gender (BANIN/BANAT), Tempat Lahir, Tanggal Lahir, Alamat.
                </div>
              </div>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer shrink-0"
              >
                <FileSpreadsheet className="h-4 w-4" />
                Unduh Template (.xlsx)
              </button>
            </div>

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

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Pilih File Excel (.xlsx / .xls)
              </label>
              <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center hover:border-emerald-400 hover:bg-emerald-50/30 transition cursor-pointer">
                <Upload className="h-7 w-7 text-slate-400 mb-2" />
                <span className="text-xs font-bold text-slate-700">
                  {importFileName ? importFileName : "Klik untuk pilih file Excel (.xlsx / .xls)"}
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5">
                  Mendukung format .xlsx, .xls, dan .csv
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleExcelFileChange}
                  className="hidden"
                />
              </label>
            </div>

            {parsedItems.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">
                    Pratinjau Data ({parsedItems.length} santri terbaca)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setParsedItems([]);
                      setImportFileName("");
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                    className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                  >
                    Hapus file
                  </button>
                </div>
                <div className="max-h-56 overflow-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-[11px]">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-2.5 py-2 font-bold">No</th>
                        <th className="px-2.5 py-2 font-bold">Nama Lengkap</th>
                        <th className="px-2.5 py-2 font-bold">Gender</th>
                        <th className="px-2.5 py-2 font-bold">TTL</th>
                        <th className="px-2.5 py-2 font-bold">Alamat</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {parsedItems.slice(0, 20).map((item, idx) => (
                        <tr key={idx}>
                          <td className="px-2.5 py-1.5 text-slate-400">{idx + 1}</td>
                          <td className="px-2.5 py-1.5 font-semibold text-slate-900">
                            {item.nama}
                            {item.namaArab ? (
                              <span className="ml-1 text-slate-400">({item.namaArab})</span>
                            ) : null}
                          </td>
                          <td className="px-2.5 py-1.5">{item.gender}</td>
                          <td className="px-2.5 py-1.5 text-slate-600">
                            {[item.tempatLahir, item.tanggalLahir].filter(Boolean).join(", ") || "-"}
                          </td>
                          <td className="px-2.5 py-1.5 text-slate-600 truncate max-w-[180px]">
                            {item.alamat || "-"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {parsedItems.length > 20 && (
                    <div className="bg-slate-50 px-3 py-1.5 text-center text-[11px] text-slate-500">
                      ... dan {parsedItems.length - 20} baris lainnya
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={importing || parsedItems.length === 0}
                onClick={() => void handleBulkImport()}
                className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                {importing
                  ? "Mengimpor..."
                  : `Import ${parsedItems.length > 0 ? `${parsedItems.length} ` : ""}Santri`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
