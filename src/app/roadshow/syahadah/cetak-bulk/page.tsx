import prisma from "@/lib/prisma";
import { getBaseUrl } from "@/lib/base-url";
import {
  buildRoadshowCertificateData,
  getRoadshowSession,
  getRoadshowSyahadahLayout,
} from "@/lib/roadshow";
import { RoadshowBulkPrintClient } from "@/components/roadshow/roadshow-bulk-print-client";
import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function RoadshowCetakBulkPage({
  searchParams,
}: {
  searchParams: Promise<{ eventId?: string; kelasId?: string; programId?: string }>;
}) {
  const auth = await getRoadshowSession(["roadshow", "roadshow_edit", "roadshow_syahadah"]);
  if (!auth) redirect("/roadshow");

  const sp = await searchParams;
  const eventId = sp.eventId;
  if (!eventId) notFound();

  const event = await prisma.roadshowEvent.findUnique({ where: { id: eventId } });
  if (!event) notFound();

  const santriList = await prisma.roadshowSantri.findMany({
    where: {
      eventId,
      ...(sp.kelasId ? { kelasId: sp.kelasId } : {}),
      ...(sp.programId ? { kelas: { programId: sp.programId } } : {}),
    },
    orderBy: { nama: "asc" },
    select: { id: true },
  });

  const baseUrl = await getBaseUrl();
  const items = [];
  for (const s of santriList) {
    const data = await buildRoadshowCertificateData(s.id);
    if (!data) continue;
    const layout = await getRoadshowSyahadahLayout({
      eventId: data.eventId,
      programId: data.programId,
      santriId: data.santriId,
      isMusyarokah: data.status === "MUSYAROKAH",
    });
    items.push({
      santriId: data.santriId,
      qrUrl: `${baseUrl}/verifikasi-roadshow/${data.santriId}`,
      data,
      layout,
    });
  }

  return <RoadshowBulkPrintClient title={`${event.nama} — ${event.lembagaMitra}`} items={items} />;
}
