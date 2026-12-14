import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getRoadshowSession } from "@/lib/roadshow";

function toIsoDate(d: Date | null | undefined): string | null {
  if (!d) return null;
  return d.toISOString().slice(0, 10);
}

export async function GET(req: Request) {
  const auth = await getRoadshowSession(["roadshow", "roadshow_edit", "roadshow_absensi"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const eventId = searchParams.get("eventId");
  const kelasId = searchParams.get("kelasId") || undefined;
  const startDate = searchParams.get("startDate") || undefined;
  const endDate = searchParams.get("endDate") || undefined;

  if (!eventId) {
    return NextResponse.json({ error: "eventId wajib diisi." }, { status: 400 });
  }

  const tanggalFilter =
    startDate || endDate
      ? {
          ...(startDate ? { gte: startDate } : {}),
          ...(endDate ? { lte: endDate } : {}),
        }
      : undefined;

  const [event, kelasList, santriList, absenSesiList] = await Promise.all([
    prisma.roadshowEvent.findUnique({
      where: { id: eventId },
      select: { id: true, nama: true, tanggalMulai: true, tanggalSelesai: true },
    }),
    prisma.roadshowKelas.findMany({
      where: { eventId },
      orderBy: { nama: "asc" },
      include: { program: { select: { namaIndo: true } } },
    }),
    prisma.roadshowSantri.findMany({
      where: { eventId, ...(kelasId ? { kelasId } : {}) },
      orderBy: [{ nama: "asc" }],
      include: {
        kelas: {
          include: { program: { select: { namaIndo: true } } },
        },
      },
    }),
    prisma.roadshowAbsenSesi.findMany({
      where: {
        eventId,
        ...(kelasId ? { kelasId } : {}),
        ...(tanggalFilter ? { tanggal: tanggalFilter } : {}),
      },
      include: {
        kelas: { select: { nama: true } },
        sesi: { select: { nomorSesi: true, nama: true, jamMulai: true, jamSelesai: true } },
        absenSantri: true,
      },
      orderBy: [{ tanggal: "desc" }, { sesi: { nomorSesi: "asc" } }],
    }),
  ]);

  // Aggregate Santri attendance
  const santriStats = new Map<
    string,
    { hadir: number; sakit: number; izin: number; alpha: number; total: number }
  >();
  for (const s of santriList) {
    santriStats.set(s.id, { hadir: 0, sakit: 0, izin: 0, alpha: 0, total: 0 });
  }

  for (const sesi of absenSesiList) {
    for (const a of sesi.absenSantri) {
      const st = santriStats.get(a.santriId);
      if (!st) continue;
      st.total += 1;
      if (a.status === "HADIR") st.hadir += 1;
      else if (a.status === "SAKIT") st.sakit += 1;
      else if (a.status === "IZIN") st.izin += 1;
      else if (a.status === "ALPHA") st.alpha += 1;
    }
  }

  const rekapSantri = santriList.map((s) => {
    const st = santriStats.get(s.id)!;
    const persentase = st.total > 0 ? Math.round((st.hadir / st.total) * 1000) / 10 : 0;
    return {
      id: s.id,
      nama: s.nama,
      gender: s.gender,
      kelasNama: s.kelas?.nama ?? "-",
      programNama: s.kelas?.program?.namaIndo ?? "-",
      ...st,
      persentase,
    };
  });

  const riwayatSesi = absenSesiList.map((s) => ({
    id: s.id,
    tanggal: s.tanggal,
    kelasNama: s.kelas.nama,
    sesiLabel: `${s.sesi.nama} (${s.sesi.jamMulai}-${s.sesi.jamSelesai})`,
    catatan: s.catatan,
    hadirSantri: s.absenSantri.filter((a) => a.status === "HADIR").length,
    izinSantri: s.absenSantri.filter((a) => a.status === "IZIN").length,
    sakitSantri: s.absenSantri.filter((a) => a.status === "SAKIT").length,
    alphaSantri: s.absenSantri.filter((a) => a.status === "ALPHA").length,
    totalSantri: s.absenSantri.length,
  }));

  return NextResponse.json({
    eventRange: {
      tanggalMulai: toIsoDate(event?.tanggalMulai),
      tanggalSelesai: toIsoDate(event?.tanggalSelesai),
    },
    kelasList,
    rekapSantri,
    riwayatSesi,
  });
}

export async function DELETE(req: Request) {
  const auth = await getRoadshowSession(["roadshow_edit", "roadshow_absensi"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const absenSesiId = searchParams.get("absenSesiId");
  if (!absenSesiId) {
    return NextResponse.json({ error: "absenSesiId wajib diisi." }, { status: 400 });
  }

  try {
    await prisma.roadshowAbsenSesi.delete({ where: { id: absenSesiId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Delete roadshow absen sesi error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus riwayat absensi sesi." },
      { status: 500 }
    );
  }
}
