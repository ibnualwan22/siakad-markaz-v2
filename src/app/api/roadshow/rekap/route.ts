import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getRoadshowSession } from "@/lib/roadshow";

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

  const [kelasList, santriList, pengajarList, absenSesiList] = await Promise.all([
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
    prisma.roadshowPengajar.findMany({
      where: { eventId },
      orderBy: { nama: "asc" },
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
        absenPengajar: true,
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

  // Aggregate Pengajar attendance
  const pengajarStats = new Map<
    string,
    { hadir: number; badal: number; izin: number; alpha: number; total: number }
  >();
  for (const p of pengajarList) {
    pengajarStats.set(p.id, { hadir: 0, badal: 0, izin: 0, alpha: 0, total: 0 });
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
    for (const p of sesi.absenPengajar) {
      const st = pengajarStats.get(p.pengajarId);
      if (!st) continue;
      st.total += 1;
      if (p.status === "HADIR") st.hadir += 1;
      else if (p.status === "BADAL") st.badal += 1;
      else if (p.status === "IZIN") st.izin += 1;
      else if (p.status === "ALPHA") st.alpha += 1;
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

  const rekapPengajar = pengajarList.map((p) => {
    const st = pengajarStats.get(p.id)!;
    const persentase = st.total > 0 ? Math.round((st.hadir / st.total) * 1000) / 10 : 0;
    return {
      id: p.id,
      nama: p.nama,
      noHp: p.noHp,
      keterangan: p.keterangan,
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
    totalSantri: s.absenSantri.length,
    hadirPengajar: s.absenPengajar.filter((a) => a.status === "HADIR").length,
    totalPengajar: s.absenPengajar.length,
  }));

  return NextResponse.json({
    kelasList,
    rekapSantri,
    rekapPengajar,
    riwayatSesi,
  });
}
