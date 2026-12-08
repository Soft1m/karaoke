import { requireAdmin } from "@/lib/data/session";

// Every /admin route is server-gated here; RLS enforces the same rule in the database.
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return <>{children}</>;
}
