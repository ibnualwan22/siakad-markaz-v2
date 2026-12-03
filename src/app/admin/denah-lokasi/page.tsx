import { DenahLokasiClient } from "@/components/admin/denah-lokasi-client";
import { getSession } from "@/lib/auth";
import { checkPermission, hasAnyPermission } from "@/lib/permission";
import { redirect } from "next/navigation";

export const metadata = {
  title: "Admin - Denah Lokasi Sakan",
};

export default async function DenahLokasiAdminPage() {
  const session = await getSession();
  if (!session) {
    redirect("/admin/login");
  }

  const canView = await hasAnyPermission("denah_sakan", "denah_sakan_edit");
  if (!canView) {
    redirect("/admin/dashboard?error=unauthorized");
  }

  const canEdit3D = await checkPermission("denah_sakan_edit");

  return <DenahLokasiClient canEdit3D={canEdit3D} />;
}
