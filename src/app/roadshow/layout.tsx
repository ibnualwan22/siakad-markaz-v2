import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Toaster } from "react-hot-toast";
import { getSession } from "@/lib/auth";
import { getEffectivePermissions } from "@/lib/permission";
import { ROADSHOW_ANY_PERMISSIONS } from "@/lib/roadshow";
import { RoadshowShell } from "@/components/roadshow/roadshow-shell";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Roadshow Markaz Arabiyah",
  description: "Sistem Pengelolaan Roadshow & Kerjasama Lembaga Markaz Arabiyah",
};

export default async function RoadshowLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  const permissions = await getEffectivePermissions(session.userId, session.role);
  const allowed =
    permissions.includes("*") ||
    ROADSHOW_ANY_PERMISSIONS.some((p) => permissions.includes(p));

  const hasAdminPortal =
    permissions.includes("*") ||
    permissions.some((p) => !p.startsWith("roadshow"));

  if (!allowed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4">
        <div className="max-w-md w-full rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
          <div className="text-xs font-bold uppercase tracking-widest text-rose-600">
            Akses Dibatasi
          </div>
          <h1 className="mt-2 text-2xl font-extrabold text-slate-900">
            Roadshow Markaz Arabiyah
          </h1>
          <p className="mt-3 text-sm text-slate-600">
            Akun Anda belum memiliki izin akses ke portal Roadshow. Minta Admin
            utama untuk mengaktifkan izin <strong>Roadshow Markaz Arabiyah</strong>{" "}
            di halaman Hak Akses (Role).
          </p>
          <div className="mt-6 flex justify-center gap-3">
            {hasAdminPortal ? (
              <Link
                href="/admin/dashboard"
                className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
              >
                Kembali ke SIAKAD
              </Link>
            ) : (
              <Link
                href="/login"
                className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
              >
                Ke Halaman Login
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <RoadshowShell
        user={session}
        permissions={permissions}
        hasAdminPortal={hasAdminPortal}
      >
        {children}
      </RoadshowShell>
      <Toaster position="bottom-center" />
    </>
  );
}
