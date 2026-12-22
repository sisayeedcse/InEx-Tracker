"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowRight,
  DollarSign,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import {
  createAccountAction,
  deleteAccountAction,
  updateAccountAction,
  updateProfileSettingsAction,
} from "@/lib/actions";
import { cn, formatMoney } from "@/lib/utils";
import {
  ACCOUNT_TYPE_META,
  WALLET_COLORS,
  type Account,
  type AccountType,
  type CurrencyCode,
  type Profile,
} from "@/types/database";

interface AccountsClientProps {
  accounts: Account[];
  profile: Profile;
}

export function AccountsClient({ accounts, profile }: AccountsClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [deletingAccount, setDeletingAccount] = useState<Account | null>(null);

  // Form state
  const [name, setName] = useState("");
  const [accountType, setAccountType] = useState<AccountType>("bank");
  const [currency, setCurrency] = useState<CurrencyCode>("BDT");
  const [inputCurrency, setInputCurrency] = useState<CurrencyCode>("BDT");
  const [balance, setBalance] = useState("0");
  const [color, setColor] = useState<string>(WALLET_COLORS[0]);

  // Quick exchange rate state
  const [rateValue, setRateValue] = useState(String(profile.usd_to_bdt_rate));

  const totalBalance = accounts.reduce((s, a) => s + a.balance, 0);

  function openCreate() {
    setModalMode("create");
    setEditingAccount(null);
    setName("");
    setAccountType("bank");
    setCurrency("BDT");
    setInputCurrency("BDT");
    setBalance("0");
    setColor(WALLET_COLORS[0]);
  }

  function openEdit(acc: Account) {
    setModalMode("edit");
    setEditingAccount(acc);
    setName(acc.name);
    setAccountType(acc.account_type);
    setCurrency(acc.currency);
    setInputCurrency("BDT");
    setBalance(String(acc.balance));
    setColor(acc.color || WALLET_COLORS[0]);
  }

  function handleSaveAccount(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const payload = {
        name,
        account_type: accountType,
        currency,
        balance: Number(balance || 0),
        inputCurrency,
        color,
      };
      const res =
        modalMode === "edit" && editingAccount
          ? await updateAccountAction(editingAccount.id, payload)
          : await createAccountAction(payload);

      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Saved!");
      setModalMode(null);
      router.refresh();
    });
  }

  function handleConfirmDelete() {
    if (!deletingAccount) return;
    startTransition(async () => {
      const res = await deleteAccountAction(deletingAccount.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Wallet deleted.");
      setDeletingAccount(null);
      router.refresh();
    });
  }

  function handleRateSave(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateProfileSettingsAction({
        fullName: profile.full_name ?? "",
        baseCurrency: profile.base_currency,
        usdToBdtRate: Number(rateValue),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("USD → BDT rate updated!");
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Wallets & Accounts
          </h1>
          <p className="text-sm text-slate-500">
            Combined net worth:{" "}
            <strong className="text-slate-900">
              {formatMoney(totalBalance)}
            </strong>{" "}
            across {accounts.length} wallet{accounts.length === 1 ? "" : "s"}
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Add Wallet
        </button>
      </div>

      {/* Exchange Rate Bar */}
      <form
        onSubmit={handleRateSave}
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600 border border-sky-100">
            <DollarSign className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">
              USD → BDT Exchange Rate
            </div>
            <div className="text-xs text-slate-500">
              Used for USD wallets (like Payoneer) and dollar quick-entry conversions
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">1 USD = ৳</span>
          <input
            type="number"
            step="0.01"
            min="1"
            required
            value={rateValue}
            onChange={(e) => setRateValue(e.target.value)}
            className="w-24 rounded-xl border border-slate-200 px-3 py-1.5 text-sm font-bold text-slate-900"
          />
          <button
            type="submit"
            disabled={isPending}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Update
          </button>
        </div>
      </form>

      {/* Wallets Grid */}
      {accounts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-3">
          <Wallet className="h-10 w-10 text-slate-300 mx-auto" />
          <div className="text-sm font-semibold text-slate-700">
            No wallets yet
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Create your first wallet
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {accounts.map((acc) => {
            const isUsd = acc.currency === "USD";
            const meta = ACCOUNT_TYPE_META[acc.account_type] ?? {
              label: "Wallet",
              defaultColor: "#4f46e5",
            };
            const share =
              totalBalance > 0
                ? Math.min(100, Math.round((acc.balance / totalBalance) * 100))
                : 0;

            return (
              <div
                key={acc.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs relative overflow-hidden flex flex-col justify-between gap-4"
              >
                <div
                  className="absolute inset-x-0 top-0 h-1.5"
                  style={{ backgroundColor: acc.color || meta.defaultColor }}
                />

                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-base font-bold text-slate-900">
                      {acc.name}
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="text-xs text-slate-500">{meta.label}</span>
                      <span className="text-slate-300">·</span>
                      <span className="text-[11px] font-bold text-slate-600">
                        {acc.currency}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(acc)}
                      title="Edit wallet"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingAccount(acc)}
                      title="Delete wallet"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  {isUsd ? (
                    <>
                      <div className="text-2xl font-bold tracking-tight text-slate-900">
                        {formatMoney(
                          acc.balance / profile.usd_to_bdt_rate,
                          "USD"
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        ≈ {formatMoney(acc.balance)} BDT
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-2xl font-bold tracking-tight text-slate-900">
                        {formatMoney(acc.balance)}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {share}% of total net worth
                      </div>
                    </>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                  <div className="h-1.5 flex-1 mr-4 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${share}%`,
                        backgroundColor: acc.color || meta.defaultColor,
                      }}
                    />
                  </div>
                  <Link
                    href={`/accounts/${acc.id}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    Ledger <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Wallet Modal */}
      {modalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalMode(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4 animate-fade-in">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {modalMode === "create" ? "Create New Wallet" : "Edit Wallet"}
              </h3>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAccount} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Wallet Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. bKash, OneBank, Payoneer, Cash"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Type
                  </label>
                  <select
                    value={accountType}
                    onChange={(e) =>
                      setAccountType(e.target.value as AccountType)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    {Object.entries(ACCOUNT_TYPE_META).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Display Currency
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => {
                      const c = e.target.value as CurrencyCode;
                      setCurrency(c);
                      if (modalMode === "create") setInputCurrency(c);
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    <option value="BDT">BDT (৳)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                    <option value="INR">INR (₹)</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-600">
                    Current Balance ({inputCurrency})
                  </label>
                  {currency === "USD" && (
                    <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
                      {(["BDT", "USD"] as const).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setInputCurrency(c)}
                          className={cn(
                            "rounded-md px-2 py-0.5 cursor-pointer",
                            inputCurrency === c
                              ? "bg-white text-indigo-700 shadow-2xs"
                              : "text-slate-500"
                          )}
                        >
                          Enter {c}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={balance}
                  onChange={(e) => setBalance(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-bold text-slate-900"
                />
                {inputCurrency === "USD" && Number(balance) > 0 && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Will be stored as{" "}
                    <strong>
                      {formatMoney(Number(balance) * profile.usd_to_bdt_rate)}
                    </strong>{" "}
                    at ৳{profile.usd_to_bdt_rate}/USD.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Accent Color
                </label>
                <div className="flex items-center gap-2">
                  {WALLET_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={cn(
                        "h-7 w-7 rounded-full transition-transform cursor-pointer",
                        color === c
                          ? "ring-2 ring-offset-2 ring-slate-900 scale-105"
                          : "hover:scale-105"
                      )}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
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
                  {modalMode === "create" ? "Create Wallet" : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Wallet Confirmation */}
      {deletingAccount && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeletingAccount(null);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4 animate-fade-in">
            <h3 className="text-base font-bold text-slate-900">
              Delete &ldquo;{deletingAccount.name}&rdquo;?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              This permanently removes this wallet and all transactions directly
              logged inside it. This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingAccount(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
              >
                {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Delete Wallet
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
