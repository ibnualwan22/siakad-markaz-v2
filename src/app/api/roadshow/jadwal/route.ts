import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import {
  getRoadshowSession,
  HARI_ROADSHOW,
  ROADSHOW_ANY_PERMISSIONS,
} from "@/lib/roadshow";

export async function GET(req: Request) {
  const auth = await getRoadshowSession();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const eventId = searchParams.get("eventId");
  const kelasId = searchParams.get("kelasId");
  if (!eventId) {
    return NextResponse.json({ error: "eventId wajib diisi." }, { status: 400 });
  }

  const [
    pengajarList,
    jadwalList,
    sesiList,
    kelasList,
    sesiMapelList,
    rawUsers,
    roadshowRolePerms,
  ] = await Promise.all([
    prisma.roadshowPengajar.findMany({
      where: { eventId },
      orderBy: { nama: "asc" },
    }),
    prisma.roadshowJadwal.findMany({
      where: { eventId, ...(kelasId ? { kelasId } : {}) },
      include: {
        kelas: { include: { program: { select: { id: true, namaIndo: true } } } },
        sesi: true,
        mapel: true,
        pengajar: true,
      },
      orderBy: [
        { hari: "asc" },
        { sesi: { nomorSesi: "asc" } },
        { pengajar: { nama: "asc" } },
      ],
    }),
    prisma.roadshowSesi.findMany({
      where: { eventId },
      orderBy: { nomorSesi: "asc" },
    }),
    prisma.roadshowKelas.findMany({
      where: { eventId },
      orderBy: { nama: "asc" },
      include: {
        program: {
          include: { mapelList: { orderBy: { urutan: "asc" } } },
        },
      },
    }),
    prisma.roadshowKelasSesiMapel.findMany({
      where: { eventId, ...(kelasId ? { kelasId } : {}) },
      include: { mapel: { select: { id: true, namaIndo: true } } },
    }),
    prisma.user.findMany({
      where: { isActive: true },
      select: {
        id: true,
        nama: true,
        username: true,
        role: true,
        noHp: true,
        userPermissions: {
          select: { permission: true, jenis: true },
        },
      },
      orderBy: { nama: "asc" },
    }),
    prisma.rolePermission.findMany({
      where: { permission: { in: [...ROADSHOW_ANY_PERMISSIONS] } },
      select: { role: true, permission: true },
    }),
  ]);

  const roleRoadshowPermsMap = new Map<string, Set<string>>();
  for (const rp of roadshowRolePerms) {
    let s = roleRoadshowPermsMap.get(rp.role);
    if (!s) {
      s = new Set<string>();
      roleRoadshowPermsMap.set(rp.role, s);
    }
    s.add(rp.permission);
  }

  const roadshowPermSet = new Set<string>(ROADSHOW_ANY_PERMISSIONS);

  const siakadUsers = rawUsers
    .map((u) => {
      let hasRoadshowAccess = u.role === "ADMIN";
      if (!hasRoadshowAccess) {
        const eff = new Set(roleRoadshowPermsMap.get(u.role) ?? []);
        for (const up of u.userPermissions) {
          if (!roadshowPermSet.has(up.permission)) continue;
          if (up.jenis === "DENY") eff.delete(up.permission);
          else if (up.jenis === "GRANT") eff.add(up.permission);
        }
        hasRoadshowAccess = eff.size > 0;
      }
      return {
        id: u.id,
        nama: u.nama,
        name: u.nama,
        username: u.username,
        role: u.role,
        noHp: u.noHp ?? null,
        hasRoadshowAccess,
      };
    })
    .sort((a, b) => {
      if (a.hasRoadshowAccess !== b.hasRoadshowAccess) {
        return a.hasRoadshowAccess ? -1 : 1;
      }
      return a.nama.localeCompare(b.nama, "id");
    });

  return NextResponse.json({
    pengajarList,
    jadwalList,
    sesiList,
    kelasList,
    sesiMapelList,
    siakadUsers,
  });
}

