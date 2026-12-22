import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
} from "lucide-react";
import { getAccountDetailData } from "@/lib/data";
import {
  cn,
  formatDateTime,
  formatMoney,
  getCategoryStyle,
} from "@/lib/utils";
import { ACCOUNT_TYPE_META } from "@/types/database";

export default async function AccountDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const data = await getAccountDetailData(id);
  if (!data) redirect("/login");
  if (!data.account || !data.stats) notFound();

  const { account, profile, transactions, stats } = data;
  const isUsd = account.currency === "USD";
  const meta = ACCOUNT_TYPE_META[account.account_type] ?? {
    label: "Wallet",
    defaultColor: "#4f46e5",
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            href="/accounts"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-indigo-600"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Wallets
          </Link>
          <div className="flex items-center gap-2.5">
            <span
              className="h-3.5 w-3.5 rounded-full"
              style={{ backgroundColor: account.color || meta.defaultColor }}
            />
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {account.name}
            </h1>
            <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-600">
              {meta.label} · {account.currency}
            </span>
          </div>
        </div>

        <Link
          href={`/transactions?accountId=${account.id}`}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          Open Full Filter View
        </Link>
      </div>

      {/* Wallet KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Current Balance
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {isUsd
              ? formatMoney(account.balance / profile.usd_to_bdt_rate, "USD")
              : formatMoney(account.balance)}
          </div>
          {isUsd && (
            <div className="text-xs text-slate-500 mt-0.5">
              ≈ {formatMoney(account.balance)} BDT
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Total Inflow (last 100)
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-700">
            +{formatMoney(stats.totalIn)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Total Outflow (last 100)
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-600">
            -{formatMoney(stats.totalOut)}
          </div>
        </div>
      </div>

      {/* Wallet Ledger */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="text-sm font-bold text-slate-900">
            Activity History ({stats.txCount})
          </h2>
        </div>

        {transactions.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            No transactions recorded in {account.name} yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {transactions.map((tx) => {
              const isIn = tx.direction === "in";
              const isTransfer = tx.kind === "transfer";
              return (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={cn(
                        "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border",
                        isTransfer
                          ? "bg-indigo-50 text-indigo-600 border-indigo-100"
                          : isIn
                          ? "bg-emerald-50 text-emerald-600 border-emerald-100"
                          : "bg-rose-50 text-rose-600 border-rose-100"
                      )}
                    >
                      {isTransfer ? (
                        <ArrowLeftRight className="h-4 w-4" />
                      ) : isIn ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-slate-900">
                        {tx.note || tx.category}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-500">
                        <span
                          className={cn(
                            "rounded-md border px-1.5 text-[10px] font-semibold",
                            getCategoryStyle(tx.category)
                          )}
                        >
                          {tx.category}
                        </span>
                        <span>{formatDateTime(tx.occurred_at)}</span>
                      </div>
                    </div>
                  </div>

                  <div
                    className={cn(
                      "text-sm font-bold tabular-nums shrink-0",
                      isTransfer
                        ? "text-indigo-700"
                        : isIn
                        ? "text-emerald-700"
                        : "text-rose-600"
                    )}
                  >
                    {isIn ? "+" : "-"}
                    {formatMoney(tx.amount)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
