-- Additive SQL for Roadshow Markaz Arabiyah (/roadshow)
-- Safe to run repeatedly on local & production PostgreSQL (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS "RoadshowEvent" (
  "id" TEXT NOT NULL,
  "nama" TEXT NOT NULL,
  "lembagaMitra" TEXT NOT NULL,
  "kota" TEXT,
  "tanggalMulai" DATE,
  "tanggalSelesai" DATE,
  "jumlahUsbu" INTEGER NOT NULL DEFAULT 2,
  "status" TEXT NOT NULL DEFAULT 'AKTIF',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RoadshowEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "RoadshowEvent_status_idx" ON "RoadshowEvent"("status");

CREATE TABLE IF NOT EXISTS "RoadshowProgram" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "namaIndo" TEXT NOT NULL,
  "namaArab" TEXT NOT NULL,
  "kkm" DOUBLE PRECISION NOT NULL DEFAULT 60,
  "urutan" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RoadshowProgram_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RoadshowProgram_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "RoadshowEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "RoadshowProgram_eventId_idx" ON "RoadshowProgram"("eventId");

CREATE TABLE IF NOT EXISTS "RoadshowMapel" (
  "id" TEXT NOT NULL,
  "programId" TEXT NOT NULL,
  "namaIndo" TEXT NOT NULL,
  "namaArab" TEXT NOT NULL,
  "urutan" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RoadshowMapel_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RoadshowMapel_programId_fkey" FOREIGN KEY ("programId") REFERENCES "RoadshowProgram"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "RoadshowMapel_programId_idx" ON "RoadshowMapel"("programId");

CREATE TABLE IF NOT EXISTS "RoadshowKelas" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "programId" TEXT NOT NULL,
  "nama" TEXT NOT NULL,
  "waliKelas" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RoadshowKelas_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RoadshowKelas_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "RoadshowEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RoadshowKelas_programId_fkey" FOREIGN KEY ("programId") REFERENCES "RoadshowProgram"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "RoadshowKelas_eventId_idx" ON "RoadshowKelas"("eventId");
CREATE INDEX IF NOT EXISTS "RoadshowKelas_programId_idx" ON "RoadshowKelas"("programId");

CREATE TABLE IF NOT EXISTS "RoadshowSantri" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "kelasId" TEXT,
  "nama" TEXT NOT NULL,
  "namaArab" TEXT,
  "gender" TEXT NOT NULL DEFAULT 'BANIN',
  "tempatLahir" TEXT,
  "tanggalLahir" TEXT,
  "alamat" TEXT,
  "noSyahadah" TEXT,
  "statusSyahadah" TEXT NOT NULL DEFAULT 'LULUS',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RoadshowSantri_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RoadshowSantri_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "RoadshowEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RoadshowSantri_kelasId_fkey" FOREIGN KEY ("kelasId") REFERENCES "RoadshowKelas"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "RoadshowSantri_eventId_idx" ON "RoadshowSantri"("eventId");
CREATE INDEX IF NOT EXISTS "RoadshowSantri_kelasId_idx" ON "RoadshowSantri"("kelasId");

CREATE TABLE IF NOT EXISTS "RoadshowSesi" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "nomorSesi" INTEGER NOT NULL,
  "nama" TEXT NOT NULL,
  "jamMulai" TEXT NOT NULL,
  "jamSelesai" TEXT NOT NULL,
  CONSTRAINT "RoadshowSesi_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RoadshowSesi_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "RoadshowEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "RoadshowSesi_eventId_nomorSesi_key" ON "RoadshowSesi"("eventId", "nomorSesi");
CREATE INDEX IF NOT EXISTS "RoadshowSesi_eventId_idx" ON "RoadshowSesi"("eventId");

CREATE TABLE IF NOT EXISTS "RoadshowPengajar" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "userId" TEXT,
  "nama" TEXT NOT NULL,
  "noHp" TEXT,
  "keterangan" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RoadshowPengajar_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RoadshowPengajar_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "RoadshowEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "RoadshowPengajar_eventId_idx" ON "RoadshowPengajar"("eventId");
CREATE INDEX IF NOT EXISTS "RoadshowPengajar_userId_idx" ON "RoadshowPengajar"("userId");

CREATE TABLE IF NOT EXISTS "RoadshowJadwal" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "kelasId" TEXT NOT NULL,
  "hari" TEXT NOT NULL,
  "sesiId" TEXT NOT NULL,
  "mapelId" TEXT,
  "pengajarId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RoadshowJadwal_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RoadshowJadwal_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "RoadshowEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RoadshowJadwal_kelasId_fkey" FOREIGN KEY ("kelasId") REFERENCES "RoadshowKelas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RoadshowJadwal_sesiId_fkey" FOREIGN KEY ("sesiId") REFERENCES "RoadshowSesi"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RoadshowJadwal_mapelId_fkey" FOREIGN KEY ("mapelId") REFERENCES "RoadshowMapel"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "RoadshowJadwal_pengajarId_fkey" FOREIGN KEY ("pengajarId") REFERENCES "RoadshowPengajar"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "RoadshowJadwal_kelasId_hari_sesiId_pengajarId_key" ON "RoadshowJadwal"("kelasId", "hari", "sesiId", "pengajarId");
CREATE INDEX IF NOT EXISTS "RoadshowJadwal_eventId_idx" ON "RoadshowJadwal"("eventId");
CREATE INDEX IF NOT EXISTS "RoadshowJadwal_kelasId_idx" ON "RoadshowJadwal"("kelasId");
CREATE INDEX IF NOT EXISTS "RoadshowJadwal_pengajarId_idx" ON "RoadshowJadwal"("pengajarId");

CREATE TABLE IF NOT EXISTS "RoadshowAbsenSesi" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "kelasId" TEXT NOT NULL,
  "sesiId" TEXT NOT NULL,
  "tanggal" TEXT NOT NULL,
  "catatan" TEXT,
  "updatedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RoadshowAbsenSesi_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RoadshowAbsenSesi_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "RoadshowEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RoadshowAbsenSesi_kelasId_fkey" FOREIGN KEY ("kelasId") REFERENCES "RoadshowKelas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RoadshowAbsenSesi_sesiId_fkey" FOREIGN KEY ("sesiId") REFERENCES "RoadshowSesi"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "RoadshowAbsenSesi_kelasId_sesiId_tanggal_key" ON "RoadshowAbsenSesi"("kelasId", "sesiId", "tanggal");
CREATE INDEX IF NOT EXISTS "RoadshowAbsenSesi_eventId_idx" ON "RoadshowAbsenSesi"("eventId");
CREATE INDEX IF NOT EXISTS "RoadshowAbsenSesi_tanggal_idx" ON "RoadshowAbsenSesi"("tanggal");

CREATE TABLE IF NOT EXISTS "RoadshowAbsenSantri" (
  "id" TEXT NOT NULL,
  "absenSesiId" TEXT NOT NULL,
  "santriId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'HADIR',
  "keterangan" TEXT,
  CONSTRAINT "RoadshowAbsenSantri_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RoadshowAbsenSantri_absenSesiId_fkey" FOREIGN KEY ("absenSesiId") REFERENCES "RoadshowAbsenSesi"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RoadshowAbsenSantri_santriId_fkey" FOREIGN KEY ("santriId") REFERENCES "RoadshowSantri"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "RoadshowAbsenSantri_absenSesiId_santriId_key" ON "RoadshowAbsenSantri"("absenSesiId", "santriId");
CREATE INDEX IF NOT EXISTS "RoadshowAbsenSantri_santriId_idx" ON "RoadshowAbsenSantri"("santriId");

CREATE TABLE IF NOT EXISTS "RoadshowAbsenPengajar" (
  "id" TEXT NOT NULL,
  "absenSesiId" TEXT NOT NULL,
  "pengajarId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'HADIR',
  "penggantiNama" TEXT,
  "keterangan" TEXT,
  CONSTRAINT "RoadshowAbsenPengajar_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RoadshowAbsenPengajar_absenSesiId_fkey" FOREIGN KEY ("absenSesiId") REFERENCES "RoadshowAbsenSesi"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RoadshowAbsenPengajar_pengajarId_fkey" FOREIGN KEY ("pengajarId") REFERENCES "RoadshowPengajar"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "RoadshowAbsenPengajar_absenSesiId_pengajarId_key" ON "RoadshowAbsenPengajar"("absenSesiId", "pengajarId");
CREATE INDEX IF NOT EXISTS "RoadshowAbsenPengajar_pengajarId_idx" ON "RoadshowAbsenPengajar"("pengajarId");

CREATE TABLE IF NOT EXISTS "RoadshowNilai" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "santriId" TEXT NOT NULL,
  "mapelId" TEXT NOT NULL,
  "usbu" INTEGER NOT NULL,
  "skor" DOUBLE PRECISION NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RoadshowNilai_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RoadshowNilai_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "RoadshowEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RoadshowNilai_santriId_fkey" FOREIGN KEY ("santriId") REFERENCES "RoadshowSantri"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RoadshowNilai_mapelId_fkey" FOREIGN KEY ("mapelId") REFERENCES "RoadshowMapel"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "RoadshowNilai_santriId_mapelId_usbu_key" ON "RoadshowNilai"("santriId", "mapelId", "usbu");
CREATE INDEX IF NOT EXISTS "RoadshowNilai_eventId_idx" ON "RoadshowNilai"("eventId");
CREATE INDEX IF NOT EXISTS "RoadshowNilai_santriId_idx" ON "RoadshowNilai"("santriId");
CREATE INDEX IF NOT EXISTS "RoadshowNilai_mapelId_idx" ON "RoadshowNilai"("mapelId");

CREATE TABLE IF NOT EXISTS "RoadshowSyahadahConfig" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "tglCetakIndo" TEXT NOT NULL DEFAULT '',
  "tglCetakArab" TEXT NOT NULL DEFAULT '',
  "tglMulaiIndo" TEXT,
  "tglMulaiArab" TEXT,
  "tglSelesaiIndo" TEXT,
  "tglSelesaiArab" TEXT,
  "namaMudirIndo" TEXT NOT NULL DEFAULT '',
  "namaMudirArab" TEXT NOT NULL DEFAULT '',
  "jabatanMudirIndo" TEXT NOT NULL DEFAULT 'Direktur Markaz Arabiyah',
  "jabatanMudirArab" TEXT NOT NULL DEFAULT 'مدير مركز العربية',
  "teksKegiatanArab" TEXT,
  "ttdUrl" TEXT,
  "bgUrl" TEXT,
  "layoutData" JSONB,
  "musyarokahLayoutData" JSONB,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RoadshowSyahadahConfig_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RoadshowSyahadahConfig_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "RoadshowEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "RoadshowSyahadahConfig_eventId_key" ON "RoadshowSyahadahConfig"("eventId");

CREATE TABLE IF NOT EXISTS "RoadshowSyahadahLayoutOverride" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "programId" TEXT,
  "santriId" TEXT,
  "layoutData" JSONB NOT NULL,
  "musyarokahLayoutData" JSONB,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RoadshowSyahadahLayoutOverride_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RoadshowSyahadahLayoutOverride_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "RoadshowEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RoadshowSyahadahLayoutOverride_programId_fkey" FOREIGN KEY ("programId") REFERENCES "RoadshowProgram"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RoadshowSyahadahLayoutOverride_santriId_fkey" FOREIGN KEY ("santriId") REFERENCES "RoadshowSantri"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "RoadshowSyahadahLayoutOverride_programId_key" ON "RoadshowSyahadahLayoutOverride"("programId");
CREATE UNIQUE INDEX IF NOT EXISTS "RoadshowSyahadahLayoutOverride_santriId_key" ON "RoadshowSyahadahLayoutOverride"("santriId");
CREATE INDEX IF NOT EXISTS "RoadshowSyahadahLayoutOverride_eventId_idx" ON "RoadshowSyahadahLayoutOverride"("eventId");

-- Penyesuaian Tahap 2: Nilai Harian Ashfudzihni + Redaksi Syahadah Roadshow
CREATE TABLE IF NOT EXISTS "RoadshowAshfudzihni" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "santriId" TEXT NOT NULL,
  "tanggal" TEXT NOT NULL,
  "skor" DOUBLE PRECISION NOT NULL,
  "catatan" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RoadshowAshfudzihni_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RoadshowAshfudzihni_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "RoadshowEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RoadshowAshfudzihni_santriId_fkey" FOREIGN KEY ("santriId") REFERENCES "RoadshowSantri"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "RoadshowAshfudzihni_santriId_tanggal_key" ON "RoadshowAshfudzihni"("santriId", "tanggal");
CREATE INDEX IF NOT EXISTS "RoadshowAshfudzihni_eventId_idx" ON "RoadshowAshfudzihni"("eventId");
CREATE INDEX IF NOT EXISTS "RoadshowAshfudzihni_tanggal_idx" ON "RoadshowAshfudzihni"("tanggal");

ALTER TABLE "RoadshowSyahadahConfig" ADD COLUMN IF NOT EXISTS "paragrafPembukaArab" TEXT;
ALTER TABLE "RoadshowSyahadahConfig" ADD COLUMN IF NOT EXISTS "teksPengantarKegiatanArab" TEXT;
ALTER TABLE "RoadshowSyahadahConfig" ADD COLUMN IF NOT EXISTS "teksPeriodeArab" TEXT;
ALTER TABLE "RoadshowSyahadahConfig" ADD COLUMN IF NOT EXISTS "doaPenutupArab" TEXT;


-- Penyesuaian Tahap 3: Mapel per Sesi + Nilai Harian Dinamis per Mapel (50% Harian + 50% Usbu'i)
ALTER TABLE "RoadshowMapel" ADD COLUMN IF NOT EXISTS "hasHarian" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "RoadshowNilaiHarian" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "santriId" TEXT NOT NULL,
  "mapelId" TEXT NOT NULL,
  "tanggal" TEXT NOT NULL,
  "skor" DOUBLE PRECISION NOT NULL,
  "catatan" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RoadshowNilaiHarian_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RoadshowNilaiHarian_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "RoadshowEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RoadshowNilaiHarian_santriId_fkey" FOREIGN KEY ("santriId") REFERENCES "RoadshowSantri"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RoadshowNilaiHarian_mapelId_fkey" FOREIGN KEY ("mapelId") REFERENCES "RoadshowMapel"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "RoadshowNilaiHarian_santriId_mapelId_tanggal_key" ON "RoadshowNilaiHarian"("santriId", "mapelId", "tanggal");
CREATE INDEX IF NOT EXISTS "RoadshowNilaiHarian_eventId_mapelId_tanggal_idx" ON "RoadshowNilaiHarian"("eventId", "mapelId", "tanggal");
CREATE INDEX IF NOT EXISTS "RoadshowNilaiHarian_santriId_mapelId_idx" ON "RoadshowNilaiHarian"("santriId", "mapelId");

CREATE TABLE IF NOT EXISTS "RoadshowKelasSesiMapel" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "kelasId" TEXT NOT NULL,
  "sesiId" TEXT NOT NULL,
  "mapelId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RoadshowKelasSesiMapel_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RoadshowKelasSesiMapel_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "RoadshowEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RoadshowKelasSesiMapel_kelasId_fkey" FOREIGN KEY ("kelasId") REFERENCES "RoadshowKelas"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RoadshowKelasSesiMapel_sesiId_fkey" FOREIGN KEY ("sesiId") REFERENCES "RoadshowSesi"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RoadshowKelasSesiMapel_mapelId_fkey" FOREIGN KEY ("mapelId") REFERENCES "RoadshowMapel"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "RoadshowKelasSesiMapel_kelasId_sesiId_key" ON "RoadshowKelasSesiMapel"("kelasId", "sesiId");
CREATE INDEX IF NOT EXISTS "RoadshowKelasSesiMapel_eventId_idx" ON "RoadshowKelasSesiMapel"("eventId");
