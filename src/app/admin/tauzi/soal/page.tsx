"use client";

import { useState, useEffect } from "react";
import { Plus, Edit2, Trash2, CheckCircle2, Save, BookOpen, ChevronDown, ChevronRight } from "lucide-react";
import toast from "react-hot-toast";

export default function BankSoalPage() {
  const [sesiList, setSesiList] = useState<any[]>([]);
  const [programList, setProgramList] = useState<any[]>([]);
  const [selectedSesi, setSelectedSesi] = useState("");
  const [selectedProgram, setSelectedProgram] = useState("");

  const [soalList, setSoalList] = useState<any[]>([]);
  const [qiraahList, setQiraahList] = useState<any[]>([]);
  const [showQiraahPanel, setShowQiraahPanel] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingSoal, setLoadingSoal] = useState(false);

  // Import State
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importTimpa, setImportTimpa] = useState(false);
  const [importing, setImporting] = useState(false);

  // Qiraah Modal State
  const [isQiraahModalOpen, setIsQiraahModalOpen] = useState(false);
  const [isEditingQiraah, setIsEditingQiraah] = useState(false);
  const [qiraahForm, setQiraahForm] = useState({
    id: "",
    judul: "",
    teks: "",
    urutan: 1,
  });

  // Form State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState<any>({
    id: "",
    pertanyaan: "",
    urutan: 1,
    qiraahMode: "none" as "none" | "existing" | "new",
    qiraahId: "",
    newQiraahJudul: "",
    newQiraahTeks: "",
    jawabanList: [
      { teks: "", isCorrect: false },
      { teks: "", isCorrect: false },
      { teks: "", isCorrect: false },
      { teks: "", isCorrect: false },
    ],
  });

  useEffect(() => {
    fetchInitialData();
  }, []);

  useEffect(() => {
    if (selectedSesi && selectedProgram) {
      fetchAll();
    } else {
      setSoalList([]);
      setQiraahList([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSesi, selectedProgram]);

  const fetchInitialData = async () => {
    try {
      const [sesiRes, progRes] = await Promise.all([
        fetch("/api/admin/tauzi/sesi"),
        fetch("/api/admin/program?bypassFilter=true"),
      ]);
      const sesiData = await sesiRes.json();
      const progData = await progRes.json();
      setSesiList(sesiData || []);
      setProgramList(progData || []);

      const activeSesi = sesiData?.find((s: any) => s.isActive);
      if (activeSesi) setSelectedSesi(activeSesi.id);
      else if (sesiData?.length > 0) setSelectedSesi(sesiData[0].id);

      if (progData?.length > 0) setSelectedProgram(progData[0].id);
    } catch {
      toast.error("Gagal load initial data");
    } finally {
      setLoading(false);
    }
  };

  const fetchAll = async () => {
    setLoadingSoal(true);
    try {
      const [soalRes, qiraahRes] = await Promise.all([
        fetch(`/api/admin/tauzi/soal?sesiTauziId=${selectedSesi}&programId=${selectedProgram}`),
        fetch(`/api/admin/tauzi/qiraah?sesiTauziId=${selectedSesi}&programId=${selectedProgram}`),
      ]);
      if (soalRes.ok) setSoalList(await soalRes.json());
      else setSoalList([]);

      if (qiraahRes.ok) setQiraahList(await qiraahRes.json());
      else setQiraahList([]);
    } catch {
      toast.error("Gagal load soal");
    } finally {
      setLoadingSoal(false);
    }
  };

  const nextSoalUrutan = () => {
    const maxUrutan = soalList.reduce((max, s) => Math.max(max, Number(s.urutan) || 0), 0);
    return maxUrutan + 1;
  };

  const handleCreateNew = (presetQiraahId?: string) => {
    setFormData({
      id: "",
      pertanyaan: "",
      urutan: nextSoalUrutan(),
      qiraahMode: presetQiraahId ? "existing" : "none",
      qiraahId: presetQiraahId || "",
      newQiraahJudul: "",
      newQiraahTeks: "",
      jawabanList: [
        { teks: "", isCorrect: true },
        { teks: "", isCorrect: false },
        { teks: "", isCorrect: false },
        { teks: "", isCorrect: false },
      ],
    });
    setIsEditing(false);
    setIsModalOpen(true);
  };

  const handleEdit = (soal: any) => {
    setFormData({
      id: soal.id,
      pertanyaan: soal.pertanyaan,
      urutan: soal.urutan,
      qiraahMode: soal.qiraahId ? "existing" : "none",
      qiraahId: soal.qiraahId || "",
      newQiraahJudul: "",
      newQiraahTeks: "",
      // pad with empty answers if less than 4
      jawabanList: [...soal.jawabanList, ...Array(4).fill(null)]
        .slice(0, 4)
        .map((j: any) => j || { teks: "", isCorrect: false }),
    });
    setIsEditing(true);
    setIsModalOpen(true);
  };

  const handleSaveSoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSesi || !selectedProgram) return toast.error("Pilih sesi dan program dulu");

    const hasCorrect = formData.jawabanList.some((j: any) => j.isCorrect);
    if (!hasCorrect) return toast.error("Harus ada 1 jawaban benar!");

    const validJawaban = formData.jawabanList.filter((j: any) => j.teks.trim() !== "");
    if (validJawaban.length < 2) return toast.error("Minimal 2 pilihan jawaban");

    if (formData.qiraahMode === "existing" && !formData.qiraahId) {
      return toast.error("Pilih teks qiraah yang ingin dihubungkan");
    }
    if (formData.qiraahMode === "new" && !String(formData.newQiraahTeks ?? "").trim()) {
      return toast.error("Isi teks qiraah baru terlebih dahulu");
    }

    const method = isEditing ? "PUT" : "POST";
    const url = isEditing ? `/api/admin/tauzi/soal/${formData.id}` : "/api/admin/tauzi/soal";

    const payload: any = {
      sesiTauziId: selectedSesi,
      programId: selectedProgram,
      pertanyaan: formData.pertanyaan,
      urutan: Number(formData.urutan),
      jawabanList: validJawaban,
      qiraahId: formData.qiraahMode === "existing" ? formData.qiraahId : null,
      ...(formData.qiraahMode === "new"
        ? {
            newQiraah: {
              judul: formData.newQiraahJudul,
              teks: formData.newQiraahTeks,
            },
          }
        : {}),
    };

    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error((await res.json()).error);
      toast.success(isEditing ? "Soal diupdate" : "Soal ditambahkan");
      setIsModalOpen(false);
      fetchAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Hapus soal ini?")) return;
    try {
      const res = await fetch(`/api/admin/tauzi/soal/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error((await res.json()).error);
      toast.success("Soal dihapus");
      fetchAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  // Qiraah CRUD handlers
  const handleCreateQiraah = () => {
    const nextU = qiraahList.reduce((m, q) => Math.max(m, Number(q.urutan) || 0), 0) + 1;
    setQiraahForm({
      id: "",
      judul: `Qiraah ${nextU}`,
      teks: "",
      urutan: nextU,
    });
    setIsEditingQiraah(false);
    setIsQiraahModalOpen(true);
  };

  const handleEditQiraah = (q: any) => {
    setQiraahForm({
      id: q.id,
      judul: q.judul || "",
      teks: q.teks,
      urutan: q.urutan || 1,
    });
    setIsEditingQiraah(true);
    setIsQiraahModalOpen(true);
  };

  const handleSaveQiraah = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSesi || !selectedProgram) return;
    if (!qiraahForm.teks.trim()) return toast.error("Teks Qiraah wajib diisi");

    try {
      const res = await fetch("/api/admin/tauzi/qiraah", {
        method: isEditingQiraah ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: qiraahForm.id,
          sesiTauziId: selectedSesi,
          programId: selectedProgram,
          judul: qiraahForm.judul,
          teks: qiraahForm.teks,
          urutan: Number(qiraahForm.urutan) || 1,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error);
      toast.success(isEditingQiraah ? "Teks Qiraah diupdate" : "Teks Qiraah ditambahkan");
      setIsQiraahModalOpen(false);
      fetchAll();
    } catch (err: any) {
      toast.error(err.message || "Gagal menyimpan teks qiraah");
    }
  };

  const handleDeleteQiraah = async (q: any) => {
    if (
      !confirm(
        `Hapus teks qiraah "${q.judul || "Tanpa Judul"}"? Soal yang terhubung tidak ikut terhapus, hanya dilepas menjadi soal mandiri.`,
      )
    ) {
      return;
    }
    try {
      const res = await fetch(`/api/admin/tauzi/qiraah?id=${encodeURIComponent(q.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error((await res.json()).error);
      toast.success("Teks Qiraah dihapus");
      fetchAll();
    } catch (err: any) {
      toast.error(err.message || "Gagal menghapus teks qiraah");
    }
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFile || !selectedSesi || !selectedProgram)
      return toast.error("File, sesi, dan program wajib diisi.");

    setImporting(true);
    try {
      const fd = new FormData();
      fd.append("file", importFile);
      fd.append("sesiTauziId", selectedSesi);
      fd.append("programId", selectedProgram);
      fd.append("timpaSoal", importTimpa.toString());

      const res = await fetch("/api/admin/tauzi/soal/import", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      toast.success(`Berhasil mengimport ${data.count} soal.`);
      setIsImportModalOpen(false);
      setImportFile(null);
      fetchAll();
    } catch (err: any) {
      toast.error(err.message || "Gagal import excel");
    } finally {
      setImporting(false);
    }
  };

  if (loading) return <div>Loading...</div>;

  return (
    <div>
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
        <div>
          <h1 className="text-2xl font-bold font-display" style={{ color: "var(--color-text)" }}>
            Bank Soal Tauzi&apos;
          </h1>
          <p className="text-sm mt-1" style={{ color: "var(--color-text-subtle)" }}>
            Kelola teks qiraah, soal, dan jawaban tes tulis per program. Soal di bawah satu teks qiraah otomatis tampil saling berurutan saat ujian.
          </p>
        </div>
      </div>

      <div className="neu-card rounded-2xl p-4 mb-6 flex flex-col md:flex-row gap-4">
        <div className="flex-1">
          <label
            className="block text-[11px] font-bold uppercase tracking-wider mb-2"
            style={{ color: "var(--color-text-muted)" }}
          >
            Sesi Tauzi&apos;
          </label>
          <select
            value={selectedSesi}
            onChange={(e) => setSelectedSesi(e.target.value)}
            className="neu-input w-full py-2.5 text-sm font-semibold"
          >
            {sesiList.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nama}
              </option>
            ))}
          </select>
        </div>
        <div className="flex-1">
          <label
            className="block text-[11px] font-bold uppercase tracking-wider mb-2"
            style={{ color: "var(--color-text-muted)" }}
          >
            Program Dita
          </label>
          <select
            value={selectedProgram}
            onChange={(e) => setSelectedProgram(e.target.value)}
            className="neu-input w-full py-2.5 text-sm font-semibold"
          >
            {programList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nama_indo}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* PANEL TEKS QIRAAH */}
      <div className="neu-card rounded-2xl p-4 mb-6 border border-indigo-100">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowQiraahPanel((v) => !v)}
            className="flex items-center gap-2 font-bold text-sm text-indigo-900"
          >
            {showQiraahPanel ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            <BookOpen size={16} className="text-indigo-600" />
            <span>Teks Qiraah Bersama ({qiraahList.length})</span>
          </button>
          <button
            type="button"
            onClick={handleCreateQiraah}
            disabled={!selectedSesi || !selectedProgram}
            className="text-xs font-bold px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 flex items-center gap-1.5 transition"
          >
            <Plus size={14} /> Tambah Teks Qiraah
          </button>
        </div>

        {showQiraahPanel && (
          <div className="mt-3">
            {qiraahList.length === 0 ? (
              <p className="text-xs text-slate-500">
                Belum ada teks qiraah pada program/sesi ini. Buat Teks Qiraah agar beberapa soal bisa berbagi satu bacaan dan tampil berurutan saat ujian.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {qiraahList.map((q) => {
                  const linkedCount = soalList.filter((s) => s.qiraahId === q.id).length;
                  return (
                    <div
                      key={q.id}
                      className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3.5 flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="text-xs font-bold text-indigo-900">
                            {q.judul || `Qiraah #${q.urutan}`}
                          </span>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
                            {linkedCount} Soal
                          </span>
                        </div>
                        <div
                          dir="rtl"
                          className="text-sm text-slate-800 bg-white/80 border border-indigo-100 rounded-lg p-2.5 max-h-28 overflow-y-auto whitespace-pre-wrap leading-relaxed"
                          style={{ fontFamily: "'Amiri', 'Traditional Arabic', serif" }}
                          dangerouslySetInnerHTML={{ __html: q.teks }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleCreateNew(q.id)}
                          className="text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 flex items-center gap-1"
                        >
                          <Plus size={13} /> Tambah Soal di Qiraah Ini
                        </button>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleEditQiraah(q)}
                            className="p-1.5 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100"
                            title="Edit Teks Qiraah"
                          >
                            <Edit2 size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteQiraah(q)}
                            className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100"
                            title="Hapus Teks Qiraah"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
        <h2 className="font-bold text-lg" style={{ color: "var(--color-text)" }}>
          Daftar Soal ({soalList.length})
        </h2>
        <div className="flex gap-2">
          <button
            onClick={() => setIsImportModalOpen(true)}
            disabled={!selectedSesi || !selectedProgram}
            className="font-bold text-sm px-4 py-2 bg-green-50 text-green-700 rounded-xl hover:bg-green-100 transition-colors flex gap-2 items-center"
          >
            Import Excel
          </button>
          <button
            onClick={() => handleCreateNew()}
            disabled={!selectedSesi || !selectedProgram}
            className="neu-button-primary px-4 py-2 flex items-center justify-center gap-2 rounded-xl text-sm font-bold"
          >
            <Plus size={16} /> Tambah Soal
          </button>
        </div>
      </div>

      {loadingSoal ? (
        <div className="py-8 text-center text-sm" style={{ color: "var(--color-text-subtle)" }}>
          Memuat soal...
        </div>
      ) : soalList.length === 0 ? (
        <div className="neu-inset p-8 text-center rounded-2xl">
          <p className="font-semibold" style={{ color: "var(--color-text-subtle)" }}>
            Tidak ada soal untuk program ini di sesi terpilih.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {soalList.map((soal) => (
            <div key={soal.id} className="neu-card p-5 rounded-2xl transition-all relative overflow-hidden">
              <div className="absolute top-0 right-0 p-3 flex gap-2">
                <button
                  onClick={() => handleEdit(soal)}
                  className="p-1.5 rounded-lg bg-blue-50 text-blue-600 transition-colors"
                >
                  <Edit2 size={16} />
                </button>
                <button
                  onClick={() => handleDelete(soal.id)}
                  className="p-1.5 rounded-lg bg-red-50 text-red-600 transition-colors"
                >
                  <Trash2 size={16} />
                </button>
              </div>
              <div className="flex gap-4 items-start">
                <div
                  className="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm"
                  style={{ background: "var(--color-primary-100)", color: "var(--color-primary)" }}
                >
                  {soal.urutan}
                </div>
                <div className="flex-1 pr-16">
                  {soal.qiraah && (
                    <div className="mb-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3">
                      <div className="flex items-center gap-2 mb-1">
                        <BookOpen size={13} className="text-indigo-600" />
                        <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
                          {soal.qiraah.judul || "Teks Qiraah"} (Berurutan saat ujian)
                        </span>
                      </div>
                      <div
                        dir="rtl"
                        className="text-sm text-slate-700 line-clamp-3 leading-relaxed"
                        style={{ fontFamily: "'Amiri', 'Traditional Arabic', serif" }}
                        dangerouslySetInnerHTML={{ __html: soal.qiraah.teks }}
                      />
                    </div>
                  )}

                  <h3
                    className="font-semibold text-[15px] leading-snug mb-3 whitespace-pre-wrap"
                    style={{ color: "var(--color-text)" }}
                    dangerouslySetInnerHTML={{ __html: soal.pertanyaan }}
                  />
                  <div className="space-y-2">
                    {soal.jawabanList.map((j: any, i: number) => (
                      <div
                        key={j.id}
                        className={`p-2.5 rounded-xl border text-sm flex gap-3 items-center ${
                          j.isCorrect ? "border-green-300 bg-green-50" : "border-gray-200"
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full flex items-center justify-center border text-[11px] font-bold ${
                            j.isCorrect
                              ? "bg-green-500 border-green-500 text-white"
                              : "border-gray-300 text-gray-500"
                          }`}
                        >
                          {String.fromCharCode(65 + i)}
                        </div>
                        <span
                          className="flex-1 font-medium"
                          style={{ color: j.isCorrect ? "#166534" : "var(--color-text)" }}
                          dangerouslySetInnerHTML={{ __html: j.teks }}
                        />
                        {j.isCorrect && <CheckCircle2 size={16} className="text-green-500" />}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MODAL FORM SOAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="neu-card rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6">
            <h2 className="text-xl font-bold mb-4 font-display" style={{ color: "var(--color-text)" }}>
              {isEditing ? "Edit Soal" : "Tambah Soal Baru"}
            </h2>
            <form onSubmit={handleSaveSoal} className="space-y-5">
              {/* Pilihan Teks Qiraah */}
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-indigo-900 flex items-center gap-1.5">
                    <BookOpen size={14} className="text-indigo-600" />
                    Teks Qiraah (Opsional)
                  </label>
                  <div className="flex gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, qiraahMode: "none", qiraahId: "" })}
                      className={`px-2.5 py-1 rounded-lg font-bold transition ${
                        formData.qiraahMode === "none"
                          ? "bg-slate-800 text-white"
                          : "bg-white text-slate-600 border border-slate-200"
                      }`}
                    >
                      Soal Mandiri
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setFormData({
                          ...formData,
                          qiraahMode: "existing",
                          qiraahId: formData.qiraahId || qiraahList[0]?.id || "",
                        })
                      }
                      disabled={qiraahList.length === 0}
                      className={`px-2.5 py-1 rounded-lg font-bold transition disabled:opacity-40 ${
                        formData.qiraahMode === "existing"
                          ? "bg-indigo-600 text-white"
                          : "bg-white text-slate-600 border border-slate-200"
                      }`}
                    >
                      Pilih Qiraah ({qiraahList.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, qiraahMode: "new" })}
                      className={`px-2.5 py-1 rounded-lg font-bold transition ${
                        formData.qiraahMode === "new"
                          ? "bg-emerald-600 text-white"
                          : "bg-white text-slate-600 border border-slate-200"
                      }`}
                    >
                      + Buat Baru
                    </button>
                  </div>
                </div>

                {formData.qiraahMode === "existing" && (
                  <div className="space-y-2">
                    <select
                      value={formData.qiraahId}
                      onChange={(e) => setFormData({ ...formData, qiraahId: e.target.value })}
                      className="neu-input w-full p-2.5 text-sm font-semibold bg-white"
                    >
                      <option value="">-- Pilih Teks Qiraah --</option>
                      {qiraahList.map((q) => (
                        <option key={q.id} value={q.id}>
                          {q.judul ? `${q.judul} — ` : ""}
                          {q.teks.replace(/<[^>]+>/g, "").slice(0, 70)}
                        </option>
                      ))}
                    </select>
                    {(() => {
                      const chosen = qiraahList.find((q) => q.id === formData.qiraahId);
                      if (!chosen) return null;
                      return (
                        <div
                          dir="rtl"
                          className="text-sm bg-white border border-indigo-100 rounded-lg p-2.5 max-h-28 overflow-y-auto leading-relaxed"
                          style={{ fontFamily: "'Amiri', 'Traditional Arabic', serif" }}
                          dangerouslySetInnerHTML={{ __html: chosen.teks }}
                        />
                      );
                    })()}
                  </div>
                )}

                {formData.qiraahMode === "new" && (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={formData.newQiraahJudul}
                      onChange={(e) => setFormData({ ...formData, newQiraahJudul: e.target.value })}
                      placeholder="Judul / Label Qiraah (opsional, mis. Qiraah 1)"
                      className="neu-input w-full p-2.5 text-sm bg-white"
                    />
                    <textarea
                      rows={4}
                      dir="rtl"
                      value={formData.newQiraahTeks}
                      onChange={(e) => setFormData({ ...formData, newQiraahTeks: e.target.value })}
                      placeholder="Tuliskan teks bacaan qiraah di sini..."
                      className="neu-input w-full p-3 text-base bg-white leading-relaxed"
                      style={{ fontFamily: "'Amiri', 'Traditional Arabic', serif" }}
                    />
                  </div>
                )}

                <p className="text-[11px] text-indigo-800/80">
                  Soal-soal yang berada di bawah satu teks qiraah akan dijaga agar selalu tampil saling berurutan sesuai nomor urutan meski soal lain diacak.
                </p>
              </div>

              <div className="flex gap-4">
                <div className="w-20">
                  <label
                    className="block text-xs font-bold uppercase tracking-wider mb-2"
                    style={{ color: "var(--color-text-muted)" }}
                  >
                    Urutan
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={formData.urutan}
                    onChange={(e) => setFormData({ ...formData, urutan: e.target.value })}
                    className="neu-input w-full p-3 text-sm text-center"
                  />
                </div>
                <div className="flex-1">
                  <label
                    className="block text-xs font-bold uppercase tracking-wider mb-2"
                    style={{ color: "var(--color-text-muted)" }}
                  >
                    Pertanyaan
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={formData.pertanyaan}
                    onChange={(e) => setFormData({ ...formData, pertanyaan: e.target.value })}
                    className="neu-input w-full p-3 text-sm"
                    placeholder="Tuliskan pertanyaan..."
                  />
                </div>
              </div>

              <div>
                <label
                  className="block text-xs font-bold uppercase tracking-wider mb-3"
                  style={{ color: "var(--color-text-muted)" }}
                >
                  Pilihan Jawaban (Pilih salah satu sbg benar)
                </label>
                <div className="space-y-3">
                  {formData.jawabanList.map((j: any, i: number) => (
                    <div
                      key={i}
                      className={`flex items-center gap-3 p-2 rounded-xl transition-colors border ${
                        j.isCorrect
                          ? "border-[var(--color-primary)] bg-[var(--color-primary-50)]"
                          : "border-gray-200"
                      }`}
                    >
                      <input
                        type="radio"
                        name="correct-answer"
                        checked={j.isCorrect}
                        onChange={() => {
                          const newJawaban = formData.jawabanList.map((ans: any, idx: number) => ({
                            ...ans,
                            isCorrect: idx === i,
                          }));
                          setFormData({ ...formData, jawabanList: newJawaban });
                        }}
                        className="w-5 h-5 ml-2 cursor-pointer"
                        style={{ accentColor: "var(--color-primary)" }}
                      />
                      <span className="font-bold text-gray-500 w-6 text-center">
                        {String.fromCharCode(65 + i)}
                      </span>
                      <input
                        type="text"
                        required={j.isCorrect || i < 2}
                        value={j.teks}
                        onChange={(e) => {
                          const newJawaban = [...formData.jawabanList];
                          newJawaban[i].teks = e.target.value;
                          setFormData({ ...formData, jawabanList: newJawaban });
                        }}
                        className="flex-1 bg-transparent border-0 border-b border-gray-300 focus:border-[var(--color-primary)] focus:ring-0 px-2 py-1.5 text-sm font-semibold"
                        placeholder={`Jawaban ${String.fromCharCode(65 + i)}`}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 sticky bottom-0 bg-white">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl font-bold text-sm bg-gray-100 text-gray-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="neu-button-primary px-6 py-2.5 rounded-xl flex items-center justify-center gap-2 font-bold text-sm"
                >
                  <Save size={16} /> Simpan Soal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL TEKS QIRAAH */}
      {isQiraahModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="neu-card rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6">
            <h2 className="text-xl font-bold mb-4 font-display" style={{ color: "var(--color-text)" }}>
              {isEditingQiraah ? "Edit Teks Qiraah" : "Tambah Teks Qiraah Baru"}
            </h2>
            <form onSubmit={handleSaveQiraah} className="space-y-4">
              <div className="flex gap-4">
                <div className="w-24">
                  <label className="block text-xs font-bold uppercase tracking-wider mb-2">Urutan</label>
                  <input
                    type="number"
                    min="1"
                    value={qiraahForm.urutan}
                    onChange={(e) =>
                      setQiraahForm({ ...qiraahForm, urutan: Number(e.target.value) || 1 })
                    }
                    className="neu-input w-full p-2.5 text-sm text-center"
                  />
                </div>
                <div className="flex-1">
                  <label className="block text-xs font-bold uppercase tracking-wider mb-2">
                    Judul / Label (Opsional)
                  </label>
                  <input
                    type="text"
                    value={qiraahForm.judul}
                    onChange={(e) => setQiraahForm({ ...qiraahForm, judul: e.target.value })}
                    placeholder="Contoh: Qiraah 1 — Al-Madrasah"
                    className="neu-input w-full p-2.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-2">
                  Teks Bacaan Qiraah
                </label>
                <textarea
                  required
                  rows={6}
                  dir="rtl"
                  value={qiraahForm.teks}
                  onChange={(e) => setQiraahForm({ ...qiraahForm, teks: e.target.value })}
                  placeholder="Tuliskan teks qiraah yang akan dipakai beberapa soal sekaligus..."
                  className="neu-input w-full p-3.5 text-lg leading-loose"
                  style={{ fontFamily: "'Amiri', 'Traditional Arabic', serif" }}
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsQiraahModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl font-bold text-sm bg-gray-100 text-gray-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="neu-button-primary px-6 py-2.5 rounded-xl flex items-center gap-2 font-bold text-sm"
                >
                  <Save size={16} /> Simpan Qiraah
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL IMPORT EXCEL */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="neu-card rounded-2xl w-full max-w-lg overflow-y-auto p-6">
            <h2 className="text-xl font-bold mb-4 font-display" style={{ color: "var(--color-text)" }}>
              Import Soal dari Excel
            </h2>
            <p className="text-sm text-gray-500 mb-4 font-medium">
              Format di Excel akan dipertahankan. Kolom opsional <b>Teks Qiraah</b> didukung — baris soal dengan isi Teks Qiraah yang sama akan otomatis dikelompokkan &amp; berurutan saat ujian.
            </p>

            <a
              href="/api/admin/tauzi/soal/template"
              download="Template_Soal_Tauzi.xlsx"
              className="inline-block text-blue-600 font-bold mb-4 hover:underline text-sm uppercase px-3 py-2 bg-blue-50 rounded-lg"
            >
              ↓ Download Template Excel
            </a>

            <form onSubmit={handleImport} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-2">
                  Pilih File Excel (.xlsx)
                </label>
                <input
                  type="file"
                  accept=".xlsx,.xls"
                  required
                  onChange={(e) => setImportFile(e.target.files?.[0] || null)}
                  className="neu-input w-full p-3 text-sm cursor-pointer"
                />
              </div>

              <label className="flex items-center gap-3 p-3 rounded-xl border border-gray-200 cursor-pointer hover:bg-gray-50">
                <input
                  type="checkbox"
                  checked={importTimpa}
                  onChange={(e) => setImportTimpa(e.target.checked)}
                  className="rounded"
                  style={{ accentColor: "red" }}
                />
                <span className="text-sm font-bold text-red-600">
                  Timpa Soal Lama (Menghapus soal lama di program/sesi ini)
                </span>
              </label>

              <div className="flex justify-end gap-3 pt-4 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsImportModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl font-bold text-sm bg-gray-100 text-gray-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={importing || !importFile}
                  className="px-6 py-2.5 bg-green-600 text-white rounded-xl flex items-center justify-center gap-2 font-bold text-sm hover:bg-green-700"
                >
                  {importing ? "Mengimport..." : "Import Soal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
