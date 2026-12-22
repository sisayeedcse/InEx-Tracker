import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/lib/data";
import { isSupabaseConfigured } from "@/lib/supabase/server";
import { AppShell } from "@/components/shell/app-shell";

export const dynamic = "force-dynamic";

export default async function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!isSupabaseConfigured()) {
    redirect("/setup");
  }

  const ctx = await getWorkspaceContext();
  if (!ctx) {
    redirect("/login");
  }

  return (
    <AppShell user={ctx.user} profile={ctx.profile} accounts={ctx.accounts}>
      {children}
    </AppShell>
  );
}
