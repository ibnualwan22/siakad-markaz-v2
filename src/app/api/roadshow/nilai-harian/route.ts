import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getRoadshowSession } from "@/lib/roadshow";

function getTodayWib(): string {
  const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const y = nowWib.getUTCFullYear();
  const m = String(nowWib.getUTCMonth() + 1).padStart(2, "0");
  const d = String(nowWib.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function buildDateRange(start: Date | null, end: Date | null): string[] {
  if (!start) return [];
  const dates: string[] = [];
  const startUtc = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())
  );
  const endUtc = end
    ? new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()))
    : startUtc;

  const cursor = new Date(startUtc.getTime());
  const maxDays = 45;
  while (cursor.getTime() <= endUtc.getTime() && dates.length < maxDays) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

export async function GET(req: Request) {
  const auth = await getRoadshowSession(["roadshow", "roadshow_edit", "roadshow_nilai"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const eventId = searchParams.get("eventId");
  const kelasId = searchParams.get("kelasId") || undefined;
  const requestedMapelId = searchParams.get("mapelId") || undefined;

  if (!eventId) {
    return NextResponse.json({ error: "eventId wajib diisi." }, { status: 400 });
  }

  const event = await prisma.roadshowEvent.findUnique({
    where: { id: eventId },
    select: { id: true, nama: true, tanggalMulai: true, tanggalSelesai: true },
  });
  if (!event) {
    return NextResponse.json({ error: "Kegiatan tidak ditemukan." }, { status: 404 });
  }

  const kelasList = await prisma.roadshowKelas.findMany({
    where: { eventId },
    orderBy: { nama: "asc" },
    include: {
      program: {
        include: {
          mapelList: { orderBy: [{ urutan: "asc" }, { namaIndo: "asc" }] },
        },
      },
    },
  });

  const activeKelas = kelasId
    ? kelasList.find((k) => k.id === kelasId) ?? kelasList[0] ?? null
    : kelasList[0] ?? null;

  const allProgramMapels = activeKelas?.program?.mapelList ?? [];
  const harianMapels = allProgramMapels.filter((m) => m.hasHarian);

  const activeMapelId =
    requestedMapelId && harianMapels.some((m) => m.id === requestedMapelId)
      ? requestedMapelId
      : harianMapels[0]?.id ?? null;

  const santriList = activeKelas
    ? await prisma.roadshowSantri.findMany({
        where: { eventId, kelasId: activeKelas.id },
        orderBy: { nama: "asc" },
        include: {
          kelas: { include: { program: { select: { id: true, namaIndo: true } } } },
          nilaiHarianList: activeMapelId
            ? { where: { mapelId: activeMapelId }, orderBy: { tanggal: "asc" } }
            : false,
        },
      })
    : [];

  const dateSet = new Set<string>(
    buildDateRange(event.tanggalMulai, event.tanggalSelesai)
  );
  for (const s of santriList) {
    const list = Array.isArray(s.nilaiHarianList) ? s.nilaiHarianList : [];
    for (const h of list) {
      if (h.tanggal) dateSet.add(h.tanggal);
    }
  }
  if (dateSet.size === 0) {
    dateSet.add(getTodayWib());
  }

  const dates = Array.from(dateSet).sort();

  const rows = santriList.map((s) => {
    const scores: Record<string, number> = {};
    const vals: number[] = [];
    const list = Array.isArray(s.nilaiHarianList) ? s.nilaiHarianList : [];
    for (const h of list) {
      scores[h.tanggal] = h.skor;
      if (Number.isFinite(h.skor)) vals.push(h.skor);
    }
    const average =
      vals.length > 0
        ? Math.round((vals.reduce((acc, v) => acc + v, 0) / vals.length) * 100) / 100
        : null;
    return {
      santriId: s.id,
      nama: s.nama,
      gender: s.gender,
      kelasId: s.kelasId,
      kelasNama: s.kelas?.nama ?? "-",
      programNama: s.kelas?.program?.namaIndo ?? "-",
      scores,
      filledDays: vals.length,
      average,
    };
  });

  return NextResponse.json({
    event: {
      id: event.id,
      nama: event.nama,
      tanggalMulai: event.tanggalMulai ? event.tanggalMulai.toISOString().slice(0, 10) : null,
      tanggalSelesai: event.tanggalSelesai
        ? event.tanggalSelesai.toISOString().slice(0, 10)
        : null,
    },
    allProgramMapels,
    harianMapels,
    activeMapelId,
    dates,
    rows,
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
    const mapelId = String(body.mapelId ?? "");
    const entries = Array.isArray(body.entries)
      ? (body.entries as Array<{
          santriId: string;
          tanggal: string;
          skor: number | null | "";
        }>)
      : [];

    if (!eventId || !mapelId) {
      return NextResponse.json(
        { error: "eventId dan mapelId wajib diisi." },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      for (const e of entries) {
        if (!e.santriId || !e.tanggal) continue;
        const tanggal = String(e.tanggal).trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) continue;

        if (e.skor === null || e.skor === "" || e.skor === undefined) {
          await tx.roadshowNilaiHarian.deleteMany({
            where: { santriId: e.santriId, mapelId, tanggal },
          });
          continue;
        }

        const num = Number(e.skor);
        if (!Number.isFinite(num)) continue;
        const clamped = Math.max(0, Math.min(100, Math.round(num * 100) / 100));

        await tx.roadshowNilaiHarian.upsert({
          where: {
            santriId_mapelId_tanggal: {
              santriId: e.santriId,
              mapelId,
              tanggal,
            },
          },
          update: { skor: clamped },
          create: {
            eventId,
            santriId: e.santriId,
            mapelId,
            tanggal,
            skor: clamped,
          },
        });
      }
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Save roadshow nilai harian error:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan nilai harian." },
      { status: 500 }
    );
  }
}
