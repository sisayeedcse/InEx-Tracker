export type CurrencyCode = "BDT" | "USD" | "EUR" | "GBP" | "INR";

export type AccountType =
  | "cash"
  | "mobile_wallet"
  | "bank"
  | "card"
  | "freelance"
  | "savings"
  | "other";

export type TransactionKind = "income" | "expense" | "transfer";
export type TransactionDirection = "in" | "out";
export type EstimationStatus = "planned" | "paid";

export interface Profile {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  base_currency: CurrencyCode;
  usd_to_bdt_rate: number;
  onboarding_completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface Account {
  id: string;
  user_id: string;
  name: string;
  account_type: AccountType;
  currency: CurrencyCode;
  balance: number;
  color: string;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface Transaction {
  id: string;
  user_id: string;
  account_id: string;
  kind: TransactionKind;
  direction: TransactionDirection;
  amount: number;
  original_amount: number | null;
  original_currency: CurrencyCode | null;
  category: string;
  note: string | null;
  transfer_group_id: string | null;
  counterparty_account_id: string | null;
  occurred_at: string;
  created_at: string;
  updated_at: string;
}

export interface TransactionWithAccounts extends Transaction {
  account: Pick<Account, "id" | "name" | "currency" | "color" | "account_type"> | null;
  counterparty_account?: Pick<Account, "id" | "name" | "currency" | "color"> | null;
}

export interface CostEstimation {
  id: string;
  user_id: string;
  account_id: string | null;
  amount: number;
  category: string;
  description: string;
  status: EstimationStatus;
  paid_transaction_id: string | null;
  due_date: string | null;
  created_at: string;
  updated_at: string;
  account?: Pick<Account, "id" | "name" | "color" | "currency"> | null;
}

export interface MonthlyCashflow {
  month_start: string;
  month_label: string;
  income: number;
  expense: number;
}

export interface ParsedEntry {
  success: boolean;
  source: "instant" | "ai";
  kind: TransactionKind | null;
  amount: number | null;
  originalAmount: number | null;
  originalCurrency: CurrencyCode | null;
  accountId: string | null;
  accountName: string | null;
  fromAccountId: string | null;
  fromAccountName: string | null;
  toAccountId: string | null;
  toAccountName: string | null;
  category: string;
  note: string;
  occurredAt: string;
  errors: string[];
  confidence: number;
}

export const DEFAULT_CATEGORIES = [
  "Food & Dining",
  "Tech & Subscriptions",
  "Shopping",
  "Transport",
  "Personal Care",
  "Education & Fees",
  "Bills & Utilities",
  "Gifts",
  "Freelance & Work",
  "Salary",
  "Gifts & Bonus",
  "Reimbursement",
  "Income",
  "General",
] as const;

export const ACCOUNT_TYPE_META: Record<
  AccountType,
  { label: string; defaultColor: string }
> = {
  mobile_wallet: { label: "Mobile Wallet", defaultColor: "#e11d48" },
  bank: { label: "Bank Account", defaultColor: "#4f46e5" },
  card: { label: "Card", defaultColor: "#f59e0b" },
  freelance: { label: "Freelance / USD", defaultColor: "#0ea5e9" },
  cash: { label: "Cash / Pocket", defaultColor: "#059669" },
  savings: { label: "Savings", defaultColor: "#7c3aed" },
  other: { label: "Other", defaultColor: "#64748b" },
};

export const WALLET_COLORS = [
  "#4f46e5",
  "#059669",
  "#e11d48",
  "#0ea5e9",
  "#f59e0b",
  "#7c3aed",
  "#0d9488",
  "#334155",
] as const;
