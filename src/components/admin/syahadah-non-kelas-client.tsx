"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type {
  NonKelasCatalogItem,
  NonKelasDashboardRow,
} from "@/lib/syahadah-non-kelas-data";

type GlobalGroupFilter =
  | "ALL"
  | "program-khusus"
  | "organisasi"
  | "tadrib-funun"
  | "penghargaan";

const GROUP_OPTIONS: Array<{
  id: GlobalGroupFilter;
  label: string;
  groupName: string | null;
  dotClass: string;
}> = [
  { id: "ALL", label: "Semua", groupName: null, dotClass: "bg-slate-400" },
  {
    id: "program-khusus",
    label: "Program Khusus",
    groupName: "Program Khusus",
    dotClass: "bg-emerald-400",
  },
  {
    id: "organisasi",
    label: "Organisasi",
    groupName: "Organisasi",
    dotClass: "bg-sky-400",
  },
  {
    id: "tadrib-funun",
    label: "Tadrib Funun",
    groupName: "Tadrib Funun",
    dotClass: "bg-purple-400",
  },
  {
    id: "penghargaan",
    label: "Penghargaan",
    groupName: "Penghargaan",
    dotClass: "bg-amber-400",
  },
];

function groupDotClass(group: string): string {
  if (group === "Program Khusus") return "bg-emerald-400";
  if (group === "Organisasi") return "bg-sky-400";
  if (group === "Tadrib Funun") return "bg-purple-400";
  if (group === "Penghargaan") return "bg-amber-400";
  return "bg-slate-400";
}

function groupBadgeClass(group: string): string {
  if (group === "Program Khusus") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (group === "Organisasi") {
    return "bg-sky-50 text-sky-700 border-sky-200";
  }
  if (group === "Tadrib Funun") {
    return "bg-purple-50 text-purple-700 border-purple-200";
  }
  if (group === "Penghargaan") {
    return "bg-amber-50 text-amber-700 border-amber-200";
  }
  return "bg-slate-50 text-slate-600 border-slate-200";
}

function IconPrinter() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polyline points="6 9 6 2 18 2 18 9" />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <rect width="12" height="8" x="6" y="14" />
    </svg>
  );
}

