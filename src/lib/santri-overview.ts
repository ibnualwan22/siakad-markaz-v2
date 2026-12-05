import { getSantriMenu } from "@/lib/santri-menu";
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { calcMapelNilaiAkhir, calcMapelNilaiAkhirUsbuain2, calcAkumulatif, calcAkbarnasGabungan, calcAkbarnasMapelAverage, applyNilaiTambahan } from '@/lib/grade-calculator';
import { getPredikat } from '@/lib/formatters';
import { calculateStatus } from '@/lib/kelulusan';
import { slugifyProgram, OFFLINE_PROGRAM_KEY_PREFIX } from "@/lib/syahadah-offline";

const programInclude = {
  programMapels: {
    include: { mapel: true },
    orderBy: { urutan: 'asc' as const },
  },
};

function hitungRekap(records: { status: string }[]) {
  return {
    hadir: records.filter((r) => r.status === 'HADIR').length,
    izin: records.filter((r) => r.status === 'IZIN').length,
    sakit: records.filter((r) => r.status === 'SAKIT').length,
    alpha: records.filter((r) => r.status === 'ALPHA').length,
    total: records.length,
  };
}

// Ubudiyah punya status sendiri (bukan HADIR/IZIN/SAKIT/ALPHA):
// tepat waktu = TEPAT_WAKTU (salat) + HADIR (halaqoh),
// masbuq = MASBUQ_1..4, ghoib = GHOIB + TIDAK_HADIR (halaqoh).
function hitungRekapUbudiyah(records: { status: string }[]) {
  return {
    tepatWaktu: records.filter(
      (r) => r.status === 'TEPAT_WAKTU' || r.status === 'HADIR'
    ).length,
    masbuq: records.filter((r) => r.status.startsWith('MASBUQ_')).length,
    ghoib: records.filter(
      (r) => r.status === 'GHOIB' || r.status === 'TIDAK_HADIR'
    ).length,
    total: records.length,
  };
}

