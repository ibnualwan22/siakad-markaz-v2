export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { checkPermission, hasAnyPermission } from "@/lib/permission";
import { getProgramCatalog } from "@/lib/app-data";
import { getActiveDufahName } from "@/lib/absensi";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const canAccess = await hasAnyPermission("input_nilai", "input_nilai_edit");
    if (!canAccess) {
      return NextResponse.json(
        { error: "Anda tidak memiliki izin mengakses Input Nilai." },
        { status: 403 }
      );
    }

    const isAdmin = session.role === "ADMIN";
    const allowedKelasId = session.kelasId || null;

    const [programList, kelasMetaList, canEditPerm, hasUsbuainPerm, activeDufahName] =
      await Promise.all([
        getProgramCatalog(),
        prisma.kelas.findMany({
          where: { isActive: true, isDeleted: false },
          select: { id: true, is_akbarnas_b2: true, jumlah_kolom_usbu: true },
        }),
        checkPermission("input_nilai_edit"),
        checkPermission("setting_usbuain"),
        getActiveDufahName(),
      ]);

    const kelasMetaMap = new Map(kelasMetaList.map((k) => [k.id, k]));

    let activeFlags = { u1: true, u2: true, u3: true };
    if (activeDufahName) {
      const dufah = await prisma.dufah.findUnique({
        where: { nama: activeDufahName },
      });
      if (dufah) {
        activeFlags = {
          u1: dufah.usbu1Active,
          u2: dufah.usbu2Active,
          u3: dufah.usbu3Active,
        };
      }
    }

    // Non-Admin hanya boleh melihat kelas yang ditugaskan padanya (strict lock)
    const filteredPrograms = programList
      .map((p) => {
        const kelasList = isAdmin
          ? p.kelasList
          : allowedKelasId
          ? p.kelasList.filter((k) => k.id === allowedKelasId)
          : [];
        return {
          id: p.id,
          nama_indo: p.nama_indo,
          isAkbarnas: p.nama_indo.toLowerCase().includes("akbarnas"),
          mapels: p.mapelList.map((m) => ({
            id: m.id,
            nama_indo: m.nama_indo,
            nama_arab: m.nama_arab,
            jumlah_tes: m.jumlah_tes,
            bulan_aktif: m.bulan_aktif ?? null,
          })),
          kelasList: kelasList.map((k) => {
            const meta = kelasMetaMap.get(k.id);
            return {
              id: k.id,
              nama: k.nama,
              is_akbarnas_b2: meta?.is_akbarnas_b2 ?? false,
              jumlah_kolom_usbu: meta?.jumlah_kolom_usbu ?? 0,
            };
          }),
        };
      })
      .filter((p) => p.kelasList.length > 0);

    return NextResponse.json({
      isAdmin,
      canEdit: isAdmin || canEditPerm,
      hasUsbuainPermission: isAdmin || hasUsbuainPerm,
      allowedKelasId,
      hasAssignedClass: isAdmin || Boolean(allowedKelasId && filteredPrograms.length > 0),
      activeFlags,
      programs: filteredPrograms,
    });
  } catch (error) {
    console.error("Error GET /api/mobile/civitas/input-nilai/context:", error);
    return NextResponse.json(
      { error: "Gagal memuat konteks Input Nilai" },
      { status: 500 }
    );
  }
}
