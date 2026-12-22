"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowRight,
  Loader2,
  Plus,
  Trash2,
  Upload,
  Wallet,
} from "lucide-react";
import { completeOnboardingAction } from "@/lib/actions";
import type { AccountType, CurrencyCode } from "@/types/database";

interface DraftWallet {
  name: string;
  balance: string;
  account_type: AccountType;
  currency: CurrencyCode;
  color: string;
}

const PRESETS: DraftWallet[] = [
  { name: "bKash", balance: "0", account_type: "mobile_wallet", currency: "BDT", color: "#e11d48" },
  { name: "Upay Card", balance: "0", account_type: "card", currency: "BDT", color: "#f59e0b" },
  { name: "Payoneer", balance: "0", account_type: "freelance", currency: "USD", color: "#0ea5e9" },
  { name: "OneBank", balance: "0", account_type: "bank", currency: "BDT", color: "#4f46e5" },
  { name: "Personal MoneyBag", balance: "0", account_type: "cash", currency: "BDT", color: "#059669" },
  { name: "Nagad", balance: "0", account_type: "mobile_wallet", currency: "BDT", color: "#ea580c" },
];

export function OnboardingClient() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [wallets, setWallets] = useState<DraftWallet[]>([
    { name: "Cash / Pocket", balance: "0", account_type: "cash", currency: "BDT", color: "#059669" },
    { name: "bKash", balance: "0", account_type: "mobile_wallet", currency: "BDT", color: "#e11d48" },
  ]);
  const [usdRate, setUsdRate] = useState("120");

  function addPreset(preset: DraftWallet) {
    if (wallets.some((w) => w.name.toLowerCase() === preset.name.toLowerCase())) {
      toast.info(`${preset.name} is already added.`);
      return;
    }
    setWallets((prev) => [...prev, { ...preset }]);
  }

  function addBlank() {
    setWallets((prev) => [
      ...prev,
      { name: "", balance: "0", account_type: "bank", currency: "BDT", color: "#4f46e5" },
    ]);
  }

  function updateRow(idx: number, patch: Partial<DraftWallet>) {
    setWallets((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row))
    );
  }

  function removeRow(idx: number) {
    if (wallets.length <= 1) return;
    setWallets((prev) => prev.filter((_, i) => i !== idx));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = wallets
      .map((w) => ({
        name: w.name.trim(),
        balance: Number(w.balance || 0),
        account_type: w.account_type,
        currency: w.currency,
        color: w.color,
      }))
      .filter((w) => w.name.length > 0);

    if (cleaned.length === 0) {
      toast.error("Add at least one wallet name.");
      return;
    }

    startTransition(async () => {
      const res = await completeOnboardingAction({
        accounts: cleaned,
        usdToBdtRate: Number(usdRate || 120),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Workspace ready!");
      router.push("/");
      router.refresh();
    });
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6 py-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                Set Up Your Wallets
              </h1>
              <p className="text-xs text-slate-500">
                Add your bank, mobile wallet, or cash balances to get started
              </p>
            </div>
          </div>

          <Link
            href="/settings#import"
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition-colors"
          >
            <Upload className="h-3.5 w-3.5" />
            Import Legacy Backup
          </Link>
        </div>

        {/* Quick Presets */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-600">
            Quick Add Presets
          </div>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => addPreset(p)}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 transition-colors cursor-pointer"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: p.color }}
                />
                + {p.name}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2.5">
            {wallets.map((w, idx) => (
              <div
                key={idx}
                className="grid grid-cols-12 gap-2 items-center rounded-xl border border-slate-200 bg-slate-50/50 p-3"
              >
                <input
                  type="text"
                  required
                  value={w.name}
                  onChange={(e) => updateRow(idx, { name: e.target.value })}
                  placeholder="Wallet name"
                  className="col-span-5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium"
                />
                <select
                  value={w.currency}
                  onChange={(e) =>
                    updateRow(idx, { currency: e.target.value as CurrencyCode })
                  }
                  className="col-span-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold"
                >
                  <option value="BDT">BDT</option>
                  <option value="USD">USD</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={w.balance}
                  onChange={(e) => updateRow(idx, { balance: e.target.value })}
                  placeholder="0.00"
                  className="col-span-4 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-bold text-right"
                />
                <div className="col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeRow(idx)}
                    disabled={wallets.length <= 1}
                    className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={addBlank}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Add another wallet
            </button>

            <label className="flex items-center gap-2 text-xs text-slate-600">
              <span className="font-semibold">1 USD = ৳</span>
              <input
                type="number"
                step="0.01"
                min="1"
                value={usdRate}
                onChange={(e) => setUsdRate(e.target.value)}
                className="w-20 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-slate-900"
              />
            </label>
          </div>

          <div className="pt-3 border-t border-slate-100 flex justify-end">
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              {isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  Launch Dashboard
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
