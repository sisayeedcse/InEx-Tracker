import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getWorkspaceContext } from "@/lib/data";
import { AccountsClient } from "@/components/accounts/accounts-client";

export const metadata: Metadata = {
  title: "Wallets",
};

export default async function AccountsPage() {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/login");

  return <AccountsClient accounts={ctx.accounts} profile={ctx.profile} />;
}
