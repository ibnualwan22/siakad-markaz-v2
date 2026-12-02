"use client";

import React, { useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import {
  Plus,
  Pencil,
  Trash2,
  MapPin,
  Users,
  Layers,
  Clock,
  CalendarDays,
  ClipboardCheck,
  Award,
  FileBadge2,
  CheckCircle2,
  X,
} from "lucide-react";
import { useRoadshow, type RoadshowEventSummary } from "@/components/roadshow/roadshow-context";

function fmtDateInput(iso: string | null) {
  if (!iso) return "";
  return iso.slice(0, 10);
}

function fmtDateDisplay(iso: string | null) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function RoadshowDashboardPage() {
  const {
    events,
    activeEvent,
    activeEventId,
    setActiveEventId,
    refreshEvents,
    loadingEvents,
    canEdit,
  } = useRoadshow();

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<RoadshowEventSummary | null>(null);
  const [nama, setNama] = useState("");
  const [lembagaMitra, setLembagaMitra] = useState("");
  const [kota, setKota] = useState("");
  const [tanggalMulai, setTanggalMulai] = useState("");
  const [tanggalSelesai, setTanggalSelesai] = useState("");
  const [jumlahUsbu, setJumlahUsbu] = useState<number>(2);
  const [status, setStatus] = useState<string>("AKTIF");
  const [saving, setSaving] = useState(false);

  function openCreate() {
    setEditing(null);
    setNama("");
    setLembagaMitra("");
    setKota("");
    setTanggalMulai("");
    setTanggalSelesai("");
    setJumlahUsbu(2);
    setStatus("AKTIF");
    setShowModal(true);
  }

  function openEdit(ev: RoadshowEventSummary) {
    setEditing(ev);
    setNama(ev.nama);
    setLembagaMitra(ev.lembagaMitra);
    setKota(ev.kota ?? "");
    setTanggalMulai(fmtDateInput(ev.tanggalMulai));
    setTanggalSelesai(fmtDateInput(ev.tanggalSelesai));
    setJumlahUsbu(ev.jumlahUsbu);
    setStatus(ev.status);
    setShowModal(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!nama.trim() || !lembagaMitra.trim()) {
      toast.error("Nama kegiatan dan lembaga mitra wajib diisi");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/roadshow/events", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editing ? { id: editing.id } : {}),
          nama,
          lembagaMitra,
          kota,
          tanggalMulai: tanggalMulai || null,
          tanggalSelesai: tanggalSelesai || null,
          jumlahUsbu,
          status,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Gagal menyimpan kegiatan");
        return;
      }
      toast.success(editing ? "Kegiatan diperbarui" : "Kegiatan roadshow dibuat");
      setShowModal(false);
      await refreshEvents();
      if (!editing && data.event?.id) {
        setActiveEventId(data.event.id);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(ev: RoadshowEventSummary) {
    if (
      !confirm(
        `Hapus kegiatan "${ev.nama}" beserta seluruh data santri, program, absensi, dan nilainya?`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/roadshow/events?id=${ev.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Gagal menghapus kegiatan");
      return;
    }
    toast.success("Kegiatan dihapus");
    await refreshEvents();
  }

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 p-6 sm:p-8 text-white shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 px-3 py-1 text-xs font-bold text-emerald-300">
              <MapPin className="h-3.5 w-3.5" />
              Roadshow Markaz Arabiyah
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Portal Pengelolaan Roadshow
            </h1>
            <p className="text-sm text-slate-300 max-w-2xl">
              Kelola program kerjasama Markaz Arabiyah bersama lembaga pendidikan
              mitra: santri, program &amp; mapel mandiri, jadwal pengajar, absensi,
              nilai usbu&apos;i, hingga cetak syahadah ber-QR verifikasi.
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2.5 text-sm font-bold text-slate-950 transition cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Buat Kegiatan Roadshow
            </button>
          )}
        </div>

        {/* Active Event Summary Cards */}
        {activeEvent && (
          <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-white/10 border border-white/10 p-3.5">
              <div className="text-[11px] text-emerald-200 font-semibold">
                Santri Terdaftar
              </div>
              <div className="mt-1 text-2xl font-black">
                {activeEvent._count?.santriList ?? 0}
              </div>
            </div>
            <div className="rounded-xl bg-white/10 border border-white/10 p-3.5">
              <div className="text-[11px] text-emerald-200 font-semibold">
                Program / Kelas
              </div>
              <div className="mt-1 text-2xl font-black">
                {activeEvent._count?.programs ?? 0} /{" "}
                {activeEvent._count?.kelasList ?? 0}
              </div>
            </div>
            <div className="rounded-xl bg-white/10 border border-white/10 p-3.5">
              <div className="text-[11px] text-emerald-200 font-semibold">
                Pengajar / Sesi
              </div>
              <div className="mt-1 text-2xl font-black">
                {activeEvent._count?.pengajarList ?? 0} /{" "}
                {activeEvent._count?.sesiList ?? 0}
              </div>
            </div>
            <div className="rounded-xl bg-white/10 border border-white/10 p-3.5">
              <div className="text-[11px] text-emerald-200 font-semibold">
                Skema Penilaian
              </div>
              <div className="mt-1 text-2xl font-black">
                {activeEvent.jumlahUsbu} Usbu&apos;
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Quick Shortcuts for Active Event */}
      {activeEvent && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { href: "/roadshow/program", label: "Program & Kelas", icon: Layers },
            { href: "/roadshow/santri", label: "Data Santri", icon: Users },
            { href: "/roadshow/sesi", label: "Sesi Masuk", icon: Clock },
            { href: "/roadshow/jadwal", label: "Jadwal Pengajar", icon: CalendarDays },
            { href: "/roadshow/absensi", label: "Absen Harian", icon: ClipboardCheck },
            { href: "/roadshow/nilai", label: "Nilai Usbu'i", icon: Award },
          ].map((s) => {
            const Icon = s.icon;
            return (
              <Link
                key={s.href}
                href={s.href}
                className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-4 text-center text-xs font-bold text-slate-700 shadow-xs transition hover:border-emerald-400 hover:bg-emerald-50/40 hover:text-emerald-900"
              >
                <Icon className="h-5 w-5 text-emerald-600" />
                <span>{s.label}</span>
              </Link>
            );
          })}
        </div>
      )}

      {/* List of Roadshow Events */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Daftar Kegiatan Roadshow
            </h2>
            <p className="text-xs text-slate-500">
              Klik kegiatan untuk menjadikannya kegiatan aktif pada seluruh menu.
            </p>
          </div>
          {activeEvent && (
            <Link
              href="/roadshow/syahadah"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              <FileBadge2 className="h-4 w-4 text-emerald-400" />
              Cetak Syahadah
            </Link>
          )}
        </div>

        {loadingEvents ? (
          <div className="py-10 text-center text-sm text-slate-500">
            Memuat daftar kegiatan roadshow...
          </div>
        ) : events.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
            <p className="text-sm font-semibold text-slate-700">
              Belum ada kegiatan roadshow.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Buat kegiatan roadshow pertama untuk mulai menambahkan program,
              kelas, santri, jadwal, absensi, nilai, dan syahadah.
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={openCreate}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Buat Kegiatan Pertama
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {events.map((ev) => {
              const selected = ev.id === activeEventId;
              return (
                <div
                  key={ev.id}
                  onClick={() => setActiveEventId(ev.id)}
                  className={`rounded-2xl border-2 p-5 transition cursor-pointer ${
                    selected
                      ? "border-emerald-500 bg-emerald-50/40 shadow-sm"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            ev.status === "AKTIF"
                              ? "bg-emerald-100 text-emerald-800"
                              : ev.status === "SELESAI"
                                ? "bg-blue-100 text-blue-800"
                                : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          {ev.status}
                        </span>
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                          {ev.jumlahUsbu} Usbu&apos;
                        </span>
                        {selected && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Aktif Dipilih
                          </span>
                        )}
                      </div>
                      <h3 className="mt-2 text-base font-extrabold text-slate-900">
                        {ev.nama}
                      </h3>
                      <p className="text-xs font-semibold text-slate-600">
                        {ev.lembagaMitra}
                        {ev.kota ? ` • ${ev.kota}` : ""}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {fmtDateDisplay(ev.tanggalMulai)} s.d.{" "}
                        {fmtDateDisplay(ev.tanggalSelesai)}
                      </p>
                    </div>

                    {canEdit && (
                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => openEdit(ev)}
                          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                          title="Edit kegiatan"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(ev)}
                          className="rounded-lg p-2 text-rose-500 hover:bg-rose-50 cursor-pointer"
                          title="Hapus kegiatan"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap gap-3 border-t border-slate-200/80 pt-3 text-xs text-slate-600">
                    <span>
                      <strong>{ev._count?.santriList ?? 0}</strong> santri
                    </span>
                    <span>•</span>
                    <span>
                      <strong>{ev._count?.programs ?? 0}</strong> program
                    </span>
                    <span>•</span>
                    <span>
                      <strong>{ev._count?.kelasList ?? 0}</strong> kelas
                    </span>
                    <span>•</span>
                    <span>
                      <strong>{ev._count?.pengajarList ?? 0}</strong> pengajar
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <h3 className="text-lg font-extrabold text-slate-900">
                {editing ? "Edit Kegiatan Roadshow" : "Buat Kegiatan Roadshow"}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nama Kegiatan Roadshow *
                </label>
                <input
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  placeholder="mis. Roadshow Bahasa Arab Angkatan I"
                  required
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Nama Lembaga Mitra *
                  </label>
                  <input
                    value={lembagaMitra}
                    onChange={(e) => setLembagaMitra(e.target.value)}
                    placeholder="mis. PP. Al-Munawwir"
                    required
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Kota / Lokasi
                  </label>
                  <input
                    value={kota}
                    onChange={(e) => setKota(e.target.value)}
                    placeholder="mis. Yogyakarta"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tanggal Mulai
                  </label>
                  <input
                    type="date"
                    value={tanggalMulai}
                    onChange={(e) => setTanggalMulai(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tanggal Selesai
                  </label>
                  <input
                    type="date"
                    value={tanggalSelesai}
                    onChange={(e) => setTanggalSelesai(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Jumlah Usbu&apos; (Nilai Usbu&apos;i)
                  </label>
                  <select
                    value={jumlahUsbu}
                    onChange={(e) => setJumlahUsbu(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                  >
                    <option value={1}>1 Usbu&apos;</option>
                    <option value={2}>2 Usbu&apos;</option>
                    <option value={3}>3 Usbu&apos;</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Status Kegiatan
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="AKTIF">AKTIF</option>
                    <option value="SELESAI">SELESAI</option>
                    <option value="ARSIP">ARSIP</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  {saving ? "Menyimpan..." : "Simpan Kegiatan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
