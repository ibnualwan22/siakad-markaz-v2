import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";
import prisma from "@/lib/prisma";
import KotakSuaraDemo, { type SesiDemo } from "@/components/pemilihan/kotak-suara-demo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Demo Kotak Suara — Pemilihan Lajnah",
  robots: { index: false, follow: false },
};

// Demo membaca nama dan foto paslon dari sesi yang ada, tanpa perolehan suara.
// Suara di layar ini buatan dan tidak pernah ditulis ke database.
async function bacaSesi(): Promise<SesiDemo[]> {
  const daftar = await prisma.sesiPemilihanLajnah.findMany({
    where: { paslonList: { some: {} } },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: {
      id: true,
      judul: true,
      paslonList: {
        orderBy: { nomorUrut: "asc" },
        select: {
          id: true,
          nomorUrut: true,
          fotoUrl: true,
          santri1: { select: { nama: true } },
          santri2: { select: { nama: true } },
        },
      },
    },
  });
  return daftar.map((s) => ({
    id: s.id,
    judul: s.judul,
    paslon: s.paslonList.map((p) => ({
      id: p.id,
      nomorUrut: p.nomorUrut,
      fotoUrl: p.fotoUrl,
      rois: p.santri1.nama ?? "—",
      wakil: p.santri2.nama ?? "—",
    })),
  }));
}

export default async function KotakSuaraDemoPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "ADMIN" && !(await checkPermission("lajnah_manage"))) {
    return (
      <main className="min-h-screen flex items-center justify-center p-8">
        <div className="text-center max-w-md">
          <h1 className="text-2xl font-bold mb-3">Akses demo terbatas</h1>
          <p className="text-gray-600 mb-6">Gunakan akun panitia yang memiliki akses mengelola lajnah.</p>
          <a href="/admin/dashboard" className="text-[var(--color-primary)] underline">Kembali ke admin</a>
        </div>
      </main>
    );
  }
  return <KotakSuaraDemo sesi={await bacaSesi()} />;
}
