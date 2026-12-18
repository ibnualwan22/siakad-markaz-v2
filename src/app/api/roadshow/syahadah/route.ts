import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  computeSantriMapelAverages,
  ensureRoadshowSyahadahConfig,
  getRoadshowSession,
  getRoadshowSyahadahLayout,
  resolveRoadshowSyahadahStatus,
} from "@/lib/roadshow";
import { formatDateIndo, translateDateToArabic } from "@/lib/formatters";
import { getDefaultLayout, getGlobalLayout, getMusyarokahLayout, type LayoutData } from "@/lib/syahadah-layout";

export async function GET(req: Request) {
  const auth = await getRoadshowSession(["roadshow", "roadshow_edit", "roadshow_syahadah"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const eventId = searchParams.get("eventId");
  const programId = searchParams.get("programId") || undefined;
  const kelasId = searchParams.get("kelasId") || undefined;

  if (!eventId) {
    return NextResponse.json({ error: "eventId wajib diisi." }, { status: 400 });
  }

  const event = await prisma.roadshowEvent.findUnique({ where: { id: eventId } });
  if (!event) {
    return NextResponse.json({ error: "Kegiatan tidak ditemukan." }, { status: 404 });
  }

  const [config, programs, kelasList, santriList] = await Promise.all([
    ensureRoadshowSyahadahConfig(eventId),
    prisma.roadshowProgram.findMany({
      where: { eventId },
      orderBy: [{ urutan: "asc" }, { namaIndo: "asc" }],
      include: { mapelList: { orderBy: { urutan: "asc" } } },
    }),
    prisma.roadshowKelas.findMany({
      where: { eventId },
      orderBy: { nama: "asc" },
      include: { program: { select: { id: true, namaIndo: true, namaArab: true } } },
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
            program: { include: { mapelList: { orderBy: { urutan: "asc" } } } },
          },
        },
        nilaiList: true,
        nilaiHarianList: true,
      },
    }),
  ]);

  const [layoutReguler, layoutMusyarokah] = await Promise.all([
    getRoadshowSyahadahLayout({ eventId, programId: programId ?? null, isMusyarokah: false }),
    getRoadshowSyahadahLayout({ eventId, programId: programId ?? null, isMusyarokah: true }),
  ]);

  const santriRows = santriList.map((s) => {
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
      id: s.id,
      nama: s.nama,
      namaArab: s.namaArab,
      gender: s.gender,
      tempatLahir: s.tempatLahir,
      tanggalLahir: s.tanggalLahir,
      alamat: s.alamat,
      noSyahadah: s.noSyahadah,
      statusSyahadah: resolved.status,
      storedStatusSyahadah: s.statusSyahadah,
      kkm: resolved.kkm,
      isAutoMusyarokah: resolved.isAutoMusyarokah,
      hasMapelBelowKkm: resolved.hasMapelBelowKkm,
      kelasId: s.kelasId,
      kelasNama: s.kelas?.nama ?? "-",
      programId: s.kelas?.program?.id ?? null,
      programNama: s.kelas?.program?.namaIndo ?? "-",
      average: computed.average,
      predikatIndo:
        resolved.status === "MUSYAROKAH" ? "Musyarokah" : computed.averagePredikat.indo,
      predikatArab:
        resolved.status === "MUSYAROKAH" ? "" : computed.averagePredikat.arab,
      filledCount: computed.filledCount,
      totalMapel: computed.totalMapel,
    };
  });

  return NextResponse.json({
    event,
    config,
    programs,
    kelasList,
    santriRows,
    layoutReguler,
    layoutMusyarokah,
  });
}

