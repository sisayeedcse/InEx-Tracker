import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { CurrencyCode } from "@/types/database";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const CURRENCY_SYMBOL: Record<CurrencyCode, string> = {
  BDT: "৳",
  USD: "$",
  EUR: "€",
  GBP: "£",
  INR: "₹",
};

export function formatMoney(
  amount: number | string | null | undefined,
  currency: CurrencyCode = "BDT",
  options?: { signed?: boolean; compact?: boolean }
): string {
  const num = Number(amount ?? 0);
  const symbol = CURRENCY_SYMBOL[currency] ?? "৳";
  const sign =
    options?.signed && num > 0 ? "+" : num < 0 ? "-" : "";
  const abs = Math.abs(num);

  if (options?.compact && abs >= 100000) {
    return `${sign}${symbol}${(abs / 1000).toFixed(1)}k`;
  }

  return `${sign}${symbol}${abs.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDate(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatDateTime(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function toDateInputValue(iso?: string | null): string {
  const d = iso ? new Date(iso) : new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  // Prevent CSV formula injection in Excel/Sheets
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export const CATEGORY_BADGE_STYLES: Record<string, string> = {
  "Food & Dining": "bg-orange-50 text-orange-700 border-orange-200",
  "Tech & Subscriptions": "bg-indigo-50 text-indigo-700 border-indigo-200",
  Shopping: "bg-pink-50 text-pink-700 border-pink-200",
  Transport: "bg-sky-50 text-sky-700 border-sky-200",
  "Personal Care": "bg-teal-50 text-teal-700 border-teal-200",
  "Education & Fees": "bg-violet-50 text-violet-700 border-violet-200",
  "Bills & Utilities": "bg-amber-50 text-amber-700 border-amber-200",
  Gifts: "bg-rose-50 text-rose-700 border-rose-200",
  "Freelance & Work": "bg-emerald-50 text-emerald-700 border-emerald-200",
  Salary: "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Gifts & Bonus": "bg-lime-50 text-lime-700 border-lime-200",
  Reimbursement: "bg-cyan-50 text-cyan-700 border-cyan-200",
  Transfer: "bg-slate-100 text-slate-700 border-slate-200",
  Income: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Planned: "bg-amber-50 text-amber-700 border-amber-200",
  General: "bg-slate-50 text-slate-600 border-slate-200",
};

export function getCategoryStyle(category: string): string {
  return CATEGORY_BADGE_STYLES[category] ?? CATEGORY_BADGE_STYLES.General;
}