export function SyahadahNonKelasClient({
  activeDufah,
  catalog,
  rows,
}: {
  activeDufah: string | null;
  catalog: NonKelasCatalogItem[];
  rows: NonKelasDashboardRow[];
}) {
  const [globalGroup, setGlobalGroup] = useState<GlobalGroupFilter>("ALL");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Hitung statistik untuk kartu Cetak Massal Global sesuai grup terpilih
  const globalStats = useMemo(() => {
    const activeOpt = GROUP_OPTIONS.find((o) => o.id === globalGroup);
    const scopedRows =
      globalGroup === "ALL" || !activeOpt?.groupName
        ? rows
        : rows.filter((r) => r.group === activeOpt.groupName);
    const scopedCatalog =
      globalGroup === "ALL" || !activeOpt?.groupName
        ? catalog
        : catalog.filter((c) => c.group === activeOpt.groupName);
    const jenisCount = scopedCatalog.filter((c) => c.count > 0).length;
    return {
      count: scopedRows.length,
      jenisCount,
      totalTemplates: scopedCatalog.length,
    };
  }, [rows, catalog, globalGroup]);

  const globalBulkHref = `/cetak-non-kelas/bulk?jenis=${encodeURIComponent(globalGroup)}`;

  const selectedCatalogItem = useMemo(
    () =>
      selectedCategory === "ALL"
        ? null
        : catalog.find((c) => c.programKey === selectedCategory) ?? null,
    [catalog, selectedCategory],
  );

  // Filter daftar penerima sesuai chip kategori + pencarian nama
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      if (selectedCategory !== "ALL" && row.programKey !== selectedCategory) {
        return false;
      }
      if (q) {
        return (
          row.nama.toLowerCase().includes(q) ||
          row.jenisLabel.toLowerCase().includes(q) ||
          row.detail.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [rows, selectedCategory, searchQuery]);

  const stats = useMemo(() => {
    const total = filteredRows.length;
    const customCount = filteredRows.filter((r) => r.hasCustomLayout).length;
    const uniqueKinds = new Set(filteredRows.map((r) => r.programKey)).size;
    return { total, customCount, uniqueKinds };
  }, [filteredRows]);

  const currentBulkHref = selectedCatalogItem
    ? `/cetak-non-kelas/bulk?jenis=${encodeURIComponent(selectedCatalogItem.bulkFilter)}`
    : "/cetak-non-kelas/bulk?jenis=ALL";

  const currentBulkCount = selectedCatalogItem
    ? selectedCatalogItem.count
    : rows.length;

  return (
    <div className="space-y-5">
      {/* Card 1: Cetak Massal Global Non-Kelas (seperti Data Syahadah) */}
      <section className="neu-card-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--color-primary)]">
              Cetak Massal Global — Syahadah Non-Kelas (F4 Landscape)
            </p>
            <p className="text-xs text-[var(--color-text-muted)]">
              Periode aktif: <strong>{activeDufah || "Semua"}</strong> ·{" "}
              <strong>{globalStats.count} lembar</strong> siap cetak dari{" "}
              <strong>{globalStats.jenisCount}</strong> kategori aktif. Dilengkapi cetak per batch dinamis, filter per kategori, opsi desain CAC, dan editor posisi per santri.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {GROUP_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setGlobalGroup(opt.id)}
                className={`rounded-full px-3 py-1.5 text-xs font-bold border transition ${
                  globalGroup === opt.id
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                }`}
              >
                {opt.label}
              </button>
            ))}

            <a
              href={globalBulkHref}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full bg-emerald-600 px-5 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 shadow-sm"
            >
              🖨️ Cetak Global ({globalStats.count})
            </a>
          </div>
        </div>
      </section>

      {/* Card 2: Filter Kategori / Jenis Syahadah Non-Kelas */}
      <section className="neu-card-white overflow-hidden">
        <div className="px-6 py-5 border-b border-[var(--color-surface-dark)]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-semibold uppercase tracking-[0.2em] text-[var(--color-text-muted)]">
              Filter Kategori Syahadah Non-Kelas
            </label>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-[var(--color-text-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-400" /> Program Khusus
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-sky-400" /> Organisasi
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-purple-400" /> Tadrib Funun
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-amber-400" /> Penghargaan
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedCategory("ALL")}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition-all duration-200 border ${
                selectedCategory === "ALL"
                  ? "bg-[var(--color-primary)] text-white border-[var(--color-primary)] shadow-md shadow-emerald-200/50"
                  : "bg-[var(--color-secondary)] text-[var(--color-text)] border-[var(--color-surface-dark)] hover:border-[var(--color-primary-100)] hover:bg-white"
              }`}
            >
              <span>Semua Kategori</span>
              <span
                className={`inline-flex items-center justify-center rounded-full px-1.5 min-w-[20px] h-5 text-[10px] font-bold ${
                  selectedCategory === "ALL"
                    ? "bg-white/20 text-white"
                    : "bg-[var(--color-surface)] text-[var(--color-text-muted)]"
                }`}
              >
                {rows.length}
              </span>
            </button>

            {catalog.map((item) => {
              const active = selectedCategory === item.programKey;
              return (
                <button
                  key={item.programKey}
                  type="button"
                  onClick={() => setSelectedCategory(item.programKey)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition-all duration-200 border ${
                    active
                      ? "bg-[var(--color-primary)] text-white border-[var(--color-primary)] shadow-md shadow-emerald-200/50"
                      : "bg-[var(--color-secondary)] text-[var(--color-text)] border-[var(--color-surface-dark)] hover:border-[var(--color-primary-100)] hover:bg-white"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      active ? "bg-white" : groupDotClass(item.group)
                    }`}
                  />
                  <span>{item.label}</span>
                  <span
                    className={`inline-flex items-center justify-center rounded-full px-1.5 min-w-[20px] h-5 text-[10px] font-bold ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-[var(--color-surface)] text-[var(--color-text-muted)]"
                    }`}
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Stats & Action Bar */}
        <div className="px-6 py-4 flex flex-wrap items-center gap-x-5 gap-y-3 bg-[var(--color-surface)]/30">
          <div className="flex items-center gap-4 flex-wrap">
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-blue-100 text-blue-600">
                <IconPrinter />
              </span>
              <span className="text-sm font-bold text-blue-700">{stats.total}</span>
              <span className="text-xs text-[var(--color-text-muted)]">Siap Cetak</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold text-slate-700">{stats.uniqueKinds}</span>
              <span className="text-xs text-[var(--color-text-muted)]">Kategori Tampil</span>
            </div>
            {stats.customCount > 0 && (
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-bold text-indigo-700">{stats.customCount}</span>
                <span className="text-xs text-[var(--color-text-muted)]">Custom Layout</span>
              </div>
            )}
          </div>

          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama santri / keterangan..."
              className="w-60 rounded-full border border-[var(--color-surface-dark)] bg-white px-4 py-1.5 text-xs text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] outline-none focus:border-[var(--color-primary)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 hover:text-slate-700"
              >
                ✕
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2 ml-auto">
            <a
              href="/cetak-non-kelas/stiker-cac"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full border border-amber-200 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-800 transition hover:border-amber-300 hover:bg-amber-100"
            >
              🏷️ Stiker QR &amp; Tgl CAC
            </a>
            <Link
              href="/admin/syahadah-offline?tab=non-kelas"
              className="rounded-full border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-[var(--color-info)] transition hover:border-blue-300 hover:bg-blue-100"
            >
              Layout Non-Kelas
            </Link>

            <a
              href={currentBulkHref}
              target="_blank"
              rel="noopener noreferrer"
              className={`rounded-full px-4 py-2 text-sm font-semibold text-white transition shadow-sm ${
                currentBulkCount > 0
                  ? "bg-emerald-600 hover:bg-emerald-700"
                  : "bg-slate-400 pointer-events-none opacity-60"
              }`}
            >
              🖨️{" "}
              {selectedCatalogItem
                ? `Cetak Bulk ${selectedCatalogItem.label} (${selectedCatalogItem.count})`
                : `Cetak Bulk Semua (${rows.length})`}
            </a>
          </div>
        </div>
      </section>

      {/* Card 3: Tabel Penerima Syahadah Non-Kelas */}
      <section className="overflow-hidden neu-card-white">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-[var(--color-surface-dark)] text-left">
            <thead className="bg-[var(--color-secondary)] text-xs font-bold uppercase tracking-[0.2em] text-[var(--color-text-muted)]">
              <tr>
                <th className="px-4 py-4 text-center w-14">#</th>
                <th className="px-6 py-4">Nama Santri</th>
                <th className="px-6 py-4">Kategori / Jenis</th>
                <th className="px-6 py-4">Keterangan</th>
                <th className="px-6 py-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-surface)] text-sm text-[var(--color-text-muted)]">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center">
                    <p className="font-bold text-[var(--color-text)]">
                      Belum ada penerima syahadah siap cetak
                    </p>
                    <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                      {searchQuery.trim()
                        ? `Tidak ada data yang cocok dengan pencarian "${searchQuery}".`
                        : "Pastikan peserta/pengurus/juara periode aktif sudah tercatat di menu program masing-masing."}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, idx) => (
                  <tr
                    key={row.id}
                    className="transition-colors hover:bg-[var(--color-surface)]/40"
                  >
                    <td className="px-4 py-3.5 text-center text-xs font-bold text-[var(--color-text-muted)]">
                      {idx + 1}
                    </td>
                    <td className="px-6 py-3.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-[var(--color-text)]">
                          {row.nama}
                        </span>
                        {row.hasCustomLayout && (
                          <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                            ✨ Custom
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-3.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${groupBadgeClass(
                            row.group,
                          )}`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${groupDotClass(
                              row.group,
                            )}`}
                          />
                          {row.jenisLabel}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-3.5 text-xs text-[var(--color-text-muted)]">
                      {row.detail}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <a
                        href={row.singlePrintHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3.5 py-1.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100"
                      >
                        🖨️ Cetak Satuan
                      </a>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
