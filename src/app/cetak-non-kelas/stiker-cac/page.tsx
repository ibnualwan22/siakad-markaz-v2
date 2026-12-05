import { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { hasAnyPermission } from "@/lib/permission";
import { NON_KELAS_KEY_CAC } from "@/lib/syahadah-non-kelas";
import {
  getNonKelasBulkPrintData,
  getNonKelasSinglePrintData,
} from "@/lib/syahadah-non-kelas-data";
import CetakStikerCacClient, {
  type StickerCacItem,
} from "@/components/cetak/CetakStikerCacClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Cetak Stiker QR & Tanggal CAC - Admin Panel",
};

export default async function CetakStikerCacPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; from?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const allowed = await hasAnyPermission(
    "syahadah_non_kelas",
    "syahadah_non_kelas_edit",
    "data_syahadah",
    "layout_syahadah",
    "martabah_ula",
  );
  if (!allowed) redirect("/login");

  const sp = await searchParams;
  const singleId = sp.id?.trim() || null;

  let items: StickerCacItem[] = [];

  if (singleId) {
    const single = await getNonKelasSinglePrintData(
      NON_KELAS_KEY_CAC,
      singleId,
    );
    if (single && single.qrUrl) {
      items = [
        {
          id: single.id,
          nama: single.nama,
          subtitle: single.subtitle,
          qrUrl: single.qrUrl,
          defaultTanggal: single.texts.tglCetak || "Issued in Pare",
        },
      ];
    }
  } else {
    const bulk = await getNonKelasBulkPrintData("cac");
    items = bulk.items
      .filter((it) => Boolean(it.qrUrl))
      .map((it) => ({
        id: it.id,
        nama: it.nama,
        subtitle: it.subtitle,
        qrUrl: it.qrUrl!,
        defaultTanggal: it.texts.tglCetak || "Issued in Pare",
      }));
  }

  const backHref =
    sp.from === "martabah" ? "/admin/martabah-ula" : "/admin/syahadah-non-kelas";
  const backLabel =
    sp.from === "martabah" ? "← Martabah Ula" : "← Syahadah Non-Kelas";

  return (
    <CetakStikerCacClient
      items={items}
      backHref={backHref}
      backLabel={backLabel}
    />
  );
}
