"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Save, Trophy, Award, Download } from "lucide-react";
import { useRoadshow } from "@/components/roadshow/roadshow-context";

type MapelDef = { id: string; namaIndo: string; namaArab: string };
type ProgramDef = { id: string; namaIndo: string; mapelList: MapelDef[] };
type KelasOpt = { id: string; nama: string; program: { id: string; namaIndo: string } };
type NilaiRowData = {
  santriId: string;
  nama: string;
  kelasId: string | null;
  kelasNama: string;
  programId: string | null;
  programNama: string;
  average: number;
  averagePredikat: { indo: string; arab: string };
  filledCount: number;
  totalMapel: number;
  nilaiRows: Array<{
    mapelId: string;
    nama_indo: string;
    nama_arab: string;
    usbuScores: Record<number, number | null>;
    skor: number | null;
  }>;
};

export default function RoadshowNilaiPage() {
  const { activeEventId, activeEvent, canNilai, canEdit, refreshEvents } = useRoadshow();
  const [tab, setTab] = useState<"input" | "peringkat">("input");
  const [jumlahUsbu, setJumlahUsbu] = useState(2);
  const [programs, setPrograms] = useState<ProgramDef[]>([]);
  const [kelasList, setKelasList] = useState<KelasOpt[]>([]);
  const [selectedKelasId, setSelectedKelasId] = useState("");
  const [selectedMapelId, setSelectedMapelId] = useState("");
  const [rows, setRows] = useState<NilaiRowData[]>([]);
  const [ranking, setRanking] = useState<Array<NilaiRowData & { rank: number }>>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    if (!activeEventId) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ eventId: activeEventId });
      if (selectedKelasId) qs.set("kelasId", selectedKelasId);
      const res = await fetch(`/api/roadshow/nilai?${qs.toString()}`);
      if (!res.ok) return;
      const data = await res.json();
      setJumlahUsbu(data.event?.jumlahUsbu ?? 2);
      setPrograms(data.programs ?? []);
      const kl: KelasOpt[] = data.kelasList ?? [];
      setKelasList(kl);
      setSelectedKelasId((prev) =>
        prev && kl.some((k) => k.id === prev) ? prev : kl[0]?.id ?? ""
      );
      const rList: NilaiRowData[] = data.rows ?? [];
      setRows(rList);
      setRanking(data.ranking ?? []);

      // Populate draft map: key = `${santriId}|${mapelId}|${usbu}`
      const nextDraft: Record<string, string> = {};
      for (const r of rList) {
        for (const nr of r.nilaiRows) {
          for (const [uStr, val] of Object.entries(nr.usbuScores)) {
            if (val !== null && val !== undefined) {
              nextDraft[`${r.santriId}|${nr.mapelId}|${uStr}`] = String(val);
            }
          }
        }
      }
      setDraft(nextDraft);
    } finally {
      setLoading(false);
    }
  }, [activeEventId, selectedKelasId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeKelas = kelasList.find((k) => k.id === selectedKelasId) ?? null;
  const activeProgram = programs.find((p) => p.id === activeKelas?.program?.id) ?? null;
  const mapelList = useMemo(() => activeProgram?.mapelList ?? [], [activeProgram]);

  useEffect(() => {
    setSelectedMapelId((prev) =>
      prev && mapelList.some((m) => m.id === prev) ? prev : mapelList[0]?.id ?? ""
    );
  }, [mapelList]);

  async function updateJumlahUsbu(nextVal: number) {
    if (!activeEventId || !canEdit) return;
    const res = await fetch("/api/roadshow/events", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: activeEventId, jumlahUsbu: nextVal }),
    });
    if (!res.ok) {
      toast.error("Gagal mengubah jumlah usbu'");
      return;
    }
    setJumlahUsbu(nextVal);
    toast.success(`Skema nilai diubah menjadi ${nextVal} Usbu'`);
    await Promise.all([refreshEvents(), loadData()]);
  }

  async function handleSave() {
    if (!activeEventId || !selectedMapelId) return;
    setSaving(true);
    try {
      const entries: Array<{
        santriId: string;
        mapelId: string;
        usbu: number;
        skor: number | null;
      }> = [];

      for (const r of rows) {
        for (let u = 1; u <= jumlahUsbu; u++) {
          const raw = draft[`${r.santriId}|${selectedMapelId}|${u}`];
          if (raw === undefined || raw.trim() === "") {
            entries.push({
              santriId: r.santriId,
              mapelId: selectedMapelId,
              usbu: u,
              skor: null,
            });
          } else {
            const num = Number(raw);
            if (Number.isFinite(num)) {
              entries.push({
                santriId: r.santriId,
                mapelId: selectedMapelId,
                usbu: u,
                skor: num,
              });
            }
          }
        }
      }

      const res = await fetch("/api/roadshow/nilai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: activeEventId, entries }),
      });
      if (!res.ok) {
        toast.error("Gagal menyimpan nilai");
        return;
      }
      toast.success("Nilai usbu'i tersimpan");
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  function exportRankingCsv() {
    const header = ["Peringkat", "Nama Santri", "Kelas", "Program", "Rata-rata", "Predikat"];
    const csvRows = ranking.map((r) => [
      r.rank,
      r.nama,
      r.kelasNama,
      r.programNama,
      r.average,
      r.averagePredikat.indo,
    ]);
    const csv = [header, ...csvRows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `peringkat-nilai-${activeEvent?.nama || "roadshow"}.csv`;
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

  const usbuNums = Array.from({ length: jumlahUsbu }, (_, i) => i + 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            Input Nilai Usbu&apos;i ({jumlahUsbu} Usbu&apos;)
          </h1>
          <p className="text-sm text-slate-500">
            Nilai akhir per mapel otomatis dihitung sebagai{" "}
            <strong>rata-rata sederhana</strong> dari usbu&apos; yang terisi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs">
              <span className="font-bold text-slate-600">Jumlah Usbu&apos;:</span>
              {[1, 2, 3].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => void updateJumlahUsbu(n)}
                  className={`rounded-lg px-2.5 py-1 font-bold transition cursor-pointer ${
                    jumlahUsbu === n
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          )}
          <div className="flex gap-1 rounded-xl bg-slate-200/70 p-1">
            <button
              type="button"
              onClick={() => setTab("input")}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                tab === "input" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
              }`}
            >
              <Award className="h-3.5 w-3.5" />
              Input Nilai
            </button>
            <button
              type="button"
              onClick={() => setTab("peringkat")}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                tab === "peringkat" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
              }`}
            >
              <Trophy className="h-3.5 w-3.5" />
              Peringkat ({ranking.length})
            </button>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">
              Kelas
            </label>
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
          {tab === "input" && (
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                Mata Pelajaran
              </label>
              <select
                value={selectedMapelId}
                onChange={(e) => setSelectedMapelId(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
              >
                {mapelList.length === 0 ? (
                  <option value="">Belum ada mapel</option>
                ) : (
                  mapelList.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.namaIndo} ({m.namaArab})
                    </option>
                  ))
                )}
              </select>
            </div>
          )}
        </div>

        {tab === "input" && canNilai && selectedMapelId && (
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
          >
            <Save className="h-4 w-4" />
            {saving ? "Menyimpan..." : "Simpan Nilai Mapel Ini"}
          </button>
        )}

        {tab === "peringkat" && (
          <button
            type="button"
            onClick={exportRankingCsv}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            Export Peringkat CSV
          </button>
        )}
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs text-slate-400">
          Memuat data nilai...
        </div>
      ) : tab === "input" ? (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
          <table className="w-full text-left text-xs min-w-[640px]">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-bold">No</th>
                <th className="px-4 py-3 font-bold">Nama Santri</th>
                {usbuNums.map((u) => (
                  <th key={u} className="px-3 py-3 font-bold text-center">
                    Usbu&apos; {u}
                  </th>
                ))}
                <th className="px-4 py-3 font-bold text-center">Rata-rata Mapel</th>
                <th className="px-4 py-3 font-bold text-right">Total Keseluruhan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 || !selectedMapelId ? (
                <tr>
                  <td colSpan={4 + jumlahUsbu} className="px-4 py-8 text-center text-slate-400">
                    Pastikan kelas sudah memiliki santri dan program memiliki mapel.
                  </td>
                </tr>
              ) : (
                rows.map((r, idx) => {
                  const vals: number[] = [];
                  for (const u of usbuNums) {
                    const v = draft[`${r.santriId}|${selectedMapelId}|${u}`];
                    if (v !== undefined && v.trim() !== "" && Number.isFinite(Number(v))) {
                      vals.push(Number(v));
                    }
                  }
                  const mapelAvg =
                    vals.length > 0
                      ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100
                      : null;

                  return (
                    <tr key={r.santriId} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 text-slate-500">{idx + 1}</td>
                      <td className="px-4 py-2.5 font-bold text-slate-900">{r.nama}</td>
                      {usbuNums.map((u) => {
                        const key = `${r.santriId}|${selectedMapelId}|${u}`;
                        return (
                          <td key={u} className="px-3 py-2 text-center">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="0.5"
                              disabled={!canNilai}
                              value={draft[key] ?? ""}
                              onChange={(e) =>
                                setDraft((prev) => ({
                                  ...prev,
                                  [key]: e.target.value,
                                }))
                              }
                              placeholder="-"
                              className="w-20 rounded-lg border border-slate-300 px-2 py-1.5 text-center font-bold text-slate-900 focus:border-emerald-500 focus:outline-none"
                            />
                          </td>
                        );
                      })}
                      <td className="px-4 py-2.5 text-center font-extrabold text-emerald-700">
                        {mapelAvg !== null ? mapelAvg : "-"}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <span className="font-extrabold text-slate-900">
                          {r.filledCount > 0 ? r.average : "-"}
                        </span>
                        {r.filledCount > 0 && (
                          <span className="ml-1.5 text-[11px] text-slate-500">
                            ({r.averagePredikat.indo})
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
          <table className="w-full text-left text-xs min-w-[600px]">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-bold">Peringkat</th>
                <th className="px-4 py-3 font-bold">Nama Santri</th>
                <th className="px-4 py-3 font-bold">Kelas / Program</th>
                <th className="px-4 py-3 font-bold text-center">Mapel Terisi</th>
                <th className="px-4 py-3 font-bold text-right">Rata-rata</th>
                <th className="px-4 py-3 font-bold text-right">Predikat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ranking.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Belum ada nilai yang diinput.
                  </td>
                </tr>
              ) : (
                ranking.map((r) => (
                  <tr key={r.santriId} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-black ${
                          r.rank === 1
                            ? "bg-amber-400 text-slate-950"
                            : r.rank === 2
                              ? "bg-slate-300 text-slate-900"
                              : r.rank === 3
                                ? "bg-amber-700 text-white"
                                : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {r.rank}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-900">{r.nama}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {r.kelasNama} • {r.programNama}
                    </td>
                    <td className="px-4 py-3 text-center text-slate-600">
                      {r.filledCount}/{r.totalMapel}
                    </td>
                    <td className="px-4 py-3 text-right font-black text-emerald-700">
                      {r.average}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-slate-800">
                      {r.averagePredikat.indo}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
