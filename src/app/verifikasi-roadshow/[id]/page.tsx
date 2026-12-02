import { notFound } from "next/navigation";
import { buildRoadshowCertificateData } from "@/lib/roadshow";
import { IjazahClient } from "@/app/ijazah/[id]/ijazah-client";

export const dynamic = "force-dynamic";

// Halaman verifikasi publik QR Code Syahadah Roadshow Markaz Arabiyah
// (sama persis dengan halaman verifikasi /ijazah/[id] reguler).
export default async function VerifikasiRoadshowPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const data = await buildRoadshowCertificateData(id);

  if (!data) {
    notFound();
  }

  const clientData = {
    masterSantri: {
      nama: data.masterSantri.nama,
      dufahNama: data.masterSantri.dufahNama,
    },
    santriInternal: {
      tempat_lahir: data.santriInternal.tempat_lahir,
      tanggal_lahir: data.santriInternal.tanggal_lahir,
      alamat: data.santriInternal.alamat,
    },
    program: { nama_indo: data.program.nama_indo },
    template: {
      tgl_cetak_indo: data.template.tgl_cetak_indo,
      jabatan_mudir_indo: data.template.jabatan_mudir_indo,
      nama_mudir_indo: data.template.nama_mudir_indo,
      tgl_mulai_indo: data.template.tgl_mulai_indo ?? null,
      tgl_selesai_indo: data.template.tgl_selesai_indo ?? null,
    },
    nilaiRows: data.nilaiRows.map((r) => ({
      mapelId: r.mapelId,
      nama_indo: r.nama_indo,
      skor: r.skor ?? null,
    })),
    average: data.average,
    averagePredikat: { indo: data.averagePredikat.indo },
    status: data.status,
    isTurats: false,
  };

  return <IjazahClient data={clientData} />;
}
