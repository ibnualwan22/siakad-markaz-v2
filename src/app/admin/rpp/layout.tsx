import { requirePermission } from "@/lib/permission";

export default async function RppLayout({ children }: { children: React.ReactNode }) {
  await requirePermission("rpp");
  return <>{children}</>;
}
