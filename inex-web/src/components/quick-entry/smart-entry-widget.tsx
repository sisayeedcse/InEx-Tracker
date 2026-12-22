"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  Loader2,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import {
  createTransactionAction,
  createTransferAction,
} from "@/lib/actions";
import { parseTransactionDeterministic } from "@/lib/parser/deterministic";
import { cn, formatMoney, toDateInputValue } from "@/lib/utils";
import {
  DEFAULT_CATEGORIES,
  type Account,
  type ParsedEntry,
  type TransactionKind,
} from "@/types/database";

const HISTORY_KEY = "inex_entry_history_v1";

interface SmartEntryWidgetProps {
  accounts: Account[];
  usdToBdtRate: number;
  compact?: boolean;
  autoFocus?: boolean;
  onSuccess?: () => void;
}

export function SmartEntryWidget({
  accounts,
  usdToBdtRate,
  compact = false,
  autoFocus = false,
  onSuccess,
}: SmartEntryWidgetProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<"smart" | "manual">("smart");
  const [message, setMessage] = useState("");
  const [aiParsed, setAiParsed] = useState<ParsedEntry | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [isPending, startTransition] = useTransition();

  // Editable overrides (used in manual mode or when tweaking parsed preview)
  const [kind, setKind] = useState<TransactionKind>("expense");
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [fromAccountId, setFromAccountId] = useState(accounts[0]?.id ?? "");
  const [toAccountId, setToAccountId] = useState(accounts[1]?.id ?? accounts[0]?.id ?? "");
  const [category, setCategory] = useState("General");
  const [note, setNote] = useState("");
  const [dateStr, setDateStr] = useState(toDateInputValue());
  const [editingPreview, setEditingPreview] = useState(false);

  // Input history (Up/Down arrow navigation) — lazy init avoids effect setState
  const [history, setHistory] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = JSON.parse(window.localStorage.getItem(HISTORY_KEY) || "[]");
      return Array.isArray(saved) ? saved.slice(0, 20) : [];
    } catch {
      return [];
    }
  });
  const [historyIdx, setHistoryIdx] = useState(-1);

  useEffect(() => {
    if (autoFocus) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [autoFocus]);

  // Live 0ms deterministic preview as user types
  const instantPreview = useMemo(() => {
    if (!message.trim()) return null;
    return parseTransactionDeterministic(message, accounts, usdToBdtRate);
  }, [message, accounts, usdToBdtRate]);

  const activePreview = aiParsed ?? instantPreview;

  function saveToHistory(text: string) {
    const next = [text, ...history.filter((h) => h !== text)].slice(0, 20);
    setHistory(next);
    setHistoryIdx(-1);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }

  function applyPreviewToEditor(p: ParsedEntry) {
    setKind(p.kind ?? "expense");
    setAmount(p.amount ? String(p.amount) : "");
    setCategory(p.category || "General");
    setNote(p.note || message);
    setDateStr(toDateInputValue(p.occurredAt));
    if (p.kind === "transfer") {
      if (p.fromAccountId) setFromAccountId(p.fromAccountId);
      if (p.toAccountId) setToAccountId(p.toAccountId);
    } else if (p.accountId) {
      setAccountId(p.accountId);
    }
    setEditingPreview(true);
  }

  async function handleAiAssist() {
    if (!message.trim()) return;
    setAiLoading(true);
    try {
      const res = await fetch("/api/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: message.trim(), forceAi: true }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not parse message.");
        return;
      }
      setAiParsed(json.result);
      if (!json.aiAvailable) {
        toast.info(
          "Gemini AI key not configured yet — showing instant parser result. You can adjust fields below."
        );
      } else if (json.warning) {
        toast.warning(json.warning);
      } else if (json.result.success) {
        toast.success("Parsed with Gemini AI!");
      }
    } catch {
      toast.error("Failed to reach parser API.");
    } finally {
      setAiLoading(false);
    }
  }

  function commitParsed(entry: ParsedEntry) {
    if (!entry.success || !entry.amount || !entry.kind) {
      applyPreviewToEditor(entry);
      return;
    }

    startTransition(async () => {
      let res;
      if (entry.kind === "transfer") {
        if (!entry.fromAccountId || !entry.toAccountId) {
          toast.error("Select both source and destination wallets.");
          return;
        }
        res = await createTransferAction({
          fromAccountId: entry.fromAccountId,
          toAccountId: entry.toAccountId,
          amount: entry.amount!,
          note: entry.note,
          occurredAt: entry.occurredAt,
        });
      } else {
        if (!entry.accountId) {
          toast.error("Select a wallet.");
          return;
        }
        res = await createTransactionAction({
          accountId: entry.accountId,
          kind: entry.kind!,
          amount: entry.amount!,
          category: entry.category,
          note: entry.note,
          occurredAt: entry.occurredAt,
          originalAmount: entry.originalAmount,
          originalCurrency: entry.originalCurrency,
        });
      }

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      saveToHistory(message.trim());
      setMessage("");
      setAiParsed(null);
      setEditingPreview(false);
      toast.success(res.message ?? "Saved!");
      router.refresh();
      onSuccess?.();
    });
  }

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    const numericAmount = Number.parseFloat(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast.error("Enter a valid positive amount.");
      return;
    }

    const occurredIso = new Date(`${dateStr}T12:00:00`).toISOString();

    startTransition(async () => {
      const res =
        kind === "transfer"
          ? await createTransferAction({
              fromAccountId,
              toAccountId,
              amount: numericAmount,
              note: note.trim(),
              occurredAt: occurredIso,
            })
          : await createTransactionAction({
              accountId,
              kind,
              amount: numericAmount,
              category,
              note: note.trim(),
              occurredAt: occurredIso,
            });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      if (message.trim()) saveToHistory(message.trim());
      setMessage("");
      setAiParsed(null);
      setAmount("");
      setNote("");
      setEditingPreview(false);
      toast.success(res.message ?? "Saved!");
      router.refresh();
      onSuccess?.();
    });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowUp" && history.length > 0) {
      e.preventDefault();
      const nextIdx = Math.min(historyIdx + 1, history.length - 1);
      setHistoryIdx(nextIdx);
      setMessage(history[nextIdx]);
      setAiParsed(null);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      const nextIdx = historyIdx - 1;
      if (nextIdx < 0) {
        setHistoryIdx(-1);
        setMessage("");
      } else {
        setHistoryIdx(nextIdx);
        setMessage(history[nextIdx]);
      }
      setAiParsed(null);
    }
  }

  const examples = useMemo(() => {
    const first = accounts[0]?.name ?? "bKash";
    const second = accounts[1]?.name ?? "OneBank";
    return [
      `Bought coffee 220 from ${first}`,
      `Got 5000 salary in ${second}`,
      `Transfer 1000 from ${second} to ${first}`,
    ];
  }, [accounts]);

  if (accounts.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-sm text-slate-500">
        Create your first wallet to start logging transactions.
      </div>
    );
  }

  return (
    <div className={cn("space-y-3", !compact && "rounded-2xl border border-slate-200 bg-white p-5 shadow-xs")}>
      {/* Header + Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Quick Entry</h2>
            <p className="text-xs text-slate-500">
              Type naturally in English or Banglish, or switch to manual form
            </p>
          </div>
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode("smart");
              setEditingPreview(false);
            }}
            className={cn(
              "rounded-lg px-3 py-1.5 transition-all cursor-pointer",
              mode === "smart"
                ? "bg-white text-indigo-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            )}
          >
            Smart Text
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("manual");
              setEditingPreview(false);
            }}
            className={cn(
              "rounded-lg px-3 py-1.5 transition-all cursor-pointer",
              mode === "manual"
                ? "bg-white text-indigo-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            )}
          >
            Manual Form
          </button>
        </div>
      </div>

      {mode === "smart" && !editingPreview ? (
        <div className="space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (activePreview) commitParsed(activePreview);
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <div className="relative flex-1">
              <input
                ref={inputRef}
                type="text"
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  setAiParsed(null);
                }}
                onKeyDown={handleKeyDown}
                placeholder='e.g. "Bought jacket 1500 from Personal MoneyBag" or "Transfer 2000 from OneBank to bKash"'
                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {message && (
                <button
                  type="button"
                  onClick={() => {
                    setMessage("");
                    setAiParsed(null);
                  }}
                  aria-label="Clear input"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleAiAssist}
                disabled={!message.trim() || aiLoading || isPending}
                title="Parse complex or Banglish text with Gemini AI"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {aiLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wand2 className="h-3.5 w-3.5" />
                )}
                AI Parse
              </button>

              <button
                type="submit"
                disabled={!activePreview?.success || isPending}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Log Now
              </button>
            </div>
          </form>

          {/* Live 0ms Parsed Preview Strip */}
          {activePreview ? (
            <div
              className={cn(
                "rounded-xl border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 animate-fade-in",
                activePreview.success
                  ? "border-emerald-200 bg-emerald-50/70 text-slate-800"
                  : "border-amber-200 bg-amber-50/70 text-amber-900"
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold capitalize",
                    activePreview.kind === "income"
                      ? "bg-emerald-100 text-emerald-800"
                      : activePreview.kind === "transfer"
                      ? "bg-indigo-100 text-indigo-800"
                      : "bg-rose-100 text-rose-800"
                  )}
                >
                  {activePreview.kind === "income" && (
                    <ArrowDownLeft className="h-3 w-3" />
                  )}
                  {activePreview.kind === "expense" && (
                    <ArrowUpRight className="h-3 w-3" />
                  )}
                  {activePreview.kind === "transfer" && (
                    <ArrowLeftRight className="h-3 w-3" />
                  )}
                  {activePreview.kind ?? "Unknown"}
                </span>

                {activePreview.amount && (
                  <span className="font-bold text-slate-900">
                    {formatMoney(activePreview.amount)}
                    {activePreview.originalCurrency === "USD" &&
                      activePreview.originalAmount && (
                        <span className="ml-1 font-normal text-slate-500">
                          (${activePreview.originalAmount} USD)
                        </span>
                      )}
                  </span>
                )}

                {activePreview.kind === "transfer" ? (
                  <span className="text-slate-600">
                    {activePreview.fromAccountName ?? "?"} →{" "}
                    {activePreview.toAccountName ?? "?"}
                  </span>
                ) : (
                  activePreview.accountName && (
                    <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 font-medium text-slate-700">
                      {activePreview.accountName}
                    </span>
                  )
                )}

                <span className="rounded-md bg-white/80 border border-slate-200 px-2 py-0.5 text-slate-600">
                  {activePreview.category}
                </span>

                <span className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                  {activePreview.source === "ai" ? "Gemini AI" : "Instant"}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {!activePreview.success && activePreview.errors[0] && (
                  <span className="text-amber-800 font-medium">
                    {activePreview.errors[0]}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => applyPreviewToEditor(activePreview)}
                  className="font-semibold text-indigo-600 hover:text-indigo-700 underline underline-offset-2 cursor-pointer"
                >
                  Edit fields
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-400 mr-1">
                Try:
              </span>
              {examples.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => {
                    setMessage(ex);
                    setAiParsed(null);
                    inputRef.current?.focus();
                  }}
                  className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 transition-colors cursor-pointer"
                >
                  {ex}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Manual or Tweaked Preview Form */
        <form onSubmit={handleManualSubmit} className="space-y-3 animate-fade-in">
          <div className="grid grid-cols-3 gap-2">
            {(["expense", "income", "transfer"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setKind(k);
                  if (k === "transfer") setCategory("Transfer");
                }}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold capitalize transition-all cursor-pointer",
                  kind === k
                    ? k === "income"
                      ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                      : k === "expense"
                      ? "border-rose-300 bg-rose-50 text-rose-700"
                      : "border-indigo-300 bg-indigo-50 text-indigo-700"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                )}
              >
                {k === "income" && <ArrowDownLeft className="h-3.5 w-3.5" />}
                {k === "expense" && <ArrowUpRight className="h-3.5 w-3.5" />}
                {k === "transfer" && <ArrowLeftRight className="h-3.5 w-3.5" />}
                {k}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                Amount (BDT)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            {kind === "transfer" ? (
              <>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                    From Wallet
                  </label>
                  <select
                    value={fromAccountId}
                    onChange={(e) => setFromAccountId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({formatMoney(a.balance)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                    To Wallet
                  </label>
                  <select
                    value={toAccountId}
                    onChange={(e) => setToAccountId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({formatMoney(a.balance)})
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                    Wallet
                  </label>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({formatMoney(a.balance)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                  >
                    {DEFAULT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                Date
              </label>
              <input
                type="date"
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note or description..."
              className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
            <div className="flex gap-2">
              {editingPreview && (
                <button
                  type="button"
                  onClick={() => setEditingPreview(false)}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Back
                </button>
              )}
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                {isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Save Entry
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
