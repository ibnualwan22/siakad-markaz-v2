import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";
import prisma from "@/lib/prisma";
import { isKategoriOsim } from "@/lib/pemilihan-osim";

const PERMISSION = "osim_manage";

async function authorize() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await checkPermission(PERMISSION))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return null;
}

// POST /api/admin/pemilihan-osim/[id]/paslon — daftarkan paslon (1 santri atau 2 santri)
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await authorize();
  if (denied) return denied;
  try {
    const { id: sesiId } = await params;
    const sesi = await prisma.sesiPemilihanOsim.findUnique({
      where: { id: sesiId },
      include: { paslonList: true },
    });
    if (!sesi) return NextResponse.json({ error: "Sesi tidak ditemukan" }, { status: 404 });
    if (sesi.status !== "DRAFT") {
      return NextResponse.json({ error: "Paslon hanya bisa ditambah saat sesi masih DRAFT" }, { status: 400 });
    }
    const { santri1Id, santri2Id, nomorUrut, fotoUrl, visiMisi } = await req.json();
    const cleanSantri1Id = typeof santri1Id === "string" ? santri1Id.trim() : "";
    const cleanSantri2Id = typeof santri2Id === "string" && santri2Id.trim() ? santri2Id.trim() : null;

    if (!cleanSantri1Id) {
      return NextResponse.json({ error: "Calon ketua (Santri 1) wajib dipilih" }, { status: 400 });
    }
    if (cleanSantri2Id && cleanSantri1Id === cleanSantri2Id) {
      return NextResponse.json({ error: "Ketua dan wakil harus santri yang berbeda" }, { status: 400 });
    }

    const targetIds = cleanSantri2Id ? [cleanSantri1Id, cleanSantri2Id] : [cleanSantri1Id];

    // Validasi: santri aktif Markaz Turats atau Markaz Hufadz pada periode sesi ini
    const calons = await prisma.santriInternal.findMany({
      where: { id: { in: targetIds } },
      select: { id: true, nama: true, isAktif: true, dufahNama: true },
    });
    if (calons.length !== targetIds.length) {
      return NextResponse.json({ error: "Salah satu santri tidak ditemukan" }, { status: 400 });
    }
    const riwayatCalons = await prisma.riwayatSantri.findMany({
      where: { santriId: { in: targetIds }, dufahNama: sesi.dufahNama },
      include: { program: { select: { kategori: true } } },
    });
    const osimEligibleIds = new Set(
      riwayatCalons.filter((r) => isKategoriOsim(r.program?.kategori)).map((r) => r.santriId)
    );
    for (const c of calons) {
      if (!c.isAktif || c.dufahNama !== sesi.dufahNama || !osimEligibleIds.has(c.id)) {
        return NextResponse.json(
          { error: `${c.nama || "Santri"} bukan santri aktif Markaz Turats atau Markaz Hufadz pada periode ini` },
          { status: 400 }
        );
      }
    }
    // Cegah santri dobel di paslon lain pada sesi yang sama
    const bentrok = sesi.paslonList.find((p) => {
      const existingIds = [p.santri1Id, p.santri2Id].filter(Boolean) as string[];
      return targetIds.some((id) => existingIds.includes(id));
    });
    if (bentrok) {
      return NextResponse.json({ error: "Salah satu santri sudah terdaftar di paslon lain pada sesi ini" }, { status: 400 });
    }
    let no = nomorUrut;
    if (no == null) {
      no = sesi.paslonList.reduce((m, p) => Math.max(m, p.nomorUrut), 0) + 1;
    } else if (sesi.paslonList.some((p) => p.nomorUrut === Number(no))) {
      return NextResponse.json({ error: `Nomor urut ${no} sudah dipakai` }, { status: 400 });
    }
    const paslon = await prisma.paslonOsim.create({
      data: {
        sesiId,
        nomorUrut: Number(no),
        santri1Id: cleanSantri1Id,
        santri2Id: cleanSantri2Id,
        fotoUrl: fotoUrl?.trim() || null,
        visiMisi: visiMisi?.trim() || null,
      },
      include: {
        santri1: { select: { id: true, nama: true } },
        santri2: { select: { id: true, nama: true } },
      },
    });
    return NextResponse.json(paslon);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
