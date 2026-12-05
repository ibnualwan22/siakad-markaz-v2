import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";
import { getBulkOfflinePrintData } from "@/lib/syahadah-offline-data";
import CetakBulkOfflineClient from "@/components/cetak/CetakBulkOfflineClient";
import type { LembagaId } from "@/lib/lembaga";

export const dynamic = "force-dynamic";

export default async function CetakBulkOfflinePage({
  searchParams,
}: {
  searchParams: Promise<{
    mode?: string;
    kelasId?: string;
    lembaga?: string;
    hufadzType?: string;
  }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  const hasPerm = await checkPermission("data_syahadah");
  if (!hasPerm) redirect("/login");

  const sp = await searchParams;
  const mode: "all" | "lulus" | "musyarokah" =
    sp.mode === "lulus"
      ? "lulus"
      : sp.mode === "musyarokah"
        ? "musyarokah"
        : "all";
  const kelasId = sp.kelasId?.trim() || null;
  const rawLembaga = (sp.lembaga || "").toUpperCase();
  const lembaga: LembagaId | null =
    rawLembaga === "ARABIYAH" ||
    rawLembaga === "TURATS" ||
    rawLembaga === "HUFADZ"
      ? (rawLembaga as LembagaId)
      : null;
  const hufadzType = sp.hufadzType === "tahfidz" ? "tahfidz" : "program";

  const data = await getBulkOfflinePrintData({
    mode,
    kelasId,
    lembaga,
    hufadzType,
  });

  return (
    <CetakBulkOfflineClient
      data={data}
      kelasId={kelasId}
      lembaga={lembaga}
    />
  );
}
