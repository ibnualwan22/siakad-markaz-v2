import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getRoadshowSession } from "@/lib/roadshow";

const DAY_INDEX_TO_HARI = [
  "AHAD",
  "SENIN",
  "SELASA",
  "RABU",
  "KAMIS",
  "JUMAT",
  "SABTU",
] as const;

function dateToHari(tanggal: string): string {
  const parts = tanggal.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return "SENIN";
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return DAY_INDEX_TO_HARI[d.getDay()] ?? "SENIN";
}

export async function GET(req: Request) {
  const auth = await getRoadshowSession(["roadshow", "roadshow_edit", "roadshow_absensi"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const eventId = searchParams.get("eventId");
  const kelasId = searchParams.get("kelasId");
  const sesiId = searchParams.get("sesiId");
  const tanggal = searchParams.get("tanggal");

  if (!eventId) {
    return NextResponse.json({ error: "eventId wajib diisi." }, { status: 400 });
  }

  // Always return kelas, sesi, and pengajar options for dropdowns
  const [kelasList, sesiList, pengajarList] = await Promise.all([
    prisma.roadshowKelas.findMany({
      where: { eventId },
      orderBy: { nama: "asc" },
      include: { program: { select: { namaIndo: true } } },
    }),
    prisma.roadshowSesi.findMany({
      where: { eventId },
      orderBy: { nomorSesi: "asc" },
    }),
    prisma.roadshowPengajar.findMany({
      where: { eventId },
      orderBy: { nama: "asc" },
    }),
  ]);

  if (!kelasId || !sesiId || !tanggal) {
    return NextResponse.json({ kelasList, sesiList, pengajarList, detail: null });
  }

  const hari = dateToHari(tanggal);

  const [santriList, scheduledJadwal, existingSesi] = await Promise.all([
    prisma.roadshowSantri.findMany({
      where: { eventId, kelasId },
      orderBy: { nama: "asc" },
    }),
    prisma.roadshowJadwal.findMany({
      where: { kelasId, sesiId, hari },
      include: { pengajar: true, mapel: true },
    }),
    prisma.roadshowAbsenSesi.findUnique({
      where: { kelasId_sesiId_tanggal: { kelasId, sesiId, tanggal } },
      include: {
        absenSantri: true,
        absenPengajar: { include: { pengajar: true } },
      },
    }),
  ]);

  const santriStatusMap = new Map(
    (existingSesi?.absenSantri ?? []).map((a) => [a.santriId, a])
  );
  const pengajarStatusMap = new Map(
    (existingSesi?.absenPengajar ?? []).map((a) => [a.pengajarId, a])
  );

  // Combine scheduled pengajar + any already-recorded pengajar for this session
  const pengajarIds = new Set<string>();
  const pengajarRows: Array<{
    pengajarId: string;
    nama: string;
    mapelNama: string | null;
    status: string;
    penggantiNama: string;
    keterangan: string;
    terjadwal: boolean;
  }> = [];

  for (const j of scheduledJadwal) {
    if (pengajarIds.has(j.pengajarId)) continue;
    pengajarIds.add(j.pengajarId);
    const rec = pengajarStatusMap.get(j.pengajarId);
    pengajarRows.push({
      pengajarId: j.pengajarId,
      nama: j.pengajar.nama,
      mapelNama: j.mapel?.namaIndo ?? null,
      status: rec?.status ?? "HADIR",
      penggantiNama: rec?.penggantiNama ?? "",
      keterangan: rec?.keterangan ?? "",
      terjadwal: true,
    });
  }

  for (const rec of existingSesi?.absenPengajar ?? []) {
    if (pengajarIds.has(rec.pengajarId)) continue;
    pengajarIds.add(rec.pengajarId);
    pengajarRows.push({
      pengajarId: rec.pengajarId,
      nama: rec.pengajar.nama,
      mapelNama: null,
      status: rec.status,
      penggantiNama: rec.penggantiNama ?? "",
      keterangan: rec.keterangan ?? "",
      terjadwal: false,
    });
  }

  return NextResponse.json({
    kelasList,
    sesiList,
    pengajarList,
    detail: {
      hari,
      alreadySaved: Boolean(existingSesi),
      catatan: existingSesi?.catatan ?? "",
      updatedAt: existingSesi?.updatedAt ?? null,
      santriRows: santriList.map((s) => {
        const rec = santriStatusMap.get(s.id);
        return {
          santriId: s.id,
          nama: s.nama,
          gender: s.gender,
          status: rec?.status ?? "HADIR",
          keterangan: rec?.keterangan ?? "",
        };
      }),
      pengajarRows,
    },
  });
}

// Simpan absensi santri & pengajar (manual, TANPA auto-submit).
export async function POST(req: Request) {
  const auth = await getRoadshowSession(["roadshow_edit", "roadshow_absensi"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const eventId = String(body.eventId ?? "");
    const kelasId = String(body.kelasId ?? "");
    const sesiId = String(body.sesiId ?? "");
    const tanggal = String(body.tanggal ?? "");
    const catatan = body.catatan ? String(body.catatan).trim() : null;
    const santriRows = Array.isArray(body.santriRows)
      ? (body.santriRows as Array<{
          santriId: string;
          status: string;
          keterangan?: string;
        }>)
      : [];
    const pengajarRows = Array.isArray(body.pengajarRows)
      ? (body.pengajarRows as Array<{
          pengajarId: string;
          status: string;
          penggantiNama?: string;
          keterangan?: string;
        }>)
      : [];

    if (!eventId || !kelasId || !sesiId || !tanggal) {
      return NextResponse.json(
        { error: "eventId, kelasId, sesiId, dan tanggal wajib diisi." },
        { status: 400 }
      );
    }

    const VALID_SANTRI = new Set(["HADIR", "SAKIT", "IZIN", "ALPHA"]);
    const VALID_PENGAJAR = new Set(["HADIR", "BADAL", "IZIN", "ALPHA"]);

    const absenSesi = await prisma.$transaction(async (tx) => {
      const header = await tx.roadshowAbsenSesi.upsert({
        where: { kelasId_sesiId_tanggal: { kelasId, sesiId, tanggal } },
        update: { catatan, updatedById: auth.session.userId },
        create: {
          eventId,
          kelasId,
          sesiId,
          tanggal,
          catatan,
          updatedById: auth.session.userId,
        },
      });

      await tx.roadshowAbsenSantri.deleteMany({ where: { absenSesiId: header.id } });
      if (santriRows.length > 0) {
        await tx.roadshowAbsenSantri.createMany({
          data: santriRows.map((r) => ({
            absenSesiId: header.id,
            santriId: r.santriId,
            status: VALID_SANTRI.has(r.status) ? r.status : "HADIR",
            keterangan: r.keterangan?.trim() || null,
          })),
          skipDuplicates: true,
        });
      }

      await tx.roadshowAbsenPengajar.deleteMany({ where: { absenSesiId: header.id } });
      if (pengajarRows.length > 0) {
        await tx.roadshowAbsenPengajar.createMany({
          data: pengajarRows.map((r) => ({
            absenSesiId: header.id,
            pengajarId: r.pengajarId,
            status: VALID_PENGAJAR.has(r.status) ? r.status : "HADIR",
            penggantiNama: r.penggantiNama?.trim() || null,
            keterangan: r.keterangan?.trim() || null,
          })),
          skipDuplicates: true,
        });
      }

      return header;
    });

    return NextResponse.json({ ok: true, id: absenSesi.id });
  } catch (error) {
    console.error("Save roadshow absensi error:", error);
    return NextResponse.json({ error: "Gagal menyimpan absensi." }, { status: 500 });
  }
}