export async function getSantriOverview(santriId:string) {
  try {
    const santri = await prisma.santriInternal.findUnique({
      where: { id: santriId },
      include: {
        riwayatRecords: {
          orderBy: { dufahNama: 'desc' },
          include: {
            program: { include: programInclude },
            kelas: true,
            dufah: true,
            nilaiList: { include: { mapel: true } },
            riwayatUsbuList: { orderBy: { usbu: 'asc' } },
            absenKelasList: { orderBy: { tanggal: 'desc' } },
            absenSakanList: { orderBy: { tanggal: 'desc' } },
            absenKegiatanList: {
              include: { kategori: true },
              orderBy: { tanggal: 'desc' },
            },
            perizinanList: { orderBy: { createdAt: 'desc' } },
          },
        },
        absenTabirotList: {
          include: { kelompok: true },
          orderBy: { tanggal: 'desc' },
        },
      },
    });

    if (!santri) {
      return NextResponse.json({ error: 'Data santri tidak ditemukan' }, { status: 404 });
    }

    // UbudiyahHadir tidak punya relasi di schema (tanpa back-relation),
    // jadi diambil terpisah lalu dikelompokkan per riwayatId.
    const riwayatIds = santri.riwayatRecords.map((r) => r.id);
    const ubudiyahRows =
      riwayatIds.length > 0
        ? await prisma.ubudiyahHadir.findMany({
            where: { riwayatId: { in: riwayatIds } },
            orderBy: { tanggal: 'desc' },
          })
        : [];
    const ubudiyahByRiwayat = new Map<string, typeof ubudiyahRows>();
    for (const row of ubudiyahRows) {
      const list = ubudiyahByRiwayat.get(row.riwayatId) ?? [];
      list.push(row);
      ubudiyahByRiwayat.set(row.riwayatId, list);
    }

    // Fix lexicographical sort issues (e.g. "Dufah 91" vs "Duf'ah 92") by sorting numerically
    santri.riwayatRecords.sort((a, b) => {
      const getNum = (name: string) => {
        const match = name.match(/\d+/);
        return match ? parseInt(match[0], 10) : 0;
      };
      return getNum(b.dufahNama) - getNum(a.dufahNama);
    });

    // Akbarnas: tiap bulan tampil dengan nilai aslinya masing-masing (tidak digabung
    // ke kartu). Transkrip gabungan (bulan 1 + bulan 2) dihitung terpisah dan
    // dilampirkan pada riwayat bulan ke-2 sebagai transparansi.
    const getDufahNum = (name: string) => {
      const m = (name || '').match(/\d+/);
      return m ? parseInt(m[0], 10) : 0;
    };
    const akbarnasRecords = santri.riwayatRecords
      .filter((r: any) => r.program?.nama_indo?.toLowerCase().includes('akbarnas'))
      .sort((a: any, b: any) => getDufahNum(a.dufahNama) - getDufahNum(b.dufahNama));
    // Petakan riwayat bulan ke-2 -> transkrip gabungan (bulan 1 + bulan 2)
    const transkripGabunganMap = new Map<string, any>();
    for (let i = 1; i < akbarnasRecords.length; i++) {
      const prev = akbarnasRecords[i - 1];
      const curr = akbarnasRecords[i];
      const allNilai = [...(prev.nilaiList || []), ...(curr.nilaiList || [])];
      if (allNilai.length === 0) continue;
      const gabungan = calcAkbarnasGabungan(allNilai);
      const progMapels: any[] = curr.program?.programMapels || [];
      const rows = progMapels
        .map((pm: any) => {
          const avg = gabungan.get(pm.mapelId) ?? null;
          // Tambahan mengikuti halaman transkrip: pakai record bulan ke-2 (curr)
          // dulu, fallback bulan ke-1 (prev) — supaya angka gabungan portal sama
          // dengan transkrip admin.
          const currRec = (curr.nilaiList || []).find((n: any) => n.mapelId === pm.mapelId);
          const prevRec = (prev.nilaiList || []).find((n: any) => n.mapelId === pm.mapelId);
          const tambahan = (currRec && currRec.nilaiTambahan > 0 ? currRec.nilaiTambahan : (prevRec && prevRec.nilaiTambahan > 0 ? prevRec.nilaiTambahan : 0));
          const skor = avg !== null ? applyNilaiTambahan(avg, tambahan) : null;
          return {
            mapelId: pm.mapelId,
            namaIndo: pm.mapel?.nama_indo ?? '-',
            skor,
            predikat: skor !== null ? getPredikat(skor) : null,
            masukAkumulasi: pm.mapel?.masuk_akumulasi ?? true,
            bobot: pm.mapel?.bobot ?? 1,
          };
        })
        .filter((r: any) => r.skor !== null);
      const accRows = rows.filter((r: any) => r.masukAkumulasi);
      const avgGab = calcAkumulatif(accRows.map((r: any) => ({ score: r.skor, bobot: r.bobot })));
      transkripGabunganMap.set(curr.id, {
        dariDufah: prev.dufahNama,
        sampaiDufah: curr.dufahNama,
        nilaiRows: rows,
        average: Math.round(avgGab * 100) / 100,
        averagePredikat: getPredikat(Math.round(avgGab)),
      });
    }

    // Template syahadah offline yang aktif, per program (untuk tombol
    // "Unduh Syahadah Baru" di riwayat portal).
    const offlineTemplates = await prisma.templateCetak.findMany({
      where: { programKey: { startsWith: OFFLINE_PROGRAM_KEY_PREFIX }, isActive: true },
      select: { programKey: true },
    });
    const offlineSlugs = new Set(
      offlineTemplates.map((t) => t.programKey.slice(OFFLINE_PROGRAM_KEY_PREFIX.length)),
    );

    const riwayatResult = santri.riwayatRecords.map((riwayat) => {
      const program = riwayat.program;
      const isAkbarnas = program?.nama_indo.toLowerCase().includes('akbarnas') ?? false;
      const effectiveUsbuainMode = riwayat.jumlah_kolom_usbu ?? riwayat.kelas?.jumlah_kolom_usbu ?? 0;

      // Calculate nilai per mapel
      let nilaiRows: any[] = [];
      if (program) {
        const nilaiMap = new Map<string, any>();
        for (const n of riwayat.nilaiList) {
          nilaiMap.set(n.mapelId, n);
        }

        nilaiRows = program.programMapels.map((pm: any) => {
          const n = nilaiMap.get(pm.mapelId);
          let nilaiAkhir = n?.nilaiAkhir ?? null;

          // Calculate nilaiAkhir if not stored
          if (n && nilaiAkhir === null && !isAkbarnas) {
            if (pm.mapel.jumlah_tes === 3 && effectiveUsbuainMode === 2) {
              nilaiAkhir = calcMapelNilaiAkhirUsbuain2({ u1: n.nilaiUsbu1, u2: n.nilaiUsbu2 });
            } else if (pm.mapel.jumlah_tes === 3 && effectiveUsbuainMode === 1) {
              nilaiAkhir = n.nilaiNihai;
            } else {
              nilaiAkhir = calcMapelNilaiAkhir(
                { u1: n.nilaiUsbu1, u2: n.nilaiUsbu2, n: n.nilaiNihai },
                false
              );
            }
          }

          const tambahan = n?.nilaiTambahan ?? 0;
          const skor = nilaiAkhir !== null ? applyNilaiTambahan(nilaiAkhir, tambahan) : null;

          return {
            mapelId: pm.mapelId,
            namaIndo: pm.mapel.nama_indo,
            namaArab: pm.mapel.nama_arab,
            urutan: pm.urutan,
            jumlahTes: pm.mapel.jumlah_tes,
            nilaiUsbu1: n?.nilaiUsbu1 ?? null,
            nilaiUsbu2: n?.nilaiUsbu2 ?? null,
            nilaiNihai: n?.nilaiNihai ?? null,
            nilaiAkhir,
            nilaiTambahan: tambahan,
            skor,
            predikat: skor !== null ? getPredikat(skor) : null,
            masukAkumulasi: pm.mapel.masuk_akumulasi,
            tampilDiSyahadah: pm.mapel.tampil_di_syahadah,
            bobot: pm.mapel.bobot ?? 1,
          };
        });
      }

      // Calculate akumulatif
      const accRows = nilaiRows.filter((r: any) => r.skor !== null && r.masukAkumulasi);
      const average = calcAkumulatif(
        accRows.map((r: any) => ({ score: r.skor, bobot: r.bobot }))
      );
      const averagePredikat = getPredikat(Math.round(average));

      // Calculate status kelulusan
      const totalMapel = program?.programMapels.length ?? 0;
      const isHufadzProg = (program as any)?.kategori === "HUFADZ";
      const activeNilaiRows = nilaiRows.filter(
        (r: any) => r.masukAkumulasi !== false || r.tampilDiSyahadah !== false,
      );
      const requiredNilaiRows = activeNilaiRows.length > 0 ? activeNilaiRows : nilaiRows;
      const hasCompleteNilai = totalMapel > 0 && requiredNilaiRows.length > 0 &&
        requiredNilaiRows.every((r: any) => {
          if (r.jumlahTes === 1) return r.nilaiAkhir !== null;
          if (effectiveUsbuainMode === 1 && r.jumlahTes === 3) return r.nilaiNihai !== null;
          if (effectiveUsbuainMode === 2 && r.jumlahTes === 3) return r.nilaiUsbu1 !== null && r.nilaiUsbu2 !== null;
          return r.nilaiUsbu1 !== null && r.nilaiUsbu2 !== null && r.nilaiNihai !== null;
        });

      let status = hasCompleteNilai
        ? calculateStatus(
            { is_tasmi: isHufadzProg ? true : riwayat.is_tasmi },
            accRows.map((r: any) => ({ skor: r.skor })),
            program
          )
        : 'BELUM_LENGKAP';

      let canDownloadSyahadah = hasCompleteNilai && status !== 'TIDAK_LULUS';

      // Akbarnas: gerbang cetak + status dihitung dari nilai GABUNGAN (bulan 1 + 2),
      // bukan dari nilai bulan tunggal — satu bulan tidak pernah lengkap sendiri
      // karena kurikulum Akbarnas terbagi ke dua bulan.
      const gabunganEntry = isAkbarnas ? transkripGabunganMap.get(riwayat.id) : null;
      if (gabunganEntry) {
        const gabComplete = totalMapel > 0 && gabunganEntry.nilaiRows.length === totalMapel;
        const gabStatus = calculateStatus(
          { is_tasmi: riwayat.is_tasmi },
          gabunganEntry.nilaiRows.filter((r: any) => r.masukAkumulasi).map((r: any) => ({ skor: r.skor })),
          program
        );
        status = gabComplete ? gabStatus : 'BELUM_LENGKAP';
        canDownloadSyahadah = gabComplete && gabStatus !== 'TIDAK_LULUS';
      }

      return {
        id: riwayat.id,
        dufahNama: riwayat.dufahNama,
        dufahNamaArab: riwayat.dufah?.namaArab ?? null,
        programNama: program?.nama_indo ?? '-',
        programNamaArab: program?.nama_arab ?? '',
        programId: program?.id ?? null,
        programKategori: program?.kategori ?? 'REGULER',
        kelasNama: riwayat.kelas?.nama ?? '-',
        isTasmi: riwayat.is_tasmi,
        statusKelulusan: status,
        canDownloadSyahadah,
        canDownloadSyahadahOffline:
          canDownloadSyahadah && offlineSlugs.has(slugifyProgram(program?.nama_indo ?? "")),
        riwayatId: riwayat.id,
        usbuainMode: effectiveUsbuainMode,

        // Nilai
        nilaiRows,
        average: Math.round(average * 100) / 100,
        averagePredikat,

        // Transkrip gabungan Akbarnas (bulan 1 + bulan 2), hanya ada di bulan ke-2
        transkripGabungan: transkripGabunganMap.get(riwayat.id) ?? null,

        // Rekap absensi
        rekapAbsenKelas: hitungRekap(riwayat.absenKelasList),
        rekapAbsenSakan: hitungRekap(riwayat.absenSakanList),
        rekapAbsenKegiatan: hitungRekap(riwayat.absenKegiatanList),
        rekapAbsenTabirot: hitungRekap(santri.absenTabirotList),
        rekapAbsenUbudiyah: hitungRekapUbudiyah(
          ubudiyahByRiwayat.get(riwayat.id) ?? []
        ),

        // Detail absensi
        absenKelas: riwayat.absenKelasList.map((a) => ({
          tanggal: a.tanggal,
          sesi: a.sesi,
          status: a.status,
          keterangan: a.keterangan,
        })),
        absenSakan: riwayat.absenSakanList.map((a) => ({
          tanggal: a.tanggal,
          status: a.status,
          keterangan: a.keterangan,
        })),
        absenKegiatan: riwayat.absenKegiatanList.map((a) => ({
          tanggal: a.tanggal,
          status: a.status,
          namaKegiatan: a.kategori.nama,
          keterangan: a.keterangan,
        })),
        absenTabirot: santri.absenTabirotList.map((a) => ({
          tanggal: a.tanggal,
          status: a.status,
          namaKelompok: `${a.kelompok.tempat} (Bulan ke-${a.kelompok.bulanKe})`,
          keterangan: a.keterangan,
        })),
        absenUbudiyah: (ubudiyahByRiwayat.get(riwayat.id) ?? []).map((a) => ({
          tanggal: a.tanggal,
          kegiatan: a.kegiatan,
          status: a.status,
          keterangan: a.keterangan,
        })),

        // Rekap usbu
        rekapUsbu: riwayat.riwayatUsbuList.map((u) => ({
          usbu: u.usbu,
          hadir: u.totalHadir,
          izin: u.totalIzin,
          sakit: u.totalSakit,
          alpha: u.totalAlpha,
          rataRata: u.rataRataNilai,
        })),

        // Perizinan
        perizinan: riwayat.perizinanList.map((p) => ({
          id: p.id,
          nomorTasrih: p.nomorTasrih,
          grupTasrihId: p.grupTasrihId,
          selfieAt: p.selfieAt,
          tipeIzin: p.tipeIzin,
          alasan: p.alasan,
          tanggalMulai: p.tanggalMulai,
          tanggalSelesai: p.tanggalSelesai,
          statusIzin: p.statusIzin,
          tanggalKembali: p.tanggalKembali,
          statusAbsen: p.statusAbsen,
          createdAt: p.createdAt,
        })),
      };
    });

    const riwayatAktif = santri.riwayatRecords[0];
    const getUjianAktif = async () => {
      if (!riwayatAktif || !riwayatAktif.programId) return [];
      const paketAktif = await prisma.paketUjian.findMany({
        where: {
          programId: riwayatAktif.programId,
          sesiGlobal: { isActive: true }
        },
        include: {
          sesiList: {
            where: { riwayatId: riwayatAktif.id }
          },
          _count: { select: { soalPaketList: true } }
        }
      });
      return paketAktif.map((p: any) => ({
        id: p.id,
        nama: p.nama,
        usbuKe: p.usbuKe,
        status: p.sesiList.length > 0 ? p.sesiList[0].status : "BELUM_MULAI"
      })).filter((p: any) => p.status !== "SELESAI" && p.status !== "AUTO_SUBMIT");
    };

    const ujianAktif = await getUjianAktif();

    return NextResponse.json({
      success: true,
      menu: await getSantriMenu(santriId),
      ujianAktif,
      santri: {
        id: santri.id,
        nama: santri.nama,
        gender: santri.gender,
        sakan: santri.sakan,
        kamar: santri.kamar,
        nomorLemari: santri.nomorLemari,
        kategori: santri.kategori,
        isAktif: santri.isAktif,
        tempatLahir: santri.tempat_lahir,
        tanggalLahir: santri.tanggal_lahir,
        alamat: santri.alamat,
        bulanKe: santri.bulanKe,
      },
      riwayat: riwayatResult,
    });
  } catch (error) {
    console.error('Error fetching santri data:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan sistem' }, { status: 500 });
  }
}