// Update Pengaturan Syahadah Roadshow
export async function PUT(req: Request) {
  const auth = await getRoadshowSession(["roadshow_edit", "roadshow_syahadah"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const eventId = String(body.eventId ?? "");
    if (!eventId) {
      return NextResponse.json({ error: "eventId wajib diisi." }, { status: 400 });
    }

    await ensureRoadshowSyahadahConfig(eventId);

    // Optional action: salin dari pengaturan syahadah reguler
    if (body.action === "copy_from_reguler") {
      const [tpl, globalReg, globalMusy] = await Promise.all([
        prisma.syahadahTemplate.findFirst(),
        getGlobalLayout(),
        getMusyarokahLayout(null),
      ]);
      const config = await prisma.roadshowSyahadahConfig.update({
        where: { eventId },
        data: {
          ...(tpl
            ? {
                namaMudirIndo: tpl.nama_mudir_indo,
                namaMudirArab: tpl.nama_mudir_arab,
                jabatanMudirIndo: tpl.jabatan_mudir_indo,
                jabatanMudirArab: tpl.jabatan_mudir_arab,
                ttdUrl: tpl.ttd_mudir_arabiyah_url ?? null,
              }
            : {}),
          layoutData: globalReg as unknown as Prisma.InputJsonValue,
          musyarokahLayoutData: globalMusy as unknown as Prisma.InputJsonValue,
        },
      });
      return NextResponse.json({ config });
    }

    const tanggalCetak = body.tanggalCetak ? String(body.tanggalCetak) : "";
    const tanggalMulai = body.tanggalMulai ? String(body.tanggalMulai) : "";
    const tanggalSelesai = body.tanggalSelesai ? String(body.tanggalSelesai) : "";

    const programUpdates = Array.isArray(body.programUpdates)
      ? (body.programUpdates as Array<{ id?: string; namaIndo?: string; namaArab?: string }>)
      : [];
    const mapelUpdates = Array.isArray(body.mapelUpdates)
      ? (body.mapelUpdates as Array<{ id?: string; namaIndo?: string; namaArab?: string }>)
      : [];

    const config = await prisma.$transaction(async (tx) => {
      const updatedCfg = await tx.roadshowSyahadahConfig.update({
        where: { eventId },
        data: {
          ...(tanggalCetak
            ? {
                tglCetakIndo: formatDateIndo(tanggalCetak),
                tglCetakArab: translateDateToArabic(tanggalCetak),
              }
            : {}),
          ...(body.tanggalMulai !== undefined
            ? {
                tglMulaiIndo: tanggalMulai ? formatDateIndo(tanggalMulai) : null,
                tglMulaiArab: tanggalMulai ? translateDateToArabic(tanggalMulai) : null,
              }
            : {}),
          ...(body.tanggalSelesai !== undefined
            ? {
                tglSelesaiIndo: tanggalSelesai ? formatDateIndo(tanggalSelesai) : null,
                tglSelesaiArab: tanggalSelesai ? translateDateToArabic(tanggalSelesai) : null,
              }
            : {}),
          ...(body.namaMudirIndo !== undefined
            ? { namaMudirIndo: String(body.namaMudirIndo).trim() }
            : {}),
          ...(body.namaMudirArab !== undefined
            ? { namaMudirArab: String(body.namaMudirArab).trim() }
            : {}),
          ...(body.jabatanMudirIndo !== undefined
            ? { jabatanMudirIndo: String(body.jabatanMudirIndo).trim() }
            : {}),
          ...(body.jabatanMudirArab !== undefined
            ? { jabatanMudirArab: String(body.jabatanMudirArab).trim() }
            : {}),
          ...(body.teksKegiatanArab !== undefined
            ? {
                teksKegiatanArab: body.teksKegiatanArab
                  ? String(body.teksKegiatanArab).trim()
                  : null,
              }
            : {}),
          ...(body.paragrafPembukaArab !== undefined
            ? {
                paragrafPembukaArab: body.paragrafPembukaArab
                  ? String(body.paragrafPembukaArab).trim()
                  : null,
              }
            : {}),
          ...(body.teksPengantarKegiatanArab !== undefined
            ? {
                teksPengantarKegiatanArab: body.teksPengantarKegiatanArab
                  ? String(body.teksPengantarKegiatanArab).trim()
                  : null,
              }
            : {}),
          ...(body.teksPeriodeArab !== undefined
            ? {
                teksPeriodeArab: body.teksPeriodeArab
                  ? String(body.teksPeriodeArab).trim()
                  : null,
              }
            : {}),
          ...(body.doaPenutupArab !== undefined
            ? {
                doaPenutupArab: body.doaPenutupArab
                  ? String(body.doaPenutupArab).trim()
                  : null,
              }
            : {}),
          ...(body.ttdUrl !== undefined
            ? { ttdUrl: body.ttdUrl ? String(body.ttdUrl).trim() : null }
            : {}),
          ...(body.bgUrl !== undefined
            ? { bgUrl: body.bgUrl ? String(body.bgUrl).trim() : null }
            : {}),
        },
      });

      if (programUpdates.length > 0) {
        const eventPrograms = await tx.roadshowProgram.findMany({
          where: { eventId },
          select: { id: true },
        });
        const validProgIds = new Set(eventPrograms.map((p) => p.id));
        for (const pu of programUpdates) {
          if (!pu.id || !validProgIds.has(pu.id)) continue;
          const nextIndo = pu.namaIndo !== undefined ? String(pu.namaIndo).trim() : undefined;
          const nextArab = pu.namaArab !== undefined ? String(pu.namaArab).trim() : undefined;
          if ((nextIndo !== undefined && !nextIndo) || (nextArab !== undefined && !nextArab)) {
            continue;
          }
          await tx.roadshowProgram.update({
            where: { id: pu.id },
            data: {
              ...(nextIndo !== undefined ? { namaIndo: nextIndo } : {}),
              ...(nextArab !== undefined ? { namaArab: nextArab } : {}),
            },
          });
        }
      }

      if (mapelUpdates.length > 0) {
        const eventMapels = await tx.roadshowMapel.findMany({
          where: { program: { eventId } },
          select: { id: true },
        });
        const validMapelIds = new Set(eventMapels.map((m) => m.id));
        for (const mu of mapelUpdates) {
          if (!mu.id || !validMapelIds.has(mu.id)) continue;
          const nextIndo = mu.namaIndo !== undefined ? String(mu.namaIndo).trim() : undefined;
          const nextArab = mu.namaArab !== undefined ? String(mu.namaArab).trim() : undefined;
          if ((nextIndo !== undefined && !nextIndo) || (nextArab !== undefined && !nextArab)) {
            continue;
          }
          await tx.roadshowMapel.update({
            where: { id: mu.id },
            data: {
              ...(nextIndo !== undefined ? { namaIndo: nextIndo } : {}),
              ...(nextArab !== undefined ? { namaArab: nextArab } : {}),
            },
          });
        }
      }

      return updatedCfg;
    });

    return NextResponse.json({ config });
  } catch (error) {
    console.error("Update roadshow syahadah config error:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan pengaturan syahadah." },
      { status: 500 }
    );
  }
}

