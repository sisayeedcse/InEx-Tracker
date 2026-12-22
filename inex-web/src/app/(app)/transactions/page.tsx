import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getTransactionsData } from "@/lib/data";
import { TransactionsClient } from "@/components/transactions/transactions-client";

export const metadata: Metadata = {
  title: "Transactions",
};

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const pick = (key: string) => {
    const val = sp[key];
    return Array.isArray(val) ? val[0] ?? "" : val ?? "";
  };

  const filters = {
    accountId: pick("accountId"),
    kind: pick("kind"),
    category: pick("category"),
    startDate: pick("startDate"),
    endDate: pick("endDate"),
    q: pick("q"),
    page: Number(pick("page") || "1") || 1,
  };

  const data = await getTransactionsData(filters);
  if (!data) redirect("/login");

  return (
    <TransactionsClient
      accounts={data.accounts}
      transactions={data.transactions}
      totalCount={data.totalCount}
      page={data.page}
      pageSize={data.pageSize}
      sumIncome={data.sumIncome}
      sumExpense={data.sumExpense}
      sumTransfer={data.sumTransfer}
      initialFilters={{
        accountId: filters.accountId,
        kind: filters.kind,
        category: filters.category,
        startDate: filters.startDate,
        endDate: filters.endDate,
        q: filters.q,
      }}
    />
  );
}
