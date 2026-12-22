import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getWorkspaceContext } from "@/lib/data";
import { SettingsClient } from "@/components/settings/settings-client";

export const metadata: Metadata = {
  title: "Settings",
};

export default async function SettingsPage() {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/login");

  return (
    <SettingsClient
      user={ctx.user}
      profile={ctx.profile}
      accountCount={ctx.accounts.length}
    />
  );
}
