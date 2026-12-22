import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  Plus,
  TrendingDown,
  TrendingUp,
  Upload,
  Wallet,
} from "lucide-react";
import { getDashboardData } from "@/lib/data";
import { cn, formatDate, formatMoney, getCategoryStyle } from "@/lib/utils";
import { ACCOUNT_TYPE_META } from "@/types/database";
import { SmartEntryWidget } from "@/components/quick-entry/smart-entry-widget";
import { CashflowCharts } from "@/components/dashboard/cashflow-charts";

export default async function DashboardPage() {
  const data = await getDashboardData();
  if (!data) redirect("/login");

  const {
    profile,
    accounts,
    totalBalance,
    allTimeIncome,
    allTimeExpense,
    monthIncome,
    monthExpense,
    plannedTotal,
    categoryBreakdown,
    categoryScope,
    monthlyCashflow,
    recentTransactions,
  } = data;

  // First-time onboarding prompt if user has no accounts yet
  if (accounts.length === 0) {
    return (
      <div className="max-w-2xl mx-auto py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs space-y-5">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 border border-indigo-100">
            <Wallet className="h-7 w-7" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold text-slate-900">
              Welcome to InEx Tracker
            </h1>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Start fresh by creating your wallets in 20 seconds, or import your
              existing Laravel SQLite backup with 100% balance accuracy.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/onboarding"
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 transition-colors"
            >
              <Plus className="h-4 w-4" />
              Set Up Wallets
            </Link>
            <Link
              href="/settings#import"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <Upload className="h-4 w-4 text-indigo-600" />
              Import Legacy Backup
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const monthNet = monthIncome - monthExpense;
  const savingsRate =
    monthIncome > 0 ? Math.round((monthNet / monthIncome) * 100) : null;

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Financial Overview
          </h1>
          <p className="text-sm text-slate-500">
            Live balances across {accounts.length} wallets · 1 USD = ৳
            {profile.usd_to_bdt_rate.toFixed(2)}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/accounts"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            Manage Wallets
          </Link>
        </div>
      </div>

      {/* KPI Bento Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs relative overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-1 bg-indigo-600" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Total Net Worth
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold tracking-tight text-slate-900">
            {formatMoney(totalBalance)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            ≈ {formatMoney(totalBalance / profile.usd_to_bdt_rate, "USD")} USD
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs relative overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-1 bg-emerald-500" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              This Month Income
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <TrendingUp className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold tracking-tight text-emerald-700">
            {formatMoney(monthIncome)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            All-time true income: {formatMoney(allTimeIncome)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs relative overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-1 bg-rose-500" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              This Month Expense
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
              <TrendingDown className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold tracking-tight text-rose-600">
            {formatMoney(monthExpense)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            All-time true spending: {formatMoney(allTimeExpense)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs relative overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-1 bg-amber-500" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              This Month Net
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
              <CalendarClock className="h-4 w-4" />
            </span>
          </div>
          <div
            className={cn(
              "mt-3 text-2xl font-bold tracking-tight",
              monthNet >= 0 ? "text-emerald-700" : "text-rose-600"
            )}
          >
            {formatMoney(monthNet, "BDT", { signed: true })}
          </div>
          <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
            <span>
              {savingsRate !== null
                ? `Savings rate: ${savingsRate}%`
                : "No monthly income yet"}
            </span>
            {plannedTotal > 0 && (
              <Link
                href="/estimations"
                className="font-semibold text-amber-700 hover:underline"
              >
                {formatMoney(plannedTotal)} planned
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Inline Smart Quick-Entry Dock */}
      <SmartEntryWidget
        accounts={accounts}
        usdToBdtRate={profile.usd_to_bdt_rate}
      />

      {/* Charts Bento Row */}
      <CashflowCharts
        monthlyCashflow={monthlyCashflow}
        categoryBreakdown={categoryBreakdown}
        categoryScope={categoryScope}
      />

      {/* Wallets Grid */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Your Wallets</h2>
            <p className="text-xs text-slate-500">
              Click any wallet to inspect its dedicated ledger
            </p>
          </div>
          <Link
            href="/accounts"
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
          >
            All wallets <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {accounts.map((account) => {
            const isUsd = account.currency === "USD";
            const share =
              totalBalance > 0
                ? Math.min(100, Math.round((account.balance / totalBalance) * 100))
                : 0;
            const meta = ACCOUNT_TYPE_META[account.account_type] ?? {
              label: "Wallet",
              defaultColor: "#4f46e5",
            };

            return (
              <Link
                key={account.id}
                href={`/accounts/${account.id}`}
                className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-xs hover:border-indigo-300 hover:shadow-md transition-all relative overflow-hidden"
              >
                <div
                  className="absolute inset-x-0 top-0 h-1"
                  style={{ backgroundColor: account.color || meta.defaultColor }}
                />

                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900 group-hover:text-indigo-700 transition-colors">
                      {account.name}
                    </div>
                    <div className="text-[11px] font-medium text-slate-400">
                      {meta.label}
                    </div>
                  </div>
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                    {account.currency}
                  </span>
                </div>

                <div className="mt-4">
                  {isUsd ? (
                    <>
                      <div className="text-xl font-bold tracking-tight text-slate-900">
                        {formatMoney(
                          account.balance / profile.usd_to_bdt_rate,
                          "USD"
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        ≈ {formatMoney(account.balance)} BDT
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-xl font-bold tracking-tight text-slate-900">
                        {formatMoney(account.balance)}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Available balance
                      </div>
                    </>
                  )}
                </div>

                <div className="mt-4 space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Share of net worth</span>
                    <span className="font-semibold text-slate-600">{share}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${share}%`,
                        backgroundColor: account.color || meta.defaultColor,
                      }}
                    />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Recent Activity */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Recent Activity</h2>
            <p className="text-xs text-slate-500">
              Latest 10 transactions across your wallets
            </p>
          </div>
          <Link
            href="/transactions"
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
          >
            View full ledger <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {recentTransactions.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No transactions yet — try typing one in Quick Entry above!
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentTransactions.map((tx) => {
              const isIn = tx.direction === "in";
              const isTransfer = tx.kind === "transfer";
              return (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70 transition-colors"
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
                        {tx.note ||
                          (isTransfer
                            ? `Transfer ${isIn ? "from" : "to"} ${
                                tx.counterparty_account?.name ?? "wallet"
                              }`
                            : tx.category)}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-slate-500">
                        <span className="font-medium text-slate-700">
                          {tx.account?.name ?? "Wallet"}
                          {isTransfer && tx.counterparty_account && (
                            <span className="text-slate-400">
                              {isIn
                                ? ` ← ${tx.counterparty_account.name}`
                                : ` → ${tx.counterparty_account.name}`}
                            </span>
                          )}
                        </span>
                        <span
                          className={cn(
                            "rounded-md border px-1.5 py-0.2 text-[10px] font-semibold",
                            getCategoryStyle(tx.category)
                          )}
                        >
                          {tx.category}
                        </span>
                        <span className="text-slate-400">
                          {formatDate(tx.occurred_at)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div
                      className={cn(
                        "text-sm font-bold tabular-nums",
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
                    {tx.original_currency === "USD" && tx.original_amount && (
                      <div className="text-[11px] text-slate-400">
                        ${tx.original_amount.toFixed(2)} USD
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
