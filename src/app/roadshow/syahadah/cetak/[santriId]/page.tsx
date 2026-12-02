import { notFound, redirect } from "next/navigation";
import { getBaseUrl } from "@/lib/base-url";
import {
  buildRoadshowCertificateData,
  getRoadshowSession,
  getRoadshowSyahadahLayout,
} from "@/lib/roadshow";
import { RoadshowLayoutEditorClient } from "@/components/roadshow/roadshow-layout-editor-client";

export const dynamic = "force-dynamic";

export default async function RoadshowCetakSantriPage({
  params,
}: {
  params: Promise<{ santriId: string }>;
}) {
  const auth = await getRoadshowSession(["roadshow", "roadshow_edit", "roadshow_syahadah"]);
  if (!auth) redirect("/roadshow");

  const { santriId } = await params;
  const data = await buildRoadshowCertificateData(santriId);
  if (!data) notFound();

  const isMusyarokah = data.status === "MUSYAROKAH";
  const [baseUrl, layout] = await Promise.all([
    getBaseUrl(),
    getRoadshowSyahadahLayout({
      eventId: data.eventId,
      programId: data.programId,
      santriId: data.santriId,
      isMusyarokah,
    }),
  ]);

  return (
    <RoadshowLayoutEditorClient
      eventId={data.eventId}
      programId={data.programId}
      santriId={data.santriId}
      isMusyarokah={isMusyarokah}
      qrUrl={`${baseUrl}/verifikasi-roadshow/${data.santriId}`}
      sampleData={data}
      initialLayout={layout}
      editorMode="per-santri"
      titleLabel={data.masterSantri.nama}
      backHref="/roadshow/syahadah"
      backLabel="← Kembali ke Daftar Syahadah"
    />
  );
}
