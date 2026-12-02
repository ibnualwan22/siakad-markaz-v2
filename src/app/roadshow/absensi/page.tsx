"use client";

import React, { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Save, CheckCircle2, UserPlus } from "lucide-react";
import { useRoadshow } from "@/components/roadshow/roadshow-context";

type KelasOpt = { id: string; nama: string; program: { namaIndo: string } };
type SesiOpt = { id: string; nomorSesi: number; nama: string; jamMulai: string; jamSelesai: string };
type PengajarOpt = { id: string; nama: string };

type SantriAbsenRow = {
  santriId: string;
  nama: string;
  gender: string;
  status: string;
  keterangan: string;
};

type PengajarAbsenRow = {
  pengajarId: string;
  nama: string;
  mapelNama: string | null;
  status: string;
  penggantiNama: string;
  keterangan: string;
  terjadwal: boolean;
};

const SANTRI_STATUSES = [
  { key: "HADIR", label: "Hadir", cls: "bg-emerald-600 text-white border-emerald-600" },
  { key: "SAKIT", label: "Sakit", cls: "bg-amber-500 text-white border-amber-500" },
  { key: "IZIN", label: "Izin", cls: "bg-blue-600 text-white border-blue-600" },
  { key: "ALPHA", label: "Alpha", cls: "bg-rose-600 text-white border-rose-600" },
] as const;

const PENGAJAR_STATUSES = [
  { key: "HADIR", label: "Hadir", cls: "bg-emerald-600 text-white border-emerald-600" },
  { key: "BADAL", label: "Badal", cls: "bg-amber-500 text-white border-amber-500" },
  { key: "IZIN", label: "Izin", cls: "bg-blue-600 text-white border-blue-600" },
  { key: "ALPHA", label: "Alpha", cls: "bg-rose-600 text-white border-rose-600" },
] as const;

function todayLocalIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function RoadshowAbsensiPage() {
  const { activeEventId, activeEvent, canAbsensi } = useRoadshow();
  const [kelasList, setKelasList] = useState<KelasOpt[]>([]);
  const [sesiList, setSesiList] = useState<SesiOpt[]>([]);
  const [pengajarList, setPengajarList] = useState<PengajarOpt[]>([]);

  const [kelasId, setKelasId] = useState("");
  const [sesiId, setSesiId] = useState("");
  const [tanggal, setTanggal] = useState<string>(() => todayLocalIso());

  const [hariLabel, setHariLabel] = useState("");
  const [alreadySaved, setAlreadySaved] = useState(false);
  const [catatan, setCatatan] = useState("");
  const [santriRows, setSantriRows] = useState<SantriAbsenRow[]>([]);
  const [pengajarRows, setPengajarRows] = useState<PengajarAbsenRow[]>([]);
  const [addPengajarId, setAddPengajarId] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Load options first
  useEffect(() => {
    if (!activeEventId) return;
    void fetch(`/api/roadshow/absensi?eventId=${activeEventId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        const kl: KelasOpt[] = data.kelasList ?? [];
        const sl: SesiOpt[] = data.sesiList ?? [];
        setKelasList(kl);
        setSesiList(sl);
        setPengajarList(data.pengajarList ?? []);
        setKelasId((prev) => (prev && kl.some((k) => k.id === prev) ? prev : kl[0]?.id ?? ""));
        setSesiId((prev) => (prev && sl.some((s) => s.id === prev) ? prev : sl[0]?.id ?? ""));
      });
  }, [activeEventId]);

  const loadDetail = useCallback(async () => {
    if (!activeEventId || !kelasId || !sesiId || !tanggal) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/roadshow/absensi?eventId=${activeEventId}&kelasId=${kelasId}&sesiId=${sesiId}&tanggal=${tanggal}`
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data.detail) {
        setHariLabel(data.detail.hari ?? "");
        setAlreadySaved(Boolean(data.detail.alreadySaved));
        setCatatan(data.detail.catatan ?? "");
        setSantriRows(data.detail.santriRows ?? []);
        setPengajarRows(data.detail.pengajarRows ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [activeEventId, kelasId, sesiId, tanggal]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  function setAllSantriStatus(status: string) {
    setSantriRows((prev) => prev.map((r) => ({ ...r, status })));
  }

  function addExtraPengajar() {
    if (!addPengajarId) return;
    if (pengajarRows.some((r) => r.pengajarId === addPengajarId)) return;
    const found = pengajarList.find((p) => p.id === addPengajarId);
    if (!found) return;
    setPengajarRows((prev) => [
      ...prev,
      {
        pengajarId: found.id,
        nama: found.nama,
        mapelNama: null,
        status: "HADIR",
        penggantiNama: "",
        keterangan: "",
        terjadwal: false,
      },
    ]);
    setAddPengajarId("");
  }

  async function handleSave() {
    if (!activeEventId || !kelasId || !sesiId || !tanggal) return;
    setSaving(true);
    try {
      const res = await fetch("/api/roadshow/absensi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: activeEventId,
          kelasId,
          sesiId,
          tanggal,
          catatan,
          santriRows: santriRows.map((r) => ({
            santriId: r.santriId,
            status: r.status,
            keterangan: r.keterangan,
          })),
          pengajarRows: pengajarRows.map((r) => ({
            pengajarId: r.pengajarId,
            status: r.status,
            penggantiNama: r.penggantiNama,
            keterangan: r.keterangan,
          })),
        }),
      });
      if (!res.ok) {
        toast.error("Gagal menyimpan absensi");
        return;
      }
      setAlreadySaved(true);
      toast.success("Absensi berhasil disimpan");
    } finally {
      setSaving(false);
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            Absen Santri &amp; Pengajar
          </h1>
          <p className="text-sm text-slate-500">
            Pengisian absen manual per kelas, sesi, dan tanggal — tanpa auto-submit
            dan dapat diperbarui kapan saja.
          </p>
        </div>
        {alreadySaved && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
            <CheckCircle2 className="h-4 w-4" />
            Sudah Tersimpan ({hariLabel})
          </span>
        )}
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div>
          <label className="block text-[11px] font-bold text-slate-500 mb-1">
            Kelas
          </label>
          <select
            value={kelasId}
            onChange={(e) => setKelasId(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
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
        <div>
          <label className="block text-[11px] font-bold text-slate-500 mb-1">
            Sesi Jam Masuk
          </label>
          <select
            value={sesiId}
            onChange={(e) => setSesiId(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
          >
            {sesiList.length === 0 ? (
              <option value="">Belum ada sesi</option>
            ) : (
              sesiList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nama} ({s.jamMulai} - {s.jamSelesai})
                </option>
              ))
            )}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-500 mb-1">
            Tanggal ({hariLabel || "-"})
          </label>
          <input
            type="date"
            value={tanggal}
            onChange={(e) => setTanggal(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold"
          />
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-400">
          Memuat lembar absensi...
        </div>
      ) : !kelasId || !sesiId ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
          Tambahkan Kelas dan Sesi Jam Masuk terlebih dahulu.
        </div>
      ) : (
        <>
          {/* Pengajar Section */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-slate-900">
                Kehadiran Pengajar Sesi Ini ({hariLabel})
              </h2>
              {canAbsensi && pengajarList.length > 0 && (
                <div className="flex items-center gap-2">
                  <select
                    value={addPengajarId}
                    onChange={(e) => setAddPengajarId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="">+ Tambah pengajar sesi ini...</option>
                    {pengajarList
                      .filter((p) => !pengajarRows.some((r) => r.pengajarId === p.id))
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nama}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    onClick={addExtraPengajar}
                    disabled={!addPengajarId}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Tambah
                  </button>
                </div>
              )}
            </div>

            {pengajarRows.length === 0 ? (
              <p className="text-xs text-slate-500">
                Belum ada pengajar terjadwal di hari {hariLabel} sesi ini. Anda
                bisa menambahkannya lewat dropdown di kanan atas.
              </p>
            ) : (
              <div className="space-y-2">
                {pengajarRows.map((row, idx) => (
                  <div
                    key={row.pengajarId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                  >
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        {row.nama}
                        {row.mapelNama && (
                          <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800">
                            {row.mapelNama}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {PENGAJAR_STATUSES.map((st) => (
                        <button
                          key={st.key}
                          type="button"
                          disabled={!canAbsensi}
                          onClick={() =>
                            setPengajarRows((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, status: st.key } : r
                              )
                            )
                          }
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                            row.status === st.key
                              ? st.cls
                              : "border-slate-300 bg-white text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                      {row.status === "BADAL" && (
                        <input
                          value={row.penggantiNama}
                          onChange={(e) =>
                            setPengajarRows((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? { ...r, penggantiNama: e.target.value }
                                  : r
                              )
                            )
                          }
                          placeholder="Nama badal/pengganti"
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Santri Attendance List */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-slate-900">
                Daftar Hadir Santri ({santriRows.length} santri)
              </h2>
              {canAbsensi && santriRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => setAllSantriStatus("HADIR")}
                  className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                >
                  Tandai Semua Hadir
                </button>
              )}
            </div>

            {santriRows.length === 0 ? (
              <p className="text-xs text-slate-500">
                Belum ada santri di kelas ini. Tambahkan santri di menu Data
                Santri.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {santriRows.map((row, idx) => (
                  <div
                    key={row.santriId}
                    className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <span className="mr-2 text-xs text-slate-400">{idx + 1}.</span>
                      <span className="text-sm font-bold text-slate-900">
                        {row.nama}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {SANTRI_STATUSES.map((st) => (
                        <button
                          key={st.key}
                          type="button"
                          disabled={!canAbsensi}
                          onClick={() =>
                            setSantriRows((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, status: st.key } : r
                              )
                            )
                          }
                          className={`rounded-lg border px-3 py-1 text-xs font-bold transition cursor-pointer ${
                            row.status === st.key
                              ? st.cls
                              : "border-slate-300 bg-white text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                      <input
                        value={row.keterangan}
                        disabled={!canAbsensi}
                        onChange={(e) =>
                          setSantriRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, keterangan: e.target.value } : r
                            )
                          )
                        }
                        placeholder="Catatan (opsional)"
                        className="w-36 rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="border-t border-slate-200 pt-4 flex flex-wrap items-center justify-between gap-3">
              <input
                value={catatan}
                disabled={!canAbsensi}
                onChange={(e) => setCatatan(e.target.value)}
                placeholder="Catatan sesi / materi yang diajarkan (opsional)..."
                className="flex-1 min-w-[220px] rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              {canAbsensi && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-4 w-4" />
                  {saving ? "Menyimpan..." : "Simpan Absensi"}
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
