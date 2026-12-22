"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  CheckCircle2,
  Download,
  FileJson,
  Loader2,
  Save,
  ShieldCheck,
  Upload,
} from "lucide-react";
import {
  importLegacyBackupAction,
  updateProfileSettingsAction,
} from "@/lib/actions";
import { formatMoney } from "@/lib/utils";
import type { CurrencyCode, Profile } from "@/types/database";

interface SettingsClientProps {
  user: { id: string; email: string };
  profile: Profile;
  accountCount: number;
}

interface BackupPreview {
  raw: unknown;
  fileName: string;
  wallets: { name: string; balance: number }[];
  transactionCount: number;
  totalBalance: number;
}

export function SettingsClient({
  user,
  profile,
  accountCount,
}: SettingsClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [fullName, setFullName] = useState(profile.full_name ?? "");
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>(
    profile.base_currency
  );
  const [usdToBdtRate, setUsdToBdtRate] = useState(
    String(profile.usd_to_bdt_rate)
  );

  const [backupPreview, setBackupPreview] = useState<BackupPreview | null>(null);

  function handleSavePreferences(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateProfileSettingsAction({
        fullName,
        baseCurrency,
        usdToBdtRate: Number(usdToBdtRate),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Saved!");
      router.refresh();
    });
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      if (!Array.isArray(json.accounts)) {
        toast.error("File does not look like a valid SQLite backup JSON.");
        return;
      }
      const realWallets = json.accounts
        .filter(
          (a: { name?: string }) =>
            String(a.name ?? "").trim().toLowerCase() !== "main"
        )
        .map((a: { name: string; balance: number }) => ({
          name: a.name,
          balance: Number(a.balance),
        }));

      const totalBalance = realWallets.reduce(
        (s: number, a: { balance: number }) => s + a.balance,
        0
      );

      setBackupPreview({
        raw: json,
        fileName: file.name,
        wallets: realWallets,
        transactionCount: Array.isArray(json.transactions)
          ? json.transactions.length
          : 0,
        totalBalance,
      });
    } catch {
      toast.error("Could not read JSON file.");
    }
  }

  function handleConfirmImport() {
    if (!backupPreview) return;
    startTransition(async () => {
      const res = await importLegacyBackupAction(backupPreview.raw);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setBackupPreview(null);
      toast.success(
        `${res.message} (${res.data?.transfersPaired ?? 0} transfer pairs linked, net worth ${formatMoney(res.data?.totalBalance ?? 0)})`
      );
      router.push("/");
      router.refresh();
    });
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Settings & Data Portability
        </h1>
        <p className="text-sm text-slate-500">
          Manage your account preferences, currency rates, and legacy data import
        </p>
      </div>

      {/* Profile & Currency Settings */}
      <form
        onSubmit={handleSavePreferences}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Profile & Currency Preferences
            </h2>
            <p className="text-xs text-slate-500">Signed in as {user.email}</p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            Private RLS Vault
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Display Name
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your name"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Base Currency
            </label>
            <select
              value={baseCurrency}
              onChange={(e) => setBaseCurrency(e.target.value as CurrencyCode)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900"
            >
              <option value="BDT">BDT (৳ Bangladeshi Taka)</option>
              <option value="USD">USD ($ US Dollar)</option>
              <option value="EUR">EUR (€ Euro)</option>
              <option value="GBP">GBP (£ British Pound)</option>
              <option value="INR">INR (₹ Indian Rupee)</option>
            </select>
          </div>
        </div>

        <div className="max-w-xs">
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">
            USD → BDT Exchange Rate
          </label>
          <input
            type="number"
            step="0.01"
            min="1"
            required
            value={usdToBdtRate}
            onChange={(e) => setUsdToBdtRate(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-bold text-slate-900"
          />
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={isPending}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            {isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Save Preferences
          </button>
        </div>
      </form>

      {/* Legacy SQLite JSON Backup Importer */}
      <section
        id="import"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100">
            <FileJson className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Import Legacy Laravel SQLite Backup
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              Upload your JSON backup snapshot (e.g.{" "}
              <code className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                live-sqlite-backup-2026-12-22.json
              </code>
              ) to import all your real wallets, 137+ transactions (with
              automatic transfer pairing), and exchange rate directly into your
              private Supabase account — zero admin keys required.
            </p>
          </div>
        </div>

        {accountCount > 0 ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
            Your account already has <strong>{accountCount}</strong> wallet(s).
            To avoid duplicate entries, browser import is only enabled on empty
            accounts (or use <code className="font-mono">npm run migrate:sqlite -- --force</code>).
          </div>
        ) : (
          <div className="space-y-4">
            <label className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-6 hover:border-indigo-300 hover:bg-indigo-50/30 transition-colors cursor-pointer">
              <Upload className="h-6 w-6 text-indigo-600" />
              <span className="text-xs font-semibold text-slate-700">
                Choose SQLite JSON Backup File
              </span>
              <span className="text-[11px] text-slate-400">
                Only processed inside your authenticated RLS session
              </span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleFileSelect}
                className="hidden"
              />
            </label>

            {backupPreview && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3 animate-fade-in">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Ready to import {backupPreview.fileName}
                  </div>
                  <span className="text-xs font-bold text-slate-900">
                    Net Worth: {formatMoney(backupPreview.totalBalance)}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {backupPreview.wallets.map((w) => (
                    <div
                      key={w.name}
                      className="rounded-lg bg-white border border-emerald-100 px-3 py-2 text-xs"
                    >
                      <div className="font-semibold text-slate-800 truncate">
                        {w.name}
                      </div>
                      <div className="text-slate-500">
                        {formatMoney(w.balance)}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-slate-600">
                    <strong>{backupPreview.wallets.length}</strong> wallets &{" "}
                    <strong>{backupPreview.transactionCount}</strong>{" "}
                    transactions detected (virtual &ldquo;Main&rdquo; row auto-excluded)
                  </span>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={handleConfirmImport}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                  >
                    {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Import Into My Account
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Export My Data */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Export Your Ledger
          </h2>
          <p className="text-xs text-slate-500">
            Download all your transactions as a clean, spreadsheet-safe CSV file
          </p>
        </div>
        <a
          href="/api/transactions/export"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Download className="h-4 w-4 text-indigo-600" />
          Download Full CSV
        </a>
      </section>
    </div>
  );
}
