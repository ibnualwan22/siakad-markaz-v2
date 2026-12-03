import prisma from "@/lib/prisma";
import { getBaseUrl } from "@/lib/base-url";
import {
  ensureRoadshowSyahadahConfig,
  getRoadshowSession,
  getRoadshowSyahadahLayout,
} from "@/lib/roadshow";
import { RoadshowLayoutEditorClient } from "@/components/roadshow/roadshow-layout-editor-client";
import { DEFAULT_ROADSHOW_SYAHADAH_WORDING } from "@/lib/roadshow-constants";
import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function RoadshowLayoutEditorPage({
  searchParams,
}: {
  searchParams: Promise<{ eventId?: string; programId?: string; mode?: string }>;
}) {
  const auth = await getRoadshowSession(["roadshow_edit", "roadshow_syahadah"]);
  if (!auth) redirect("/roadshow");

  const sp = await searchParams;
  const eventId = sp.eventId;
  if (!eventId) notFound();

  const event = await prisma.roadshowEvent.findUnique({ where: { id: eventId } });
  if (!event) notFound();

  const programId = sp.programId || null;
  const isMusyarokah = sp.mode === "MUSYAROKAH";

  const [config, layout, program, baseUrl] = await Promise.all([
    ensureRoadshowSyahadahConfig(eventId),
    getRoadshowSyahadahLayout({ eventId, programId, isMusyarokah }),
    programId
      ? prisma.roadshowProgram.findUnique({
          where: { id: programId },
          include: { mapelList: { orderBy: { urutan: "asc" } } },
        })
      : prisma.roadshowProgram.findFirst({
          where: { eventId },
          include: { mapelList: { orderBy: { urutan: "asc" } } },
          orderBy: { urutan: "asc" },
        }),
    getBaseUrl(),
  ]);

  const sampleMapels =
    program && program.mapelList.length > 0
      ? program.mapelList.map((m) => ({
          mapelId: m.id,
          nama_arab: m.namaArab,
          skor: 90,
        }))
      : [
          { mapelId: "1", nama_arab: "النحو", skor: 90 },
          { mapelId: "2", nama_arab: "الصرف", skor: 88 },
          { mapelId: "3", nama_arab: "المحادثة", skor: 92 },
        ];

  const sampleData = {
    status: isMusyarokah ? "MUSYAROKAH" : "LULUS",
    average: 90,
    averagePredikat: { indo: "Imtiyaz", arab: "الامتياز" },
    masterSantri: {
      nama: "Ahmad Ibnu Alwan",
      dufahNama: event.nama,
    },
    program: {
      nama_indo: program?.namaIndo ?? "Program Roadshow",
      nama_arab: program?.namaArab ?? "برنامج الرودشو",
    },
    template: {
      tgl_cetak_arab: config.tglCetakArab || "١ يناير ٢٠٢٦",
      tgl_mulai_arab: config.tglMulaiArab || "١ يناير ٢٠٢٦",
      tgl_selesai_arab: config.tglSelesaiArab || "١٥ يناير ٢٠٢٦",
      jabatan_mudir_arab: config.jabatanMudirArab || "مدير مركز العربية",
      nama_mudir_arab: config.namaMudirArab || "اسم المدير",
      teks_dufah_arab: config.teksKegiatanArab || event.lembagaMitra,
      paragraf_pembuka_arab:
        config.paragrafPembukaArab || DEFAULT_ROADSHOW_SYAHADAH_WORDING.paragrafPembukaArab,
      teks_pengantar_kegiatan_arab:
        config.teksPengantarKegiatanArab ||
        DEFAULT_ROADSHOW_SYAHADAH_WORDING.teksPengantarKegiatanArab,
      teks_periode_arab:
        config.teksPeriodeArab || DEFAULT_ROADSHOW_SYAHADAH_WORDING.teksPeriodeArab,
      doa_penutup_arab:
        config.doaPenutupArab || DEFAULT_ROADSHOW_SYAHADAH_WORDING.doaPenutupArab,
      ttdUrl: config.ttdUrl ?? null,
      bgUrl: config.bgUrl ?? null,
    },
    dufahNamaArab: config.teksKegiatanArab || `رودشو ${event.lembagaMitra}`,
    nilaiRows: sampleMapels,
  };

  return (
    <RoadshowLayoutEditorClient
      eventId={eventId}
      programId={programId}
      isMusyarokah={isMusyarokah}
      qrUrl={`${baseUrl}/verifikasi-roadshow/preview`}
      sampleData={sampleData}
      initialLayout={layout}
      editorMode={programId ? "per-program" : "global"}
      titleLabel={`${programId && program ? `Program ${program.namaIndo}` : "Global Kegiatan"} (${isMusyarokah ? "Musyarokah" : "Lulus"})`}
      backHref="/roadshow/layout-syahadah"
      backLabel="← Kembali ke Layout Roadshow"
    />
  );
}
