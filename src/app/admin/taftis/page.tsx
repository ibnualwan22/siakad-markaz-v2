import { Metadata } from "next";
import { getSession } from "@/lib/auth";
import { checkPermission } from "@/lib/permission";
import { redirect } from "next/navigation";
import TaftisClient from "./client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Taftis Atribut - Admin Panel",
};

export default async function TaftisPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const [hasView, hasEdit] = await Promise.all([
    checkPermission("taftis"),
    checkPermission("taftis_edit"),
  ]);

  if (session.role !== "ADMIN" && !hasView && !hasEdit) {
    redirect("/admin/dashboard?error=unauthorized");
  }

  const canEdit = session.role === "ADMIN" || hasEdit;
  return <TaftisClient canEdit={canEdit} />;
}
