"use client";

import { useMemo, useState } from "react";
import { Search, Star, FileText, Plus, Pencil, Trash2, X, ExternalLink, ArrowLeft, MoreVertical } from "lucide-react";
import toast from "react-hot-toast";

export type RppFileItem = {
  id: string;
  namaFile: string;
  driveFileId: string;
  mimeType: string;
  mapelLabel: string;
  catatan: string | null;
  programId: string;
  programNama: string;
  mapelId: string | null;
  mapelNama: string | null;
  starred: boolean;
};

type ProgramOption = { id: string; nama: string; mapels: { id: string; nama: string }[] };

export default function RppClient({
  initialFiles,
  programs,
  missing,
  canEdit,
}: {
  initialFiles: RppFileItem[];
  programs: ProgramOption[];
  missing: { programNama: string; mapelNama: string }[];
  canEdit: boolean;
}) {
  const [files, setFiles] = useState(initialFiles);
  const [query, setQuery] = useState("");
  const [programId, setProgramId] = useState("");
  const [mapelId, setMapelId] = useState("");
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [selected, setSelected] = useState<RppFileItem | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [editing, setEditing] = useState<RppFileItem | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ namaFile: "", driveFileId: "", programId: "", mapelId: "", mapelLabel: "" });

  const mapelOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of programs) {
      if (programId && p.id !== programId) continue;
      for (const m of p.mapels) seen.set(m.id, m.nama);
    }
    return [...seen.entries()].map(([id, nama]) => ({ id, nama })).sort((a, b) => a.nama.localeCompare(b.nama));
  }, [programs, programId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return files.filter((f) => {
      if (onlyStarred && !f.starred) return false;
      if (programId && f.programId !== programId) return false;
      if (mapelId && f.mapelId !== mapelId) return false;
      if (!q) return true;
      return [f.namaFile, f.programNama, f.mapelNama ?? "", f.mapelLabel]
        .join(" ")
        .toLowerCase()
        .includes(q);
    }).sort((a, b) => {
      // Berbintang paling atas sebagai akses cepat, lalu urut program/mapel/nama.
      if (a.starred !== b.starred) return a.starred ? -1 : 1;
      return (
        a.programNama.localeCompare(b.programNama) ||
        (a.mapelNama ?? a.mapelLabel).localeCompare(b.mapelNama ?? b.mapelLabel) ||
        a.namaFile.localeCompare(b.namaFile)
      );
    });
  }, [files, query, programId, mapelId, onlyStarred]);

  async function toggleStar(f: RppFileItem) {
    const next = !f.starred;
    setFiles((prev) => prev.map((x) => (x.id === f.id ? { ...x, starred: next } : x)));
    if (selected?.id === f.id) setSelected({ ...f, starred: next });
    try {
      const res = await fetch("/api/admin/rpp/star", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rppFileId: f.id, starred: next }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setFiles((prev) => prev.map((x) => (x.id === f.id ? { ...x, starred: f.starred } : x)));
      toast.error("Gagal menyimpan bintang");
    }
  }

  function openAdd() {
    setEditing(null);
    setForm({ namaFile: "", driveFileId: "", programId: programId || programs[0]?.id || "", mapelId: "", mapelLabel: "" });
    setShowForm(true);
  }

  function openEdit(f: RppFileItem) {
    setEditing(f);
    setForm({
      namaFile: f.namaFile,
      driveFileId: f.driveFileId,
      programId: f.programId,
      mapelId: f.mapelId ?? "",
      mapelLabel: f.mapelLabel,
    });
    setShowForm(true);
  }

  async function submitForm() {
    if (!form.namaFile.trim() || !form.driveFileId.trim() || !form.programId) {
      toast.error("Nama file, Drive file ID, dan program wajib diisi");
      return;
    }
    const payload = {
      namaFile: form.namaFile.trim(),
      driveFileId: form.driveFileId.trim(),
      programId: form.programId,
      mapelId: form.mapelId || null,
      mapelLabel: form.mapelLabel.trim(),
    };
    try {
      const res = await fetch(editing ? `/api/admin/rpp/${editing.id}` : "/api/admin/rpp", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "");
      toast.success(editing ? "RPP diperbarui, muat ulang halaman" : "RPP ditambah, muat ulang halaman");
      setShowForm(false);
      window.location.reload();
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "Gagal menyimpan RPP");
    }
  }

  async function remove(f: RppFileItem) {
    if (!confirm(`Hapus entri RPP "${f.namaFile}" dari Siakad? File di Drive tidak ikut terhapus.`)) return;
    try {
      const res = await fetch(`/api/admin/rpp/${f.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setFiles((prev) => prev.filter((x) => x.id !== f.id));
      if (selected?.id === f.id) setSelected(null);
      toast.success("Entri RPP dihapus");
    } catch {
      toast.error("Gagal menghapus entri RPP");
    }
  }

  const formMapels = programs.find((p) => p.id === form.programId)?.mapels ?? [];

  return (
    <div className="w-full min-w-0 max-w-full space-y-5 overflow-x-clip">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-full">
          <h1 className="text-3xl font-black" style={{ color: "var(--color-text)" }}>RPP</h1>
          <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>
            Rencana pembelajaran per program dan mapel. File tetap di Google Drive, dibaca langsung di sini.
          </p>
        </div>
        {canEdit && (
          <button onClick={openAdd} className="flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold text-white" style={{ background: "var(--color-primary)" }}>
            <Plus size={16} /> Tambah RPP
          </button>
        )}
      </div>

      <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap">
        <label className="flex w-full min-w-0 flex-1 items-center gap-2 rounded-xl border px-3 py-2 sm:w-auto" style={{ background: "var(--bg-card)", borderColor: "var(--color-border, #e5e7eb)" }}>
          <Search size={16} className="shrink-0" style={{ color: "var(--color-text-muted)" }} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama file, mapel, atau program…"
            className="w-full min-w-0 bg-transparent text-sm outline-none"
          />
        </label>
        <select value={programId} onChange={(e) => { setProgramId(e.target.value); setMapelId(""); }} className="w-full min-w-0 max-w-full rounded-xl border px-3 py-2 text-sm sm:w-auto" style={{ background: "var(--bg-card)" }}>
          <option value="">Semua Program</option>
          {programs.map((p) => <option key={p.id} value={p.id}>{p.nama}</option>)}
        </select>
        <select value={mapelId} onChange={(e) => setMapelId(e.target.value)} className="w-full min-w-0 max-w-full rounded-xl border px-3 py-2 text-sm sm:w-auto" style={{ background: "var(--bg-card)" }}>
          <option value="">Semua Mapel</option>
          {mapelOptions.map((m) => <option key={m.id} value={m.id}>{m.nama}</option>)}
        </select>
        <button
          onClick={() => setOnlyStarred(!onlyStarred)}
          className="flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold sm:w-auto sm:justify-start"
          style={onlyStarred ? { background: "#fef3c7", borderColor: "#f59e0b", color: "#92400e" } : { background: "var(--bg-card)" }}
        >
          <Star size={16} fill={onlyStarred ? "#f59e0b" : "none"} /> Berbintang
        </button>
      </div>

      <div className="grid w-full min-w-0 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="min-w-0 space-y-2">
          <p className="text-xs font-bold" style={{ color: "var(--color-text-muted)" }}>{filtered.length} file</p>
          {filtered.map((f) => (
            <div
              key={f.id}
              onClick={() => { setSelected(f); setMenuId(null); }}
              className="relative flex w-full min-w-0 max-w-full cursor-pointer items-start gap-2 rounded-2xl border p-3 sm:gap-3"
              style={{
                background: "var(--bg-card)",
                borderColor: selected?.id === f.id ? "var(--color-primary)" : "var(--color-border, #e5e7eb)",
              }}
            >
              <FileText size={20} className="mt-0.5 shrink-0" style={{ color: "var(--color-primary)" }} />
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-bold">{f.namaFile}</p>
                <p className="break-words text-xs" style={{ color: "var(--color-text-muted)" }}>
                  {f.programNama} · {f.mapelNama ?? f.mapelLabel}
                  {f.catatan ? ` · ${f.catatan}` : ""}
                </p>
              </div>
              <button
                aria-label={f.starred ? "Hapus bintang" : "Bintangi"}
                onClick={(e) => { e.stopPropagation(); toggleStar(f); }}
                className="shrink-0 rounded-lg p-1"
              >
                <Star size={18} fill={f.starred ? "#f59e0b" : "none"} color={f.starred ? "#f59e0b" : "var(--color-text-muted)"} />
              </button>
              {canEdit && (
                <div className="relative shrink-0">
                  <button
                    aria-label="Menu file"
                    onClick={(e) => { e.stopPropagation(); setMenuId(menuId === f.id ? null : f.id); }}
                    className="rounded-lg p-1"
                  >
                    <MoreVertical size={18} style={{ color: "var(--color-text-muted)" }} />
                  </button>
                  {menuId === f.id && (
                    <div
                      className="absolute right-0 top-full z-20 mt-1 w-36 overflow-hidden rounded-xl border shadow-lg"
                      style={{ background: "var(--bg-card)", borderColor: "var(--color-border, #e5e7eb)" }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        onClick={() => { setMenuId(null); openEdit(f); }}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm"
                      >
                        <Pencil size={15} style={{ color: "var(--color-text-muted)" }} /> Ubah
                      </button>
                      <button
                        onClick={() => { setMenuId(null); remove(f); }}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm"
                        style={{ color: "#dc2626" }}
                      >
                        <Trash2 size={15} /> Hapus
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
          {filtered.length === 0 && (
            <p className="rounded-2xl border p-6 text-center text-sm" style={{ background: "var(--bg-card)", color: "var(--color-text-muted)" }}>
              {onlyStarred ? "Belum ada file berbintang. Ketuk bintang di file untuk akses cepat." : "Tidak ada RPP yang cocok dengan pencarian/filter."}
            </p>
          )}
        </div>

        <div className="min-w-0">
          {selected ? (
            <div
              className="fixed inset-0 z-40 flex flex-col overflow-hidden lg:static lg:rounded-2xl lg:border"
              style={{ background: "var(--bg-card)" }}
            >
              <div className="flex items-center gap-2 border-b p-3">
                <button
                  onClick={() => setSelected(null)}
                  aria-label="Kembali ke daftar RPP"
                  className="shrink-0 rounded-lg p-1 lg:hidden"
                >
                  <ArrowLeft size={20} />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-bold">{selected.namaFile}</p>
                  <p className="break-words text-xs" style={{ color: "var(--color-text-muted)" }}>
                    {selected.programNama} · {selected.mapelNama ?? selected.mapelLabel}
                  </p>
                </div>
                <button onClick={() => toggleStar(selected)} aria-label="Bintangi" className="rounded-lg p-1">
                  <Star size={18} fill={selected.starred ? "#f59e0b" : "none"} color={selected.starred ? "#f59e0b" : "var(--color-text-muted)"} />
                </button>
                <a
                  href={`https://drive.google.com/file/d/${selected.driveFileId}/view`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex shrink-0 items-center gap-1 text-xs font-bold"
                  style={{ color: "var(--color-primary)" }}
                >
                  Buka di Drive <ExternalLink size={14} />
                </a>
              </div>
              <iframe
                key={selected.id}
                src={`https://drive.google.com/file/d/${selected.driveFileId}/preview`}
                title={selected.namaFile}
                className="min-h-0 w-full flex-1 lg:h-[75vh] lg:flex-none"
                allow="autoplay"
              />
            </div>
          ) : (
            <div className="hidden h-64 items-center justify-center rounded-2xl border p-6 text-center text-sm lg:flex" style={{ background: "var(--bg-card)", color: "var(--color-text-muted)" }}>
              Pilih file RPP di daftar untuk membacanya di sini.
            </div>
          )}

          {missing.length > 0 && (
            <details className="mt-4 rounded-2xl border p-4" style={{ background: "var(--bg-card)" }}>
              <summary className="cursor-pointer text-sm font-bold">Mapel yang belum ada RPP-nya ({missing.length})</summary>
              <ul className="mt-2 space-y-1 text-sm" style={{ color: "var(--color-text-muted)" }}>
                {missing.map((m, i) => <li key={i}>{m.programNama} — {m.mapelNama}</li>)}
              </ul>
            </details>
          )}
        </div>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full min-w-0 max-w-md space-y-3 overflow-y-auto rounded-2xl p-5" style={{ background: "var(--bg-card)" }}>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black">{editing ? "Ubah RPP" : "Tambah RPP"}</h2>
              <button onClick={() => setShowForm(false)} aria-label="Tutup"><X size={18} /></button>
            </div>
            <input value={form.namaFile} onChange={(e) => setForm({ ...form, namaFile: e.target.value })} placeholder="Nama file" className="w-full rounded-xl border px-3 py-2 text-sm" />
            <input value={form.driveFileId} onChange={(e) => setForm({ ...form, driveFileId: e.target.value })} placeholder="Drive file ID (dari tautan Drive)" className="w-full rounded-xl border px-3 py-2 text-sm" />
            <select value={form.programId} onChange={(e) => setForm({ ...form, programId: e.target.value, mapelId: "" })} className="w-full rounded-xl border px-3 py-2 text-sm">
              {programs.map((p) => <option key={p.id} value={p.id}>{p.nama}</option>)}
            </select>
            <select value={form.mapelId} onChange={(e) => setForm({ ...form, mapelId: e.target.value })} className="w-full rounded-xl border px-3 py-2 text-sm">
              <option value="">Mapel belum ditentukan</option>
              {formMapels.map((m) => <option key={m.id} value={m.id}>{m.nama}</option>)}
            </select>
            <input value={form.mapelLabel} onChange={(e) => setForm({ ...form, mapelLabel: e.target.value })} placeholder="Label mapel (bila belum ditentukan)" className="w-full rounded-xl border px-3 py-2 text-sm" />
            <button onClick={submitForm} className="w-full rounded-xl px-4 py-2 text-sm font-bold text-white" style={{ background: "var(--color-primary)" }}>
              Simpan
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
