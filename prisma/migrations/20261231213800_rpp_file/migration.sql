-- Peta file RPP Google Drive per program + mapel, dan bintang per pengguna.
CREATE TABLE "RppFile" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "mapelId" TEXT,
    "mapelLabel" TEXT NOT NULL DEFAULT '',
    "namaFile" TEXT NOT NULL,
    "driveFileId" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "catatan" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RppFile_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RppFile_driveFileId_key" ON "RppFile"("driveFileId");
CREATE INDEX "RppFile_programId_mapelId_idx" ON "RppFile"("programId", "mapelId");
ALTER TABLE "RppFile" ADD CONSTRAINT "RppFile_programId_fkey" FOREIGN KEY ("programId") REFERENCES "Program"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RppFile" ADD CONSTRAINT "RppFile_mapelId_fkey" FOREIGN KEY ("mapelId") REFERENCES "Mapel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "RppStar" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rppFileId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RppStar_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RppStar_userId_rppFileId_key" ON "RppStar"("userId", "rppFileId");
CREATE INDEX "RppStar_userId_idx" ON "RppStar"("userId");
ALTER TABLE "RppStar" ADD CONSTRAINT "RppStar_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RppStar" ADD CONSTRAINT "RppStar_rppFileId_fkey" FOREIGN KEY ("rppFileId") REFERENCES "RppFile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
