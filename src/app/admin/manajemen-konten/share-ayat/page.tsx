import { checkPermission, requirePermission } from "@/lib/permission";
import prisma from "@/lib/prisma";
import { ShareAyatClient } from "@/components/admin/share-ayat-client";

export const dynamic = "force-dynamic";

export default async function ShareAyatPage() {
  await requirePermission("konten_share_ayat");
  const canEdit = await checkPermission("konten_share_ayat_edit");

  const templates = await prisma.shareAyatTemplate.findMany({
    orderBy: [{ urutan: "asc" }, { createdAt: "desc" }],
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[var(--color-text)]">Desain Share Ayat</h1>
        <p className="text-sm text-[var(--color-text-muted)]">
          Unggah gambar background potrait ke Cloudinary dan atur font/warna untuk fitur Bagikan Ayat di aplikasi mobile.
        </p>
      </div>

      <ShareAyatClient initialData={templates} canEdit={canEdit} />
    </div>
  );
}
