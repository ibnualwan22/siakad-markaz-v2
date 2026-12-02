"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  MapPin,
  Layers,
  Users,
  Clock,
  CalendarDays,
  ClipboardCheck,
  BarChart3,
  Award,
  FileBadge2,
  Settings,
  Sliders,
  Menu,
  X,
  LogOut,
  ArrowLeftRight,
  ChevronRight,
} from "lucide-react";
import { RoadshowProvider, useRoadshow } from "./roadshow-context";

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  perms?: string[];
};

const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: "Kegiatan & Master",
    items: [
      { href: "/roadshow", label: "Kegiatan Roadshow", icon: MapPin },
      { href: "/roadshow/program", label: "Program & Kelas", icon: Layers },
      { href: "/roadshow/santri", label: "Data Santri", icon: Users },
    ],
  },
  {
    title: "Jadwal & Absensi",
    items: [
      { href: "/roadshow/sesi", label: "Sesi Jam Masuk", icon: Clock },
      { href: "/roadshow/jadwal", label: "Jadwal Pengajar", icon: CalendarDays },
      {
        href: "/roadshow/absensi",
        label: "Absen Santri & Pengajar",
        icon: ClipboardCheck,
        perms: ["roadshow", "roadshow_edit", "roadshow_absensi"],
      },
      {
        href: "/roadshow/rekap",
        label: "Rekap Absen & Pengajar",
        icon: BarChart3,
        perms: ["roadshow", "roadshow_edit", "roadshow_absensi"],
      },
    ],
  },
  {
    title: "Penilaian & Syahadah",
    items: [
      {
        href: "/roadshow/nilai",
        label: "Input Nilai Usbu'i",
        icon: Award,
        perms: ["roadshow", "roadshow_edit", "roadshow_nilai"],
      },
      {
        href: "/roadshow/syahadah",
        label: "Cetak Syahadah",
        icon: FileBadge2,
        perms: ["roadshow", "roadshow_edit", "roadshow_syahadah"],
      },
      {
        href: "/roadshow/pengaturan-syahadah",
        label: "Pengaturan Syahadah",
        icon: Settings,
        perms: ["roadshow", "roadshow_edit", "roadshow_syahadah"],
      },
      {
        href: "/roadshow/layout-syahadah",
        label: "Atur Layout Syahadah",
        icon: Sliders,
        perms: ["roadshow", "roadshow_edit", "roadshow_syahadah"],
      },
    ],
  },
];

function RoadshowShellInner({
  user,
  permissions,
  hasAdminPortal,
  children,
}: {
  user: { name?: string; username?: string; role?: string };
  permissions: string[];
  hasAdminPortal: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { events, activeEventId, setActiveEventId, activeEvent } = useRoadshow();

  const isPrintRoute =
    pathname?.startsWith("/roadshow/syahadah/cetak") ||
    pathname?.startsWith("/roadshow/layout-syahadah/editor");

  if (isPrintRoute) {
    return <>{children}</>;
  }

  const canSee = (item: NavItem) => {
    if (!item.perms || permissions.includes("*")) return true;
    return item.perms.some((p) => permissions.includes(p));
  };

  const isActive = (href: string) => {
    if (href === "/roadshow") return pathname === "/roadshow";
    return pathname === href || pathname?.startsWith(`${href}/`);
  };

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const navContent = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-100">
      {/* Brand Header */}
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-black text-base">
            RS
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-extrabold tracking-tight text-white">
              Roadshow Markaz Arabiyah
            </div>
            <div className="truncate text-[11px] font-medium text-emerald-300">
              Program Kerjasama Lembaga
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Tutup menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => {
          const items = group.items.filter(canSee);
          if (items.length === 0) return null;
          return (
            <div key={group.title}>
              <div className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
                {group.title}
              </div>
              <div className="space-y-1">
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setDrawerOpen(false)}
                      className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                        active
                          ? "bg-emerald-600 text-white shadow-sm"
                          : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {active && <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-80" />}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Footer User & Actions */}
      <div className="border-t border-slate-800 p-3 space-y-2">
        <div className="rounded-xl bg-slate-800/70 px-3 py-2.5">
          <div className="truncate text-xs font-bold text-white">
            {user?.name || user?.username || "Pengguna"}
          </div>
          <div className="truncate text-[11px] text-slate-400">
            Role: {user?.role || "-"}
          </div>
        </div>
        {hasAdminPortal && (
          <Link
            href="/admin/dashboard"
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/60 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-800 hover:text-white"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span>Kembali ke SIAKAD</span>
          </Link>
        )}
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Keluar</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {navContent}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl">
            {navContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar with Active Roadshow Selector */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur px-4 py-3 sm:px-6">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="rounded-xl border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50 lg:hidden"
                aria-label="Buka menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Roadshow Markaz Arabiyah
                </div>
                <div className="truncate text-sm font-bold text-slate-900">
                  {activeEvent
                    ? `${activeEvent.nama} — ${activeEvent.lembagaMitra}`
                    : "Belum ada kegiatan dipilih"}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-500 hidden sm:inline">
                Kegiatan Aktif:
              </label>
              <select
                value={activeEventId}
                onChange={(e) => setActiveEventId(e.target.value)}
                className="max-w-[240px] sm:max-w-[300px] rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
              >
                {events.length === 0 ? (
                  <option value="">Belum ada kegiatan</option>
                ) : (
                  events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.nama} ({ev.lembagaMitra})
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-6xl w-full">{children}</div>
        </main>

        <footer className="border-t border-slate-200 bg-white px-6 py-3 text-center text-xs text-slate-500">
          Roadshow Markaz Arabiyah &bull; Sistem Pengelolaan Kerjasama Lembaga Pendidikan
        </footer>
      </div>
    </div>
  );
}

export function RoadshowShell({
  user,
  permissions,
  hasAdminPortal,
  children,
}: {
  user: { name?: string; username?: string; role?: string };
  permissions: string[];
  hasAdminPortal: boolean;
  children: React.ReactNode;
}) {
  return (
    <RoadshowProvider permissions={permissions}>
      <RoadshowShellInner
        user={user}
        permissions={permissions}
        hasAdminPortal={hasAdminPortal}
      >
        {children}
      </RoadshowShellInner>
    </RoadshowProvider>
  );
}
