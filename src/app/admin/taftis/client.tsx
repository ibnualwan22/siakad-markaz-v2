"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import toast from "react-hot-toast";
import {
  ShieldCheck,
  Plus,
  Send,
  Copy,
  Trash2,
  Search,
  Camera,
  X,
  Calendar,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  User,
  Bed,
  BookOpen,
  AlertTriangle,
} from "lucide-react";

interface TaftisEntry {
  id: string;
  tanggal: string;
  santriId: string;
  santriNama: string;
  santriKelas: string | null;
  santriSakan: string | null;
  pelanggaran: string;
  fotoUrl: string | null;
  dicatatOleh: string | null;
  createdAt: string;
}

interface TaftisWaLog {
  id: string;
  tanggal: string;
  triggerType: string;
  sentByNama: string | null;
  jumlahData: number;
  sendCount: number;
  sentAt: string;
  lastSentAt: string;
}

interface SantriOption {
  id: string;
  nama: string;
  kelas: string;
  sakan: string;
  kamar: string | null;
  gender: string | null;
}

function getTodayWib(): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date());
}

function shiftDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().split("T")[0];
}

function formatWibTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return "-";
  }
}

function formatDateIndo(dateStr: string): string {
  try {
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return new Intl.DateTimeFormat("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(dt);
  } catch {
    return dateStr;
  }
}

/**
 * Kompres foto di sisi browser (maks 1200px, JPEG kualitas 0.78)
 * agar upload dari kamera HP cepat dan hemat bandwidth.
 */
function compressImageToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file gambar"));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error("File gambar tidak valid"));
      img.onload = () => {
        const maxDim = 1200;
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

async function copyToClipboard(text: string) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.left = "-9999px";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  document.execCommand("copy");
  document.body.removeChild(ta);
}

export default function TaftisClient({ canEdit }: { canEdit: boolean }) {
  const [tanggal, setTanggal] = useState<string>(() => getTodayWib());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [entries, setEntries] = useState<TaftisEntry[]>([]);
  const [waLog, setWaLog] = useState<TaftisWaLog | null>(null);
  const [santriOptions, setSantriOptions] = useState<SantriOption[]>([]);
  const [waConfigured, setWaConfigured] = useState({ hasGroupId: true, hasSession2: true });

  const [tableSearch, setTableSearch] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Modal Tambah Mukholif Atribut
  const [showAddModal, setShowAddModal] = useState(false);
  const [santriQuery, setSantriQuery] = useState("");
  const [selectedSantri, setSelectedSantri] = useState<SantriOption | null>(null);
  const [pelanggaran, setPelanggaran] = useState("");
  const [fotoBase64, setFotoBase64] = useState<string | null>(null);
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Modal Kirim WA (konfirmasi kirim ulang / nihil)
  const [sendingWa, setSendingWa] = useState(false);
  const [confirmWaModal, setConfirmWaModal] = useState<{
    mode: "resend" | "empty";
    detail: string;
  } | null>(null);

  // Lightbox foto penguat
  const [lightboxEntry, setLightboxEntry] = useState<TaftisEntry | null>(null);

  const fetchData = useCallback(async (targetDate: string) => {
    setRefreshing(true);
    try {
      const res = await fetch(`/api/admin/taftis?tanggal=${encodeURIComponent(targetDate)}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memuat data Taftis");

      setEntries(data.entries || []);
      setWaLog(data.waLog || null);
      if (Array.isArray(data.santriOptions)) {
        setSantriOptions(data.santriOptions);
      }
      if (data.waConfigured) {
        setWaConfigured(data.waConfigured);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal memuat data Taftis");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchData(tanggal);
  }, [tanggal, fetchData]);

  // Filter daftar santri di modal (pencarian nama lengkap, kelas, sakan, atau NIS)
  const filteredSantriOptions = useMemo(() => {
    const q = santriQuery.trim().toLowerCase();
    if (!q) return santriOptions.slice(0, 40);
    return santriOptions
      .filter(
        (s) =>
          s.nama.toLowerCase().includes(q) ||
          s.kelas.toLowerCase().includes(q) ||
          s.sakan.toLowerCase().includes(q) ||
          s.id.toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [santriOptions, santriQuery]);

  // Filter tabel tampilan
  const filteredEntries = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.santriNama.toLowerCase().includes(q) ||
        (e.santriKelas || "").toLowerCase().includes(q) ||
        (e.santriSakan || "").toLowerCase().includes(q) ||
        e.pelanggaran.toLowerCase().includes(q)
    );
  }, [entries, tableSearch]);

  const withPhotoCount = useMemo(
    () => entries.filter((e) => Boolean(e.fotoUrl)).length,
    [entries]
  );

  const resetModalForm = () => {
    setSantriQuery("");
    setSelectedSantri(null);
    setPelanggaran("");
    setFotoBase64(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const openAddModal = () => {
    resetModalForm();
    setShowAddModal(true);
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("File harus berupa gambar (JPG/PNG/WebP)");
      return;
    }
    setCompressingPhoto(true);
    try {
      const compressed = await compressImageToBase64(file);
      setFotoBase64(compressed);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal memproses foto");
    } finally {
      setCompressingPhoto(false);
    }
  };

  const handleSubmitMukholif = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSantri) {
      toast.error("Silakan pilih nama santri terlebih dahulu");
      return;
    }
    if (!pelanggaran.trim()) {
      toast.error("Jenis pelanggaran wajib diisi");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/taftis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tanggal,
          santriId: selectedSantri.id,
          pelanggaran: pelanggaran.trim(),
          fotoBase64,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan data");

      toast.success(`Mukholif atribut "${selectedSantri.nama}" berhasil ditambahkan`);
      setShowAddModal(false);
      resetModalForm();
      await fetchData(tanggal);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan mukholif");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteEntry = async (entry: TaftisEntry) => {
    const ok = window.confirm(
      `Hapus catatan mukholif "${entry.santriNama}" (${entry.pelanggaran})?`
    );
    if (!ok) return;

    setDeletingId(entry.id);
    try {
      const res = await fetch(`/api/admin/taftis?id=${encodeURIComponent(entry.id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menghapus data");
      toast.success("Data mukholif dihapus");
      await fetchData(tanggal);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal menghapus data");
    } finally {
      setDeletingId(null);
    }
  };

  const executeSendWa = async (opts: { forceResend?: boolean; allowEmptyManual?: boolean } = {}) => {
    setSendingWa(true);
    try {
      const res = await fetch("/api/admin/taftis/send-wa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tanggal,
          forceResend: Boolean(opts.forceResend),
          allowEmptyManual: Boolean(opts.allowEmptyManual),
        }),
      });
      const data = await res.json();

      if (res.status === 409 && data.alreadySent) {
        const log = data.waLog as TaftisWaLog | undefined;
        setConfirmWaModal({
          mode: "resend",
          detail: log
            ? `Laporan Taftis tanggal ini sudah pernah dikirim (${log.triggerType === "MANUAL" ? "Manual" : "Otomatis"}) pada pukul ${formatWibTime(log.lastSentAt)} WIB (${log.jumlahData} santri).`
            : "Laporan Taftis tanggal ini sudah pernah dikirim sebelumnya.",
        });
        return;
      }

      if (!res.ok || !data.success) {
        throw new Error(data.error || "Gagal mengirim laporan WA");
      }

      toast.success(data.message || "Laporan Taftis berhasil dikirim ke Grup Koordinasi!");
      setConfirmWaModal(null);
      await fetchData(tanggal);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal mengirim WA");
    } finally {
      setSendingWa(false);
    }
  };

  const handleClickSendWa = () => {
    if (entries.length === 0) {
      setConfirmWaModal({
        mode: "empty",
        detail:
          "Belum ada mukholif atribut yang tercatat pada tanggal ini. Apakah Anda ingin tetap mengirim laporan 'Nihil' ke Grup Koordinasi?",
      });
      return;
    }
    if (waLog) {
      setConfirmWaModal({
        mode: "resend",
        detail: `Laporan tanggal ini sudah terkirim (${waLog.triggerType === "MANUAL" ? "Manual" : "Otomatis"}) pukul ${formatWibTime(waLog.lastSentAt)} WIB oleh ${waLog.sentByNama || "-"}. Kirim ulang laporan terbaru (${entries.length} santri) ke Grup Koordinasi?`,
      });
      return;
    }
    executeSendWa();
  };

  const handleCopyWaText = async () => {
    const lines: string[] = [
      "📋 *LAPORAN TAFTIS KERAPIAN ATRIBUT SANTRI*",
      `*${formatDateIndo(tanggal)}*`,
    ];

    if (entries.length === 0) {
      lines.push("", "Alhamdulillah, tidak ada mukholif atribut hari ini (Nihil).");
    } else {
      lines.push(`Total Mukholif: *${entries.length} santri*`, "");
      const sorted = entries
        .slice()
        .sort(
          (a, b) =>
            (a.santriSakan || "").localeCompare(b.santriSakan || "", "id") ||
            a.santriNama.localeCompare(b.santriNama, "id")
        );
      sorted.forEach((item, idx) => {
        lines.push(`${idx + 1}. *${item.santriNama}*`);
        lines.push(`   • Kelas: ${item.santriKelas || "-"}`);
        lines.push(`   • Sakan: ${item.santriSakan || "-"}`);
        lines.push(`   • Pelanggaran: ${item.pelanggaran}`);
        if (item.fotoUrl) {
          lines.push(`   • Foto: ${item.fotoUrl}`);
        }
      });
    }
    lines.push("", "_Dikirim oleh Sistem Taftis SIAKAD Markaz Arabiyah._");

    try {
      await copyToClipboard(lines.join("\n"));
      toast.success("Teks laporan WA Taftis disalin ke clipboard");
    } catch {
      toast.error("Gagal menyalin teks WA");
    }
  };

  const todayWib = getTodayWib();
  const isToday = tanggal === todayWib;

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1
            className="text-2xl font-bold font-display flex items-center gap-2.5"
            style={{ color: "var(--color-text)" }}
          >
            <ShieldCheck className="text-emerald-600" size={26} />
            Taftis Kerapian Atribut Santri
          </h1>
          <p className="text-sm mt-1" style={{ color: "var(--color-text-subtle)" }}>
            Pengecekan harian kerapian atribut santri. Laporan dikirim otomatis pukul{" "}
            <strong>10:00 WIB</strong> (1× sehari via WA Session 2 ke Grup Koordinasi) bila belum
            dikirim manual.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <button
              type="button"
              onClick={openAddModal}
              className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus size={16} /> Tambah Mukholif Atribut
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              disabled={sendingWa}
              onClick={handleClickSendWa}
              className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white shadow-sm flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Send size={15} />
              {sendingWa
                ? "Mengirim WA..."
                : waLog
                  ? "Kirim Ulang WA"
                  : "Kirim WA Grup Koordinasi"}
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyWaText}
            className="px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Copy size={15} /> Copy Teks WA
          </button>
        </div>
      </div>

      {/* Warning jika env WA belum lengkap */}
      {(!waConfigured.hasGroupId || !waConfigured.hasSession2) && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 flex items-center gap-2">
          <AlertTriangle size={16} className="shrink-0 text-amber-600" />
          <span>
            Konfigurasi WA belum lengkap:{" "}
            {!waConfigured.hasSession2 ? "WA_SESSION_ID2 " : ""}
            {!waConfigured.hasGroupId ? "WA_GROUP_ID " : ""}
            belum terisi di server.
          </span>
        </div>
      )}

      {/* Toolbar Tanggal, Status WA, & Search */}
      <div className="neu-card p-4 rounded-2xl space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Date Selector */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTanggal((d) => shiftDate(d, -1))}
              className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
              title="Hari sebelumnya"
            >
              <ChevronLeft size={16} />
            </button>
            <div className="relative flex items-center">
              <Calendar
                size={15}
                className="absolute left-3 text-slate-400 pointer-events-none"
              />
              <input
                type="date"
                value={tanggal}
                onChange={(e) => {
                  if (e.target.value) setTanggal(e.target.value);
                }}
                className="neu-input pl-9 pr-3 py-2 text-sm font-bold"
              />
            </div>
            <button
              type="button"
              onClick={() => setTanggal((d) => shiftDate(d, 1))}
              className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
              title="Hari berikutnya"
            >
              <ChevronRight size={16} />
            </button>
            {!isToday && (
              <button
                type="button"
                onClick={() => setTanggal(todayWib)}
                className="px-3 py-2 rounded-xl text-xs font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 cursor-pointer"
              >
                Hari Ini
              </button>
            )}
            <button
              type="button"
              onClick={() => fetchData(tanggal)}
              disabled={refreshing}
              className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
              title="Muat ulang"
            >
              <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} />
            </button>
          </div>

          {/* Status Pengiriman WA Hari Ini */}
          <div className="flex flex-wrap items-center gap-2">
            {waLog ? (
              <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                <span>
                  Terkirim WA ({waLog.triggerType === "MANUAL" ? "Manual" : "Otomatis"} •{" "}
                  {formatWibTime(waLog.lastSentAt)} WIB • {waLog.jumlahData} santri)
                  {waLog.sendCount > 1 ? ` • ${waLog.sendCount}×` : ""}
                </span>
              </div>
            ) : (
              <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
                <Clock size={15} className="text-amber-600 shrink-0" />
                <span>
                  Belum Dikirim WA • Otomatis jam 10:00 WIB (jika belum dikirim manual)
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Search + Stats */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="relative flex-1 max-w-md">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              placeholder="Cari nama santri, kelas, sakan, atau pelanggaran..."
              className="neu-input w-full pl-9 py-2 text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700">
              {formatDateIndo(tanggal)}
            </span>
            <span className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700">
              Mukholif: {entries.length}
            </span>
            <span className="px-3 py-1.5 rounded-lg bg-sky-50 text-sky-700">
              Dengan Foto: {withPhotoCount}
            </span>
          </div>
        </div>
      </div>

      {/* Daftar Mukholif Atribut */}
      <div className="neu-card rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm font-semibold text-slate-400">
            Memuat data Taftis...
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <ShieldCheck size={40} className="mx-auto text-emerald-300" />
            <p className="font-bold text-slate-600">
              {entries.length === 0
                ? "Belum ada mukholif atribut tercatat pada tanggal ini."
                : "Tidak ada data yang cocok dengan pencarian."}
            </p>
            {canEdit && entries.length === 0 && (
              <button
                type="button"
                onClick={openAddModal}
                className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
              >
                <Plus size={14} /> Tambah Mukholif Atribut
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead
                className="text-xs uppercase"
                style={{
                  background: "var(--color-surface-hover)",
                  color: "var(--color-text-subtle)",
                }}
              >
                <tr>
                  <th className="px-4 py-3.5 font-bold w-12 text-center">No</th>
                  <th className="px-4 py-3.5 font-bold">Santri (Nama • Kelas • Sakan)</th>
                  <th className="px-4 py-3.5 font-bold">Jenis Pelanggaran</th>
                  <th className="px-4 py-3.5 font-bold text-center">Foto Penguat</th>
                  <th className="px-4 py-3.5 font-bold">Dicatat</th>
                  {canEdit && <th className="px-4 py-3.5 font-bold text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEntries.map((entry, idx) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-4 py-3.5 text-center font-bold text-slate-400 text-xs">
                      {idx + 1}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-bold text-slate-900">{entry.santriNama}</div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700">
                          <BookOpen size={11} />
                          {entry.santriKelas || "-"}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-teal-50 text-teal-700">
                          <Bed size={11} />
                          {entry.santriSakan || "-"}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-block px-3 py-1 rounded-lg bg-rose-50 text-rose-800 border border-rose-200/80 text-xs font-bold">
                        {entry.pelanggaran}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      {entry.fotoUrl ? (
                        <button
                          type="button"
                          onClick={() => setLightboxEntry(entry)}
                          className="inline-flex items-center gap-1.5 group cursor-pointer"
                          title="Klik untuk memperbesar foto"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={entry.fotoUrl}
                            alt={`Foto ${entry.santriNama}`}
                            className="w-11 h-11 rounded-lg object-cover border border-slate-200 shadow-2xs group-hover:scale-105 transition-transform"
                          />
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400 italic">Tanpa foto</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500">
                      <div className="font-semibold text-slate-700">
                        {formatWibTime(entry.createdAt)} WIB
                      </div>
                      <div className="text-[11px]">{entry.dicatatOleh || "-"}</div>
                    </td>
                    {canEdit && (
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          disabled={deletingId === entry.id}
                          onClick={() => handleDeleteEntry(entry)}
                          className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-40 transition-colors cursor-pointer"
                          title="Hapus catatan"
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL TAMBAH MUKHOLIF ATRIBUT */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => !submitting && setShowAddModal(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
                  <ShieldCheck size={20} className="text-emerald-600" />
                  Tambah Mukholif Atribut
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tanggal Taftis: <strong>{formatDateIndo(tanggal)}</strong>
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-xl hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitMukholif} className="p-5 overflow-y-auto space-y-4 flex-1">
              {/* 1. Kolom Nama Santri (Nama Lengkap + Kelas + Sakan) */}
              <div className="space-y-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Nama Santri <span className="text-rose-500">*</span>
                </label>

                {selectedSantri ? (
                  <div className="p-3.5 rounded-xl bg-emerald-50/70 border-2 border-emerald-300 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-extrabold text-sm text-emerald-950 flex items-center gap-1.5">
                        <User size={14} className="text-emerald-700 shrink-0" />
                        <span className="truncate">{selectedSantri.nama}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-white text-indigo-700 border border-indigo-200">
                          <BookOpen size={11} /> Kelas: {selectedSantri.kelas}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-white text-teal-700 border border-teal-200">
                          <Bed size={11} /> Sakan: {selectedSantri.sakan}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedSantri(null)}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 shrink-0 cursor-pointer"
                    >
                      Ganti
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search
                        size={15}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        type="text"
                        value={santriQuery}
                        onChange={(e) => setSantriQuery(e.target.value)}
                        placeholder="Cari nama lengkap santri, kelas, atau sakan..."
                        autoFocus
                        className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
                      />
                    </div>

                    <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 bg-slate-50/40">
                      {filteredSantriOptions.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-400">
                          Santri tidak ditemukan.
                        </div>
                      ) : (
                        filteredSantriOptions.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => setSelectedSantri(s)}
                            className="w-full text-left px-3.5 py-2.5 hover:bg-emerald-50/70 transition-colors cursor-pointer flex flex-col gap-1"
                          >
                            <span className="text-sm font-bold text-slate-900">{s.nama}</span>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                              <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">
                                Kelas: {s.kelas}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-700">
                                Sakan: {s.sakan}
                              </span>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Kolom Jenis Pelanggaran (Input manual user) */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Jenis Pelanggaran <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={2}
                  value={pelanggaran}
                  onChange={(e) => setPelanggaran(e.target.value)}
                  placeholder="Tulis pelanggaran atribut santri (mis. Tidak memakai nametag, peci tidak dipakai, pakaian tidak rapi)..."
                  required
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none resize-none"
                />
              </div>

              {/* 3. Foto Penguat (Opsional) */}
              <div className="space-y-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Foto Penguat <span className="text-slate-400 font-normal">(Opsional)</span>
                </label>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  className="hidden"
                />

                {fotoBase64 ? (
                  <div className="relative rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={fotoBase64}
                      alt="Preview foto penguat"
                      className="w-full max-h-52 object-contain bg-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setFotoBase64(null);
                        if (fileInputRef.current) fileInputRef.current.value = "";
                      }}
                      className="absolute top-2 right-2 px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold shadow cursor-pointer flex items-center gap-1"
                    >
                      <X size={13} /> Hapus Foto
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={compressingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-4 px-4 rounded-xl border-2 border-dashed border-slate-300 hover:border-emerald-400 hover:bg-emerald-50/30 text-slate-600 transition-colors flex flex-col items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Camera size={22} className="text-slate-400" />
                    <span className="text-xs font-bold">
                      {compressingPhoto
                        ? "Memproses foto..."
                        : "Klik untuk Ambil Foto / Pilih dari Galeri"}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Opsional — otomatis dikompres agar ringan
                    </span>
                  </button>
                )}
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting || compressingPhoto || !selectedSantri || !pelanggaran.trim()}
                  className="px-5 py-2.5 rounded-xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white shadow-sm cursor-pointer"
                >
                  {submitting ? "Menyimpan..." : "Simpan Mukholif"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL KONFIRMASI KIRIM WA (RESEND / NIHIL) */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {confirmWaModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !sendingWa && setConfirmWaModal(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 space-y-3">
              <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Send size={18} className="text-indigo-600" />
                {confirmWaModal.mode === "resend"
                  ? "Kirim Ulang Laporan WA?"
                  : "Kirim Laporan Nihil Pelanggaran?"}
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">{confirmWaModal.detail}</p>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                disabled={sendingWa}
                onClick={() => setConfirmWaModal(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-white border border-slate-200 text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={sendingWa}
                onClick={() =>
                  executeSendWa({
                    forceResend: confirmWaModal.mode === "resend",
                    allowEmptyManual: confirmWaModal.mode === "empty",
                  })
                }
                className="px-4 py-2 rounded-xl text-xs font-extrabold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white cursor-pointer"
              >
                {sendingWa ? "Mengirim..." : "Ya, Kirim Sekarang"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* LIGHTBOX FOTO PENGUAT */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {lightboxEntry && lightboxEntry.fotoUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxEntry(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold text-sm text-slate-900 flex items-center gap-1.5 truncate">
                  <ImageIcon size={15} className="text-indigo-600 shrink-0" />
                  {lightboxEntry.santriNama} ({lightboxEntry.santriKelas || "-"} •{" "}
                  {lightboxEntry.santriSakan || "-"})
                </div>
                <div className="text-xs text-rose-700 font-semibold truncate">
                  {lightboxEntry.pelanggaran}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLightboxEntry(null)}
                className="p-1.5 rounded-xl hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-3 bg-slate-900 flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightboxEntry.fotoUrl}
                alt={lightboxEntry.santriNama}
                className="max-h-[75vh] max-w-full object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
