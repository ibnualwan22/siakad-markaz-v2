import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import {
  computeSantriMapelAverages,
  getRoadshowSession,
  resolveRoadshowSyahadahStatus,
} from "@/lib/roadshow";

export async function GET(req: Request) {
  const auth = await getRoadshowSession(["roadshow", "roadshow_edit", "roadshow_nilai", "roadshow_syahadah"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const eventId = searchParams.get("eventId");
  const kelasId = searchParams.get("kelasId") || undefined;
  const programId = searchParams.get("programId") || undefined;

  if (!eventId) {
    return NextResponse.json({ error: "eventId wajib diisi." }, { status: 400 });
  }

  const event = await prisma.roadshowEvent.findUnique({
    where: { id: eventId },
    select: { id: true, nama: true, jumlahUsbu: true },
  });
  if (!event) {
    return NextResponse.json({ error: "Kegiatan tidak ditemukan." }, { status: 404 });
  }

  const [programs, kelasList, santriList] = await Promise.all([
    prisma.roadshowProgram.findMany({
      where: { eventId },
      orderBy: [{ urutan: "asc" }, { namaIndo: "asc" }],
      include: { mapelList: { orderBy: [{ urutan: "asc" }, { namaIndo: "asc" }] } },
    }),
    prisma.roadshowKelas.findMany({
      where: { eventId },
      orderBy: { nama: "asc" },
      include: {
        program: { select: { id: true, namaIndo: true, namaArab: true, kkm: true } },
      },
    }),
    prisma.roadshowSantri.findMany({
      where: {
        eventId,
        ...(kelasId ? { kelasId } : {}),
        ...(programId ? { kelas: { programId } } : {}),
      },
      orderBy: { nama: "asc" },
      include: {
        kelas: {
          include: {
            program: {
              include: {
                mapelList: { orderBy: [{ urutan: "asc" }, { namaIndo: "asc" }] },
              },
            },
          },
        },
        nilaiList: true,
        nilaiHarianList: true,
      },
    }),
  ]);

  const rows = santriList.map((s) => {
    const mapels = s.kelas?.program?.mapelList ?? [];
    const computed = computeSantriMapelAverages(
      mapels,
      s.nilaiList.map((n) => ({ mapelId: n.mapelId, usbu: n.usbu, skor: n.skor })),
      event.jumlahUsbu,
      s.nilaiHarianList.map((h) => ({ mapelId: h.mapelId, skor: h.skor }))
    );
    const resolved = resolveRoadshowSyahadahStatus({
      storedStatus: s.statusSyahadah,
      nilaiRows: computed.nilaiRows,
      average: computed.average,
      filledCount: computed.filledCount,
      kkm: s.kelas?.program?.kkm,
    });
    return {
      santriId: s.id,
      nama: s.nama,
      gender: s.gender,
      kelasId: s.kelasId,
      kelasNama: s.kelas?.nama ?? "-",
      programId: s.kelas?.program?.id ?? null,
      programNama: s.kelas?.program?.namaIndo ?? "-",
      kkm: resolved.kkm,
      statusSyahadah: resolved.status,
      isAutoMusyarokah: resolved.isAutoMusyarokah,
      ...computed,
    };
  });

  // Ranking per program (descending by average)
  const ranking = [...rows]
    .filter((r) => r.filledCount > 0)
    .sort((a, b) => b.average - a.average)
    .map((r, i) => ({ ...r, rank: i + 1 }));

  return NextResponse.json({
    event,
    programs,
    kelasList,
    rows,
    ranking,
  });
}

export async function POST(req: Request) {
  const auth = await getRoadshowSession(["roadshow_edit", "roadshow_nilai"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const eventId = String(body.eventId ?? "");
    const entries = Array.isArray(body.entries)
      ? (body.entries as Array<{
        santriId: string;
        mapelId: string;
        usbu: number;
        skor: number | null | "";
      }>)
      : [];

    if (!eventId) {
      return NextResponse.json({ error: "eventId wajib diisi." }, { status: 400 });
    }

    const event = await prisma.roadshowEvent.findUnique({
      where: { id: eventId },
      select: { jumlahUsbu: true },
    });
    if (!event) {
      return NextResponse.json({ error: "Kegiatan tidak ditemukan." }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      for (const e of entries) {
        if (!e.santriId || !e.mapelId) continue;
        const usbu = Number(e.usbu);
        if (!Number.isInteger(usbu) || usbu < 1 || usbu > event.jumlahUsbu) continue;

        if (e.skor === null || e.skor === "" || e.skor === undefined) {
          await tx.roadshowNilai.deleteMany({
            where: { santriId: e.santriId, mapelId: e.mapelId, usbu },
          });
          continue;
        }

        const num = Number(e.skor);
        if (!Number.isFinite(num)) continue;
        const clamped = Math.max(0, Math.min(100, Math.round(num * 100) / 100));

        await tx.roadshowNilai.upsert({
          where: {
            santriId_mapelId_usbu: {
              santriId: e.santriId,
              mapelId: e.mapelId,
              usbu,
            },
          },
          update: { skor: clamped },
          create: {
            eventId,
            santriId: e.santriId,
            mapelId: e.mapelId,
            usbu,
            skor: clamped,
          },
        });
      }
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Save roadshow nilai error:", error);
    return NextResponse.json({ error: "Gagal menyimpan nilai." }, { status: 500 });
  }
}