// Save or reset layout (event global, per-program, or per-santri)
export async function POST(req: Request) {
  const auth = await getRoadshowSession(["roadshow_edit", "roadshow_syahadah"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const eventId = String(body.eventId ?? "");
    const programId = body.programId ? String(body.programId) : null;
    const santriId = body.santriId ? String(body.santriId) : null;
    const mode = body.mode === "MUSYAROKAH" ? "MUSYAROKAH" : "REGULER";
    const layoutData = body.layoutData as LayoutData | undefined;

    if (!eventId || !layoutData) {
      return NextResponse.json(
        { error: "eventId dan layoutData wajib diisi." },
        { status: 400 }
      );
    }

    await ensureRoadshowSyahadahConfig(eventId);

    const layoutJson = layoutData as unknown as Prisma.InputJsonValue;
    const defaultJson = getDefaultLayout() as unknown as Prisma.InputJsonValue;

    if (santriId) {
      await prisma.roadshowSyahadahLayoutOverride.upsert({
        where: { santriId },
        update:
          mode === "MUSYAROKAH"
            ? { musyarokahLayoutData: layoutJson }
            : { layoutData: layoutJson },
        create: {
          eventId,
          santriId,
          layoutData: mode === "REGULER" ? layoutJson : defaultJson,
          ...(mode === "MUSYAROKAH" ? { musyarokahLayoutData: layoutJson } : {}),
        },
      });
    } else if (programId) {
      await prisma.roadshowSyahadahLayoutOverride.upsert({
        where: { programId },
        update:
          mode === "MUSYAROKAH"
            ? { musyarokahLayoutData: layoutJson }
            : { layoutData: layoutJson },
        create: {
          eventId,
          programId,
          layoutData: mode === "REGULER" ? layoutJson : defaultJson,
          ...(mode === "MUSYAROKAH" ? { musyarokahLayoutData: layoutJson } : {}),
        },
      });
    } else {
      await prisma.roadshowSyahadahConfig.update({
        where: { eventId },
        data:
          mode === "MUSYAROKAH"
            ? { musyarokahLayoutData: layoutJson }
            : { layoutData: layoutJson },
      });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Save roadshow syahadah layout error:", error);
    return NextResponse.json({ error: "Gagal menyimpan layout." }, { status: 500 });
  }
}
