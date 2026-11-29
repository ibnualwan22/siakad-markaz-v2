import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";
import PembagianKelasTauziClient from "./client";

export const dynamic = "force-dynamic";

export default async function PembagianKelasTauziPage() {
  const session = await getSession();
  const [hasHasilEdit, hasAlokasi, hasRuangKelas] = await Promise.all([
    checkPermission("tauzi_hasil_edit"),
    checkPermission("alokasi_kelas"),
    checkPermission("ruang_kelas"),
  ]);

  const canExecute =
    session?.role === "ADMIN" || hasHasilEdit || hasAlokasi || hasRuangKelas;

  return <PembagianKelasTauziClient canExecute={canExecute} />;
}
