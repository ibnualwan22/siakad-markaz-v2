import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { jalankanSyncSantri } from "@/lib/sync-santri";
import { buildProgramMaps, resolveProgramSiakad } from "@/lib/program-resolve";
import {
  isAkbarnasProgramName,
  resolveAkbarnasCarryOver,
  syncProgramsFromPpdb,
} from "@/lib/program-sync";

const WEBHOOK_SECRET = process.env.PPDB_WEBHOOK_SECRET;

export async function POST(req: NextRequest) {
  try {
    // 1. Validasi Autentikasi
    const authHeader = req.headers.get("authorization");
    const customHeader = req.headers.get("x-webhook-secret");

    let token = customHeader;
    if (!token && authHeader && authHeader.startsWith("Bearer ")) {
      token = authHeader.substring(7);
    }

    if (!WEBHOOK_SECRET) {
      console.error("PPDB_WEBHOOK_SECRET belum dikonfigurasi");
      return NextResponse.json({ error: "Webhook belum dikonfigurasi" }, { status: 500 });
    }

    if (token !== WEBHOOK_SECRET) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // 2. Parse Body
    const body = await req.json();
    const action = body.action || "update_santri";
    const data = body.data;

    // 3. Mode pemicu sync massal
    if (action === "sync_all") {
      // Jalankan sync santri langsung dari lib (in-process, bukan lewat
      // HTTP) — jadi penguncian auth di route sync-santri tidak
      // memengaruhi webhook. Fase 7: logika sync ada di @/lib/sync-santri.
      const hasil = await jalankanSyncSantri();
      if (!hasil.success) {
        return NextResponse.json({ error: hasil.error }, { status: hasil.status });
      }
      return NextResponse.json({
        success: true,
        syncedCount: hasil.syncedCount,
        newRiwayatCount: hasil.newRiwayatCount,
        newDufahCount: hasil.newDufahCount,
        deactivatedCount: hasil.deactivatedCount,
        timestamp: hasil.timestamp,
      });
    }

    // 3b. Mode sinkronisasi master program PPDB -> SIAKAD
    if (action === "sync_programs") {
      const hasil = await syncProgramsFromPpdb();
      return NextResponse.json({
        success: true,
        ...hasil,
      });
    }

    // 4. Mode update satu santri (push)
    if (action === "update_santri" && data) {
      const santri = data;
      if (!santri.nis) {
        return NextResponse.json({ error: "Kolom 'nis' (ID) wajib ada pada payload data." }, { status: 400 });
      }

      const validDufahNames = new Set<string>();

      // Hanya terima riwayat dari Duf'ah yang sedang AKTIF di PPDB (dufah.isActive !== false),
      // agar pendaftar Duf'ah mendatang (mis. Duf'ah 96 status PRE_LIST, isActive: false)
      // tidak bocor masuk sebagai santri aktif SIAKAD dengan kamar lawasnya.
      const activeDufahRiwayat = Array.isArray(santri.riwayat)
        ? santri.riwayat.filter((r: any) => r.dufah?.isActive !== false)
        : [];

      let targetRiwayat = activeDufahRiwayat.find((r: any) => r.status === "ASSIGNED");

      // Fallback PRE_LIST HANYA pada Duf'ah yang sedang aktif (kasus Akbarnas B2)
      if (!targetRiwayat && activeDufahRiwayat[0]?.status === "PRE_LIST") {
        targetRiwayat = activeDufahRiwayat[0];
      }

      if (!targetRiwayat && santri.isAktif) {
        return NextResponse.json({
          success: true,
          skipped: true,
          message:
            "Santri belum memiliki riwayat pada Duf'ah aktif (mis. pendaftaran Duf'ah mendatang); sinkronisasi ke SIAKAD dilewati.",
          santriId: santri.nis,
        });
      }

      let sakanName = targetRiwayat?.lemari?.kamar?.sakan?.nama;
      let kamarName = targetRiwayat?.lemari?.kamar?.nama;
      let nomorLemari = targetRiwayat?.lemari?.nomor;
      let dufahNama = targetRiwayat?.dufah?.nama;

      if (!sakanName) {
        // Fallback ASSIGNED lama
        const oldAssigned = santri.riwayat?.find((r: any) => r.status === "ASSIGNED" && r.id !== targetRiwayat?.id);
        if (oldAssigned) {
          sakanName = oldAssigned.lemari?.kamar?.sakan?.nama;
          kamarName = oldAssigned.lemari?.kamar?.nama;
          nomorLemari = oldAssigned.lemari?.nomor;
          dufahNama = oldAssigned.dufah?.nama;
        }
      }

      sakanName = sakanName ?? "-";
      kamarName = kamarName ?? "-";
      nomorLemari = nomorLemari ?? "-";
      dufahNama = dufahNama ?? "-";

      const now = new Date();
      const isActive = santri.isAktif ?? false;

      // Ensure dufah exist locally if possible
      if (dufahNama !== "-") {
        const d = await prisma.dufah.findUnique({ where: { nama: dufahNama } });
        if (!d) {
          await prisma.dufah.create({ data: { nama: dufahNama } }).catch(() => { });
        }
      }

      // Fetch programAktif + siakadProgramNama dari PPDB dengan helper mapping tunggal
      let mappedProgId: string | null = null;
      let ppdbProgramDurasi: number | null = null;
      let allProgsCache: Array<{ id: string; nama_indo: string; kategori: string }> | null = null;
      try {
        const PPDB_BASE_URL = process.env.PPDB_BASE_URL || 'https://ppdb.markazarabiyah.site';
        const PPDB_SIAKAD_KEY = process.env.PPDB_SIAKAD_API_KEY || '';
        if (PPDB_SIAKAD_KEY && santri.nis) {
          const resProg = await fetch(`${PPDB_BASE_URL}/api/integrasi/siakad/status?nis=${santri.nis}`, {
            method: 'GET',
            headers: { 'x-api-key': PPDB_SIAKAD_KEY, 'Accept': 'application/json' },
          });
          if (resProg.ok) {
            const progData = await resProg.json();
            const progName = progData?.data?.programAktif;
            const siakadProgName = progData?.data?.siakadProgramNama;
            const kategoriProgram = progData?.data?.kategoriProgram;
            const rawDurasi = progData?.data?.programAktifDurasi;
            if (rawDurasi != null) {
              ppdbProgramDurasi = Math.max(1, Number(rawDurasi) || 1);
            }
            if (progName || siakadProgName || kategoriProgram) {
              allProgsCache = await prisma.program.findMany({
                select: { id: true, nama_indo: true, kategori: true },
              });
              let resolved = resolveProgramSiakad(
                buildProgramMaps(allProgsCache),
                progName,
                kategoriProgram,
                siakadProgName,
              );
              if (!resolved && (progName || siakadProgName)) {
                await syncProgramsFromPpdb();
                allProgsCache = await prisma.program.findMany({
                  select: { id: true, nama_indo: true, kategori: true },
                });
                resolved = resolveProgramSiakad(
                  buildProgramMaps(allProgsCache),
                  progName,
                  kategoriProgram,
                  siakadProgName,
                );
              }
              if (resolved) mappedProgId = resolved;
            }
          }
        }
      } catch {
        // ignore error
      }

      const upsertedSantri = await prisma.santriInternal.upsert({
        where: { id: santri.nis },
        create: {
          id: santri.nis,
          nama: santri.nama || "-",
          gender: santri.gender || "L",
          tempat_lahir: santri.tempatLahir ?? "",
          tanggal_lahir: santri.tanggalLahir ?? null,
          alamat: santri.detailAlamat ?? "",
          sakan: sakanName,
          kamar: kamarName,
          nomorLemari: nomorLemari,
          dufahNama: dufahNama,
          kategori: santri.kategori ?? "-",
          noWaSantri: santri.noWaSantri ?? "-",
          noWaWali: santri.noWaWali ?? null,
          kabupaten: santri.kabupaten ?? "-",
          bulanKe: targetRiwayat?.bulanKe ?? 0,
          isAktif: isActive,
          lastSyncedAt: now,
        },
        update: {
          nama: santri.nama || "-",
          gender: santri.gender || "L",
          tempat_lahir: santri.tempatLahir ?? "",
          tanggal_lahir: santri.tanggalLahir ?? null,
          alamat: santri.detailAlamat ?? "",
          sakan: sakanName,
          kamar: kamarName,
          nomorLemari: nomorLemari,
          dufahNama: dufahNama,
          kategori: santri.kategori ?? "-",
          noWaSantri: santri.noWaSantri ?? "-",
          noWaWali: santri.noWaWali ?? null,
          kabupaten: santri.kabupaten ?? "-",
          bulanKe: targetRiwayat?.bulanKe ?? 0,
          isAktif: isActive,
          lastSyncedAt: now,
        },
      });

      // Update / Create RiwayatSantri if aktif
      if (isActive && dufahNama !== "-" && sakanName !== "-") {
        const riwayat = await prisma.riwayatSantri.findFirst({
          where: { santriId: santri.nis, dufahNama: dufahNama }
        });

        const loadAkbarnasProgramIds = async () => {
          const progs =
            allProgsCache ||
            (await prisma.program.findMany({
              select: { id: true, nama_indo: true, kategori: true },
            }));
          return new Set(
            progs.filter((p) => isAkbarnasProgramName(p.nama_indo)).map((p) => p.id)
          );
        };

        if (!riwayat) {
          const [santriRiwayats, akbarnasProgramIds] = await Promise.all([
            prisma.riwayatSantri.findMany({
              where: { santriId: santri.nis },
              include: { program: true, kelas: true, dufah: { select: { akbarnasBulan: true } } },
            }),
            loadAkbarnasProgramIds(),
          ]);

          const carryOver = resolveAkbarnasCarryOver({
            previousRiwayats: santriRiwayats,
            targetDufahNama: dufahNama,
            mappedProgramId: mappedProgId,
            akbarnasProgramIds,
          });

          await prisma.riwayatSantri.create({
            data: {
              santriId: santri.nis,
              dufahNama: dufahNama,
              programId: carryOver ? carryOver.programId : mappedProgId,
              kelasId: carryOver ? carryOver.kelasId : null,
              ppdbProgramDurasi: ppdbProgramDurasi,
              is_tasmi: false,
              status_kelulusan: "TIDAK_LULUS"
            }
          });
        } else {
          const dataToUpdate: {
            programId?: string;
            kelasId?: string | null;
            ppdbProgramDurasi?: number;
          } = {};

          if (mappedProgId && !riwayat.programId) {
            const [santriRiwayats, akbarnasProgramIds] = await Promise.all([
              prisma.riwayatSantri.findMany({
                where: { santriId: santri.nis },
                include: { program: true, kelas: true, dufah: { select: { akbarnasBulan: true } } },
              }),
              loadAkbarnasProgramIds(),
            ]);
            const carryOver = resolveAkbarnasCarryOver({
              previousRiwayats: santriRiwayats,
              targetDufahNama: dufahNama,
              mappedProgramId: mappedProgId,
              akbarnasProgramIds,
            });
            if (carryOver) {
              dataToUpdate.programId = carryOver.programId;
              if (!riwayat.kelasId) dataToUpdate.kelasId = carryOver.kelasId;
            } else {
              dataToUpdate.programId = mappedProgId;
            }
          }
          if (ppdbProgramDurasi != null && riwayat.ppdbProgramDurasi == null) {
            dataToUpdate.ppdbProgramDurasi = ppdbProgramDurasi;
          }

          if (Object.keys(dataToUpdate).length > 0) {
            await prisma.riwayatSantri.update({
              where: { id: riwayat.id },
              data: dataToUpdate,
            });
          }
        }
      }

      return NextResponse.json({
        success: true,
        message: "Data santri berhasil diperbarui.",
        santriId: upsertedSantri.id
      });
    }

    return NextResponse.json({ error: "Format webhook tidak dikenali." }, { status: 400 });

  } catch (error: any) {
    console.error("PPDB Webhook error:", error);
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}
