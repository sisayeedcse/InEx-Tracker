"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Filter,
  Loader2,
  Pencil,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  deleteTransactionAction,
  updateTransactionAction,
} from "@/lib/actions";
import {
  cn,
  formatDateTime,
  formatMoney,
  getCategoryStyle,
  toDateInputValue,
} from "@/lib/utils";
import {
  DEFAULT_CATEGORIES,
  type Account,
  type TransactionWithAccounts,
} from "@/types/database";

interface TransactionsClientProps {
  accounts: Account[];
  transactions: TransactionWithAccounts[];
  totalCount: number;
  page: number;
  pageSize: number;
  sumIncome: number;
  sumExpense: number;
  sumTransfer: number;
  initialFilters: {
    accountId: string;
    kind: string;
    category: string;
    startDate: string;
    endDate: string;
    q: string;
  };
}

export function TransactionsClient({
  accounts,
  transactions,
  totalCount,
  page,
  pageSize,
  sumIncome,
  sumExpense,
  sumTransfer,
  initialFilters,
}: TransactionsClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [accountId, setAccountId] = useState(initialFilters.accountId);
  const [kind, setKind] = useState(initialFilters.kind);
  const [category, setCategory] = useState(initialFilters.category);
  const [startDate, setStartDate] = useState(initialFilters.startDate);
  const [endDate, setEndDate] = useState(initialFilters.endDate);
  const [q, setQ] = useState(initialFilters.q);

  // Edit modal state
  const [editingTx, setEditingTx] = useState<TransactionWithAccounts | null>(null);
  const [editAccountId, setEditAccountId] = useState("");
  const [editKind, setEditKind] = useState<"income" | "expense">("expense");
  const [editAmount, setEditAmount] = useState("");
  const [editCategory, setEditCategory] = useState("General");
  const [editNote, setEditNote] = useState("");
  const [editDate, setEditDate] = useState("");

  // Delete modal state
  const [deletingTx, setDeletingTx] = useState<TransactionWithAccounts | null>(null);

  function buildQueryString(overrides?: Record<string, string | number>) {
    const params = new URLSearchParams();
    const values: Record<string, string> = {
      accountId,
      kind,
      category,
      startDate,
      endDate,
      q,
      page: "1",
      ...Object.fromEntries(
        Object.entries(overrides ?? {}).map(([k, v]) => [k, String(v)])
      ),
    };
    for (const [k, v] of Object.entries(values)) {
      if (v && !(k === "page" && v === "1")) {
        params.set(k, v);
      }
    }
    const str = params.toString();
    return str ? `?${str}` : "";
  }

  function applyFilters(e: React.FormEvent) {
    e.preventDefault();
    router.push(`/transactions${buildQueryString({ page: 1 })}`);
  }

  function resetFilters() {
    setAccountId("");
    setKind("");
    setCategory("");
    setStartDate("");
    setEndDate("");
    setQ("");
    router.push("/transactions");
  }

  function openEditModal(tx: TransactionWithAccounts) {
    if (tx.kind === "transfer") {
      toast.info("To modify a transfer, delete it and log a fresh transfer.");
      return;
    }
    setEditingTx(tx);
    setEditAccountId(tx.account_id);
    setEditKind(tx.kind);
    setEditAmount(String(tx.amount));
    setEditCategory(tx.category);
    setEditNote(tx.note ?? "");
    setEditDate(toDateInputValue(tx.occurred_at));
  }

  function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTx) return;

    startTransition(async () => {
      const res = await updateTransactionAction({
        id: editingTx.id,
        accountId: editAccountId,
        kind: editKind,
        amount: Number(editAmount),
        category: editCategory,
        note: editNote,
        occurredAt: new Date(`${editDate}T12:00:00`).toISOString(),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Updated!");
      setEditingTx(null);
      router.refresh();
    });
  }

  function handleConfirmDelete() {
    if (!deletingTx) return;
    startTransition(async () => {
      const res = await deleteTransactionAction(deletingTx.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Deleted!");
      setDeletingTx(null);
      router.refresh();
    });
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const exportHref = `/api/transactions/export${buildQueryString({ page: 1 })}`;
  const hasFilters = Boolean(
    accountId || kind || category || startDate || endDate || q
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Transactions Ledger
          </h1>
          <p className="text-sm text-slate-500">
            {totalCount} record{totalCount === 1 ? "" : "s"} matching your view
          </p>
        </div>

        <a
          href={exportHref}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs transition-colors"
        >
          <Download className="h-3.5 w-3.5 text-indigo-600" />
          Export CSV
        </a>
      </div>

      {/* Filtered Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Filtered Income
          </div>
          <div className="mt-1.5 text-xl font-bold text-emerald-700">
            {formatMoney(sumIncome)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Filtered Expense
          </div>
          <div className="mt-1.5 text-xl font-bold text-rose-600">
            {formatMoney(sumExpense)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Net Flow / Transfers
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span
              className={cn(
                "text-xl font-bold",
                sumIncome - sumExpense >= 0 ? "text-emerald-700" : "text-rose-600"
              )}
            >
              {formatMoney(sumIncome - sumExpense, "BDT", { signed: true })}
            </span>
            {sumTransfer > 0 && (
              <span className="text-xs text-slate-400">
                {formatMoney(sumTransfer)} moved
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <form
        onSubmit={applyFilters}
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search notes..."
              className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <select
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">All Wallets</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>

          <select
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">All Types</option>
            <option value="income">Income</option>
            <option value="expense">Expense</option>
            <option value="transfer">Transfer</option>
          </select>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">All Categories</option>
            {[...DEFAULT_CATEGORIES, "Transfer"].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              <Filter className="h-3.5 w-3.5" />
              Filter
            </button>
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
          <label className="flex items-center gap-2 text-slate-500">
            <span>From</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-700"
            />
          </label>
          <label className="flex items-center gap-2 text-slate-500">
            <span>To</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-700"
            />
          </label>
        </div>
      </form>

      {/* Transactions Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        {transactions.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-400">
            No transactions match these filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">Transaction</th>
                  <th className="px-4 py-3">Wallet</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {transactions.map((tx) => {
                  const isIn = tx.direction === "in";
                  const isTransfer = tx.kind === "transfer";
                  return (
                    <tr
                      key={tx.id}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="px-5 py-3.5 max-w-sm">
                        <div className="flex items-center gap-3">
                          <div
                            className={cn(
                              "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border",
                              isTransfer
                                ? "bg-indigo-50 text-indigo-600 border-indigo-100"
                                : isIn
                                ? "bg-emerald-50 text-emerald-600 border-emerald-100"
                                : "bg-rose-50 text-rose-600 border-rose-100"
                            )}
                          >
                            {isTransfer ? (
                              <ArrowLeftRight className="h-3.5 w-3.5" />
                            ) : isIn ? (
                              <ArrowDownLeft className="h-3.5 w-3.5" />
                            ) : (
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate font-medium text-slate-900">
                              {tx.note || tx.category}
                            </div>
                            <div className="text-[11px] text-slate-400 capitalize">
                              {isTransfer
                                ? isIn
                                  ? `Transfer in${tx.counterparty_account ? ` from ${tx.counterparty_account.name}` : ""}`
                                  : `Transfer out${tx.counterparty_account ? ` to ${tx.counterparty_account.name}` : ""}`
                                : tx.kind}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {tx.account ? (
                          <Link
                            href={`/accounts/${tx.account.id}`}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-indigo-600"
                          >
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: tx.account.color }}
                            />
                            {tx.account.name}
                          </Link>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={cn(
                            "inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold",
                            getCategoryStyle(tx.category)
                          )}
                        >
                          {tx.category}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap text-xs text-slate-500">
                        {formatDateTime(tx.occurred_at)}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap text-right">
                        <div
                          className={cn(
                            "font-bold tabular-nums",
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
                      </td>

                      <td className="px-5 py-3.5 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          {!isTransfer && (
                            <button
                              type="button"
                              onClick={() => openEditModal(tx)}
                              title="Edit transaction"
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600 transition-colors cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeletingTx(tx)}
                            title="Delete transaction"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
            <span>
              Page <strong>{page}</strong> of <strong>{totalPages}</strong>
            </span>
            <div className="flex items-center gap-2">
              <Link
                href={`/transactions${buildQueryString({
                  page: Math.max(1, page - 1),
                })}`}
                aria-disabled={page <= 1}
                className={cn(
                  "inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold",
                  page <= 1
                    ? "pointer-events-none opacity-40"
                    : "hover:bg-slate-50 text-slate-700"
                )}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </Link>
              <Link
                href={`/transactions${buildQueryString({
                  page: Math.min(totalPages, page + 1),
                })}`}
                aria-disabled={page >= totalPages}
                className={cn(
                  "inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold",
                  page >= totalPages
                    ? "pointer-events-none opacity-40"
                    : "hover:bg-slate-50 text-slate-700"
                )}
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Edit Transaction Modal */}
      {editingTx && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingTx(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4 animate-fade-in">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Edit Transaction
              </h3>
              <button
                type="button"
                onClick={() => setEditingTx(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-2">
                {(["expense", "income"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setEditKind(k)}
                    className={cn(
                      "rounded-xl border py-2 text-xs font-semibold capitalize cursor-pointer",
                      editKind === k
                        ? k === "income"
                          ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                          : "border-rose-300 bg-rose-50 text-rose-700"
                        : "border-slate-200 text-slate-600"
                    )}
                  >
                    {k}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Amount (BDT)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Wallet
                  </label>
                  <select
                    value={editAccountId}
                    onChange={(e) => setEditAccountId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Category
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    {DEFAULT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Note
                </label>
                <input
                  type="text"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingTx(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                >
                  {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingTx && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeletingTx(null);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4 animate-fade-in">
            <h3 className="text-base font-bold text-slate-900">
              Delete {deletingTx.kind === "transfer" ? "Linked Transfer" : "Transaction"}?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {deletingTx.kind === "transfer" && deletingTx.transfer_group_id
                ? "Deleting this transfer will atomically remove BOTH transfer legs and restore both wallet balances."
                : `This will remove "${deletingTx.note || deletingTx.category}" (${formatMoney(deletingTx.amount)}) and restore the affected wallet balance.`}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeletingTx(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Delete & Restore Balance
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
