"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Calculator,
  CheckCircle2,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  createEstimationAction,
  deleteEstimationAction,
  markEstimationPaidAction,
} from "@/lib/actions";
import { parseEstimationDeterministic } from "@/lib/parser/deterministic";
import { cn, formatDate, formatMoney, getCategoryStyle } from "@/lib/utils";
import type { Account, CostEstimation } from "@/types/database";

interface EstimationsClientProps {
  accounts: Account[];
  estimations: CostEstimation[];
  usdToBdtRate: number;
  totalCurrentBalance: number;
  totalPlannedCosts: number;
  projectedBalance: number;
}

export function EstimationsClient({
  accounts,
  estimations,
  usdToBdtRate,
  totalCurrentBalance,
  totalPlannedCosts,
  projectedBalance,
}: EstimationsClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [input, setInput] = useState("");
  const [payingItem, setPayingItem] = useState<CostEstimation | null>(null);
  const [payAccountId, setPayAccountId] = useState(accounts[0]?.id ?? "");

  const parsed = useMemo(() => {
    if (!input.trim()) return null;
    return parseEstimationDeterministic(input, accounts, usdToBdtRate);
  }, [input, accounts, usdToBdtRate]);

  const consumptionPct =
    totalCurrentBalance > 0
      ? Math.min(100, Math.round((totalPlannedCosts / totalCurrentBalance) * 100))
      : totalPlannedCosts > 0
      ? 100
      : 0;

  function handleQuickAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!parsed || !parsed.amount) {
      toast.error('Include an amount — e.g. "Buy trimmer for 2000 taka"');
      return;
    }

    startTransition(async () => {
      const res = await createEstimationAction({
        accountId: parsed.accountId,
        amount: parsed.amount!,
        category: parsed.category,
        description: parsed.description,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setInput("");
      toast.success(res.message ?? "Planned cost added.");
      router.refresh();
    });
  }

  function handleDelete(id: string) {
    startTransition(async () => {
      const res = await deleteEstimationAction(id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Removed.");
      router.refresh();
    });
  }

  function handleConfirmPay(e: React.FormEvent) {
    e.preventDefault();
    if (!payingItem || !payAccountId) return;
    startTransition(async () => {
      const res = await markEstimationPaidAction(payingItem.id, payAccountId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setPayingItem(null);
      toast.success(res.message ?? "Paid and logged!");
      router.refresh();
    });
  }

  const plannedItems = estimations.filter((e) => e.status === "planned");
  const paidItems = estimations.filter((e) => e.status === "paid");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Planned Costs & Estimations
        </h1>
        <p className="text-sm text-slate-500">
          Forecast upcoming purchases and convert them into real transactions in
          one click
        </p>
      </div>

      {/* Balance Impact Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Current Total Balance
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {formatMoney(totalCurrentBalance)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Total Planned Costs
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-600">
            {formatMoney(totalPlannedCosts)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {plannedItems.length} upcoming item
            {plannedItems.length === 1 ? "" : "s"}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Projected Safe Balance
          </div>
          <div
            className={cn(
              "mt-2 text-2xl font-bold",
              projectedBalance >= 0 ? "text-emerald-700" : "text-rose-600"
            )}
          >
            {formatMoney(projectedBalance)}
          </div>
          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className={cn(
                "h-full rounded-full transition-all",
                consumptionPct >= 85
                  ? "bg-rose-500"
                  : consumptionPct >= 50
                  ? "bg-amber-500"
                  : "bg-indigo-600"
              )}
              style={{ width: `${consumptionPct}%` }}
            />
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {consumptionPct}% of current net worth committed
          </div>
        </div>
      </div>

      {/* Natural Language Quick-Add */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600 border border-amber-100">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Add Planned Expense
            </h2>
            <p className="text-xs text-slate-500">
              e.g. &ldquo;I will buy a trimmer for 2000 taka&rdquo; or &ldquo;Steam
              gift card 2400 from Upay Card&rdquo;
            </p>
          </div>
        </div>

        <form
          onSubmit={handleQuickAdd}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Describe what you plan to spend and how much..."
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
          <button
            type="submit"
            disabled={!parsed?.amount || isPending}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            {isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            Add Plan
          </button>
        </form>

        {parsed && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs flex flex-wrap items-center gap-2">
            <span className="font-bold text-slate-900">
              {parsed.amount ? formatMoney(parsed.amount) : "Amount not detected"}
            </span>
            <span className="text-slate-300">·</span>
            <span className="text-slate-600">
              Target: <strong>{parsed.accountName ?? "Overall (Any Wallet)"}</strong>
            </span>
            <span className="text-slate-300">·</span>
            <span
              className={cn(
                "rounded-md border px-1.5 py-0.5 text-[11px] font-semibold",
                getCategoryStyle(parsed.category)
              )}
            >
              {parsed.category}
            </span>
          </div>
        )}
      </div>

      {/* Upcoming Planned Items */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-amber-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Upcoming Costs ({plannedItems.length})
            </h2>
          </div>
        </div>

        {plannedItems.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            No upcoming costs planned. Your full balance is uncommitted!
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {plannedItems.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-slate-50/70"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-900">
                    {item.description}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-500">
                    <span className="font-medium text-slate-700">
                      {item.account?.name ?? "Overall / Any Wallet"}
                    </span>
                    <span
                      className={cn(
                        "rounded-md border px-1.5 text-[10px] font-semibold",
                        getCategoryStyle(item.category)
                      )}
                    >
                      {item.category}
                    </span>
                    <span className="text-slate-400">
                      Added {formatDate(item.created_at)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-base font-bold text-slate-900 tabular-nums">
                    {formatMoney(item.amount)}
                  </div>

                  {accounts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayingItem(item);
                        setPayAccountId(item.account_id || accounts[0].id);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Mark Paid
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    disabled={isPending}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Completed / Paid History */}
      {paidItems.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 text-xs font-bold uppercase tracking-wider text-slate-400">
            Completed ({paidItems.length})
          </div>
          <div className="divide-y divide-slate-100">
            {paidItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 px-5 py-3 text-slate-400"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span className="truncate text-sm line-through">
                    {item.description}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-sm font-semibold">
                    {formatMoney(item.amount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="rounded-lg p-1 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Mark as Paid Modal */}
      {payingItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPayingItem(null);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4 animate-fade-in">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Convert to Paid Expense
              </h3>
              <button
                type="button"
                onClick={() => setPayingItem(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              This will deduct{" "}
              <strong className="text-slate-900">
                {formatMoney(payingItem.amount)}
              </strong>{" "}
              for &ldquo;{payingItem.description}&rdquo; and record it as a real
              transaction.
            </p>
            <form onSubmit={handleConfirmPay} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Pay from Wallet
                </label>
                <select
                  value={payAccountId}
                  onChange={(e) => setPayAccountId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({formatMoney(a.balance)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPayingItem(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Confirm Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