export async function POST(req: Request) {
  const auth = await getRoadshowSession(["roadshow_edit"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const kind = body.kind as "pengajar" | "jadwal" | "set_cell" | "set_sesi_mapel";

    // Atur Mapel di level Sesi (berlaku untuk semua hari pada kelas & sesi tersebut)
    if (kind === "set_sesi_mapel") {
      const eventId = String(body.eventId ?? "");
      const kelasId = String(body.kelasId ?? "");
      const sesiId = String(body.sesiId ?? "");
      const mapelId = body.mapelId ? String(body.mapelId) : null;

      if (!eventId || !kelasId || !sesiId) {
        return NextResponse.json(
          { error: "eventId, kelasId, dan sesiId wajib diisi." },
          { status: 400 }
        );
      }

      await prisma.$transaction(async (tx) => {
        await tx.roadshowKelasSesiMapel.upsert({
          where: { kelasId_sesiId: { kelasId, sesiId } },
          update: { mapelId },
          create: { eventId, kelasId, sesiId, mapelId },
        });
        await tx.roadshowJadwal.updateMany({
          where: { kelasId, sesiId },
          data: { mapelId },
        });
      });

      return NextResponse.json({ ok: true });
    }

    if (kind === "pengajar") {
      const eventId = String(body.eventId ?? "");
      const nama = String(body.nama ?? "").trim();
      const userId = body.userId ? String(body.userId) : null;
      const noHp = body.noHp ? String(body.noHp).trim() : null;
      const keterangan = body.keterangan ? String(body.keterangan).trim() : null;
      if (!eventId || !nama) {
        return NextResponse.json(
          { error: "eventId dan nama pengajar wajib diisi." },
          { status: 400 }
        );
      }
      const pengajar = await prisma.roadshowPengajar.create({
        data: { eventId, userId, nama, noHp, keterangan },
      });
      return NextResponse.json({ pengajar });
    }

    if (kind === "jadwal") {
      const eventId = String(body.eventId ?? "");
      const kelasId = String(body.kelasId ?? "");
      const hari = String(body.hari ?? "").toUpperCase();
      const sesiId = String(body.sesiId ?? "");
      const pengajarId = String(body.pengajarId ?? "");
      const mapelId = body.mapelId ? String(body.mapelId) : null;

      if (
        !eventId ||
        !kelasId ||
        !sesiId ||
        !pengajarId ||
        !(HARI_ROADSHOW as readonly string[]).includes(hari)
      ) {
        return NextResponse.json(
          { error: "Data jadwal tidak lengkap atau hari tidak valid." },
          { status: 400 }
        );
      }

      const jadwal = await prisma.roadshowJadwal.upsert({
        where: {
          kelasId_hari_sesiId_pengajarId: { kelasId, hari, sesiId, pengajarId },
        },
        update: { mapelId },
        create: { eventId, kelasId, hari, sesiId, pengajarId, mapelId },
      });
      return NextResponse.json({ jadwal });
    }

    // Set multiple pengajar for a single (kelasId, hari, sesiId) cell or all days
    if (kind === "set_cell") {
      const eventId = String(body.eventId ?? "");
      const kelasId = String(body.kelasId ?? "");
      const hari = String(body.hari ?? "").toUpperCase();
      const sesiId = String(body.sesiId ?? "");
      const applyAllDays = Boolean(body.applyAllDays);
      const pengajarIds = Array.isArray(body.pengajarIds)
        ? (body.pengajarIds as string[]).filter(Boolean)
        : [];

      if (
        !eventId ||
        !kelasId ||
        !sesiId ||
        (!applyAllDays && !(HARI_ROADSHOW as readonly string[]).includes(hari))
      ) {
        return NextResponse.json(
          { error: "Data sel jadwal tidak valid." },
          { status: 400 }
        );
      }

      const sesiMapel = await prisma.roadshowKelasSesiMapel.findUnique({
        where: { kelasId_sesiId: { kelasId, sesiId } },
        select: { mapelId: true },
      });
      const resolvedMapelId =
        sesiMapel?.mapelId ?? (body.mapelId ? String(body.mapelId) : null);
      const targetDays = applyAllDays ? [...HARI_ROADSHOW] : [hari];

      await prisma.$transaction(async (tx) => {
        await tx.roadshowJadwal.deleteMany({
          where: { kelasId, sesiId, hari: { in: targetDays } },
        });
        if (pengajarIds.length > 0) {
          const rows = targetDays.flatMap((d) =>
            pengajarIds.map((pid) => ({
              eventId,
              kelasId,
              hari: d,
              sesiId,
              mapelId: resolvedMapelId,
              pengajarId: pid,
            }))
          );
          await tx.roadshowJadwal.createMany({
            data: rows,
            skipDuplicates: true,
          });
        }
      });

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "kind tidak valid." }, { status: 400 });
  } catch (error) {
    console.error("Save roadshow jadwal error:", error);
    return NextResponse.json({ error: "Gagal menyimpan jadwal." }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const auth = await getRoadshowSession(["roadshow_edit"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const kind = body.kind as "pengajar";

    if (kind === "pengajar") {
      const id = String(body.id ?? "");
      const nama = body.nama !== undefined ? String(body.nama).trim() : undefined;
      if (!id || (nama !== undefined && !nama)) {
        return NextResponse.json(
          { error: "ID dan nama pengajar wajib diisi." },
          { status: 400 }
        );
      }
      const pengajar = await prisma.roadshowPengajar.update({
        where: { id },
        data: {
          ...(nama !== undefined ? { nama } : {}),
          ...(body.userId !== undefined
            ? { userId: body.userId ? String(body.userId) : null }
            : {}),
          ...(body.noHp !== undefined
            ? { noHp: body.noHp ? String(body.noHp).trim() : null }
            : {}),
          ...(body.keterangan !== undefined
            ? { keterangan: body.keterangan ? String(body.keterangan).trim() : null }
            : {}),
        },
      });
      return NextResponse.json({ pengajar });
    }

    return NextResponse.json({ error: "kind tidak valid." }, { status: 400 });
  } catch (error) {
    console.error("Update roadshow pengajar error:", error);
    return NextResponse.json({ error: "Gagal memperbarui pengajar." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const auth = await getRoadshowSession(["roadshow_edit"]);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const kind = searchParams.get("kind");
  const id = searchParams.get("id");
  if (!kind || !id) {
    return NextResponse.json({ error: "kind dan id wajib diisi." }, { status: 400 });
  }

  try {
    if (kind === "pengajar") await prisma.roadshowPengajar.delete({ where: { id } });
    else if (kind === "jadwal") await prisma.roadshowJadwal.delete({ where: { id } });
    else return NextResponse.json({ error: "kind tidak valid." }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Delete roadshow jadwal/pengajar error:", error);
    return NextResponse.json({ error: "Gagal menghapus data." }, { status: 500 });
  }
}
