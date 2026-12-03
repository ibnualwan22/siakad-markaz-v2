import { Metadata } from "next";
import { redirect } from "next/navigation";
import { hasAnyPermission } from "@/lib/permission";
import { getNonKelasDashboardData } from "@/lib/syahadah-non-kelas-data";
import { SyahadahNonKelasClient } from "@/components/admin/syahadah-non-kelas-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Syahadah Non-Kelas - Admin Panel",
};

export default async function SyahadahNonKelasPage() {
  const allowed = await hasAnyPermission(
    "data_syahadah",
    "layout_syahadah",
    "nadi_hufadz",
    "lajnah_syahadah",
    "osim_syahadah",
    "tadrib_funun",
    "martabah_ula",
  );
  if (!allowed) {
    redirect("/admin/dashboard?error=unauthorized");
  }

  const data = await getNonKelasDashboardData();

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-black md:text-4xl">Syahadah Non-Kelas</h1>
        <p className="text-sm text-[var(--color-text-muted)] max-w-2xl">
          Pusat data dan pencetakan massal (bulk) seluruh syahadah non-kelas: Nadi Hufadz, Lajnah, OSIM, Tadrib Funun, Sertifikat CAC, dan Martabah Ula.
        </p>
      </div>

      <SyahadahNonKelasClient
        activeDufah={data.activeDufah}
        catalog={data.catalog}
        rows={data.rows}
      />
    </div>
  );
}
