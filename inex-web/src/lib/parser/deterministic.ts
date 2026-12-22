import type { Account, CurrencyCode, ParsedEntry, TransactionKind } from "@/types/database";

const INCOME_KEYWORDS = [
  "received",
  "got",
  "earned",
  "income",
  "salary",
  "payment",
  "credited",
  "refund",
  "bonus",
  "salami",
  "pelam",
  "paisi",
  "peyechi",
  "back",
  "cashback",
];

const EXPENSE_KEYWORDS = [
  "bought",
  "paid",
  "spent",
  "purchased",
  "gave",
  "expense",
  "cost",
  "debited",
  "withdraw",
  "withdrawn",
  "bill",
  "recharge",
  "ordered",
  "kinlam",
  "khoroch",
  "dilam",
  "dise",
  "geche",
  "buy",
  "pay",
];

const TRANSFER_KEYWORDS = [
  "transfer",
  "transferred",
  "move",
  "moved",
  "send",
  "sent",
  "pathailam",
  "pathaisi",
];

export function inferCategory(text: string, kind: TransactionKind | null): string {
  if (kind === "transfer") return "Transfer";
  const lower = text.toLowerCase();

  if (kind === "income") {
    if (/(salary|payroll|monthly pay)/.test(lower)) return "Salary";
    if (/(project|client|freelance|fiverr|upwork|contract|payoneer)/.test(lower))
      return "Freelance & Work";
    if (/(salami|gift|bonus|eid|prize)/.test(lower)) return "Gifts & Bonus";
    if (/(back|return|refund|reimburse|cashback)/.test(lower))
      return "Reimbursement";
    return "Income";
  }

  if (
    /(food|rice|lunch|dinner|breakfast|icecream|ice cream|coke|tea|coffee|restaurant|snack|biryani|pizza|burger|picnic|khabar|cha|nasta|grocery|bazar)/.test(
      lower
    )
  ) {
    return "Food & Dining";
  }
  if (
    /(domain|hosting|spotify|netflix|wifi|internet|recharge|minute|minitue|data|steam|subscription|server|vps|chatgpt|claude|gemini|software|app)/.test(
      lower
    )
  ) {
    return "Tech & Subscriptions";
  }
  if (
    /(shirt|tshirt|pajama|jacket|jersey|shoe|pant|cloth|dress|watch|trimmer|shopping|bag|phone|laptop|headphone)/.test(
      lower
    )
  ) {
    return "Shopping";
  }
  if (/(haircut|salon|medicine|doctor|health|gym|pharmacy|hospital)/.test(lower)) {
    return "Personal Care";
  }
  if (
    /(bus|rickshaw|uber|pathao|cng|vehicle|fare|fuel|petrol|octane|transport|ticket|train|flight|vara)/.test(
      lower
    )
  ) {
    return "Transport";
  }
  if (/(electricity|gas|water|rent|bill|utility|basa vara)/.test(lower)) {
    return "Bills & Utilities";
  }
  if (/(gift|mrg|wedding|birthday|donate|charity)/.test(lower)) {
    return "Gifts";
  }
  if (
    /(ieee|book|course|tuition|exam|university|college|fee|membership|seminar)/.test(
      lower
    )
  ) {
    return "Education & Fees";
  }

  return "General";
}

interface AccountMatch {
  account: Account;
  start: number;
  end: number;
  score: number;
}

/**
 * Find all occurrences of user accounts inside free text.
 * Supports full multi-word names ("Personal MoneyBag", "Upay Card")
 * as well as distinctive tokens ("upay", "moneybag", "bkash", "onebank").
 */
function findAccountMatches(input: string, accounts: Account[]): AccountMatch[] {
  const lower = input.toLowerCase();
  const matches: AccountMatch[] = [];

  for (const account of accounts) {
    const fullName = account.name.trim().toLowerCase();
    if (!fullName) continue;

    // 1. Exact phrase match
    const fullIdx = lower.indexOf(fullName);
    if (fullIdx !== -1) {
      matches.push({
        account,
        start: fullIdx,
        end: fullIdx + fullName.length,
        score: fullName.length * 3,
      });
      continue;
    }

    // 2. Distinctive multi-word tokens (e.g. "upay" for "Upay Card", "moneybag" for "Personal MoneyBag")
    const stopWords = new Set(["personal", "account", "card", "my", "the", "bank", "wallet"]);
    const tokens = fullName.split(/\s+/).filter((t) => t.length >= 3 && !stopWords.has(t));
    for (const token of tokens) {
      const regex = new RegExp(`\\b${token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
      const m = regex.exec(lower);
      if (m) {
        matches.push({
          account,
          start: m.index,
          end: m.index + token.length,
          score: token.length * 2,
        });
        break;
      }
    }
  }

  // Deduplicate overlapping matches by preferring longer/higher-score match
  matches.sort((a, b) => a.start - b.start || b.score - a.score);
  const filtered: AccountMatch[] = [];
  for (const m of matches) {
    const overlaps = filtered.some(
      (prev) =>
        prev.account.id === m.account.id ||
        (m.start < prev.end && m.end > prev.start)
    );
    if (!overlaps) filtered.push(m);
  }

  return filtered;
}

function extractAmountInfo(
  input: string,
  usdToBdtRate: number
): {
  amount: number | null;
  originalAmount: number | null;
  originalCurrency: CurrencyCode | null;
} {
  // Strip commas inside numbers like 1,500.50
  const normalized = input.replace(/(\d),(\d{3})\b/g, "$1$2");

  // Match currency-prefixed or standalone numeric value
  const match = normalized.match(/(?:[$৳]\s*)?(\d+(?:\.\d{1,2})?)(?:\s*(?:tk|taka|bdt|usd|dollars?|\$))?/i);
  if (!match) {
    return { amount: null, originalAmount: null, originalCurrency: null };
  }

  const raw = Number.parseFloat(match[1]);
  if (!Number.isFinite(raw) || raw <= 0) {
    return { amount: null, originalAmount: null, originalCurrency: null };
  }

  const isUsd = /(\$|usd|\bdollars?\b)/i.test(input);
  if (isUsd) {
    return {
      amount: Number((raw * usdToBdtRate).toFixed(2)),
      originalAmount: Number(raw.toFixed(2)),
      originalCurrency: "USD",
    };
  }

  return {
    amount: Number(raw.toFixed(2)),
    originalAmount: null,
    originalCurrency: null,
  };
}

function detectOccurredAt(input: string): string {
  const lower = input.toLowerCase();
  const now = new Date();
  if (/\b(yesterday|gotokal|kal)\b/.test(lower)) {
    now.setDate(now.getDate() - 1);
  }
  return now.toISOString();
}

function detectTransferDirection(
  input: string,
  matches: AccountMatch[]
): { from: Account; to: Account } | null {
  if (matches.length < 2) return null;
  const lower = input.toLowerCase();

  // Check preposition immediately before each matched account
  let fromAcc: Account | null = null;
  let toAcc: Account | null = null;

  for (const m of matches) {
    const before = lower.slice(Math.max(0, m.start - 16), m.start);
    if (/\b(from|theke)\s*$/.test(before)) {
      fromAcc = m.account;
    } else if (/\b(to|in|into|te|e)\s*$/.test(before)) {
      toAcc = m.account;
    }
  }

  if (fromAcc && toAcc && fromAcc.id !== toAcc.id) {
    return { from: fromAcc, to: toAcc };
  }

  // Fallback: order of appearance ("transfer 500 onebank bkash")
  return { from: matches[0].account, to: matches[1].account };
}

export function parseTransactionDeterministic(
  rawInput: string,
  accounts: Account[],
  usdToBdtRate: number
): ParsedEntry {
  const input = rawInput.trim().replace(/\s+/g, " ");
  const lower = input.toLowerCase();
  const errors: string[] = [];

  const { amount, originalAmount, originalCurrency } = extractAmountInfo(
    input,
    usdToBdtRate
  );
  const accountMatches = findAccountMatches(input, accounts);
  const occurredAt = detectOccurredAt(input);

  // Check if Transfer
  const hasTransferWord = TRANSFER_KEYWORDS.some((kw) =>
    new RegExp(`\\b${kw}\\b`, "i").test(lower)
  );
  const hasFromAndTo =
    /\b(from|theke)\b/i.test(lower) && /\bto\b/i.test(lower);

  if ((hasTransferWord && accountMatches.length >= 2) || (hasFromAndTo && accountMatches.length >= 2)) {
    const pair = detectTransferDirection(input, accountMatches);

    if (!amount) errors.push("Could not detect transfer amount.");
    if (!pair) errors.push("Mention both source and destination wallets.");
    if (pair && amount && pair.from.balance < amount) {
      errors.push(
        `Insufficient balance in ${pair.from.name} (available: ৳${pair.from.balance.toFixed(2)}).`
      );
    }

    return {
      success: errors.length === 0,
      source: "instant",
      kind: "transfer",
      amount,
      originalAmount,
      originalCurrency,
      accountId: pair?.from.id ?? null,
      accountName: pair?.from.name ?? null,
      fromAccountId: pair?.from.id ?? null,
      fromAccountName: pair?.from.name ?? null,
      toAccountId: pair?.to.id ?? null,
      toAccountName: pair?.to.name ?? null,
      category: "Transfer",
      note: input,
      occurredAt,
      errors,
      confidence: errors.length === 0 ? 0.96 : 0.45,
    };
  }

  // Regular Income or Expense
  let kind: TransactionKind | null = null;
  if (INCOME_KEYWORDS.some((kw) => new RegExp(`\\b${kw}\\b`, "i").test(lower))) {
    kind = "income";
  } else if (
    EXPENSE_KEYWORDS.some((kw) => new RegExp(`\\b${kw}\\b`, "i").test(lower))
  ) {
    kind = "expense";
  } else if (/\bfrom\b/i.test(lower) && accountMatches.length === 1) {
    // e.g. "Coffee 200 from bKash"
    kind = "expense";
  }

  const matchedAccount = accountMatches[0]?.account ?? null;

  if (!amount) errors.push("Could not detect an amount.");
  if (!kind) errors.push("Could not determine if this is income or expense.");
  if (!matchedAccount) {
    errors.push(
      accounts.length > 0
        ? `Could not match a wallet (${accounts.map((a) => a.name).join(", ")}).`
        : "Create a wallet first."
    );
  }
  if (kind === "expense" && matchedAccount && amount && matchedAccount.balance < amount) {
    errors.push(
      `Insufficient balance in ${matchedAccount.name} (available: ৳${matchedAccount.balance.toFixed(2)}).`
    );
  }

  return {
    success: errors.length === 0,
    source: "instant",
    kind,
    amount,
    originalAmount,
    originalCurrency,
    accountId: matchedAccount?.id ?? null,
    accountName: matchedAccount?.name ?? null,
    fromAccountId: null,
    fromAccountName: null,
    toAccountId: null,
    toAccountName: null,
    category: inferCategory(input, kind),
    note: input,
    occurredAt,
    errors,
    confidence: errors.length === 0 ? 0.94 : 0.4,
  };
}

/**
 * Lightweight parser for Cost Estimations ("I will buy a trimmer for 2000 taka from bkash")
 */
export function parseEstimationDeterministic(
  rawInput: string,
  accounts: Account[],
  usdToBdtRate: number
): {
  amount: number | null;
  accountId: string | null;
  accountName: string | null;
  category: string;
  description: string;
} {
  const input = rawInput.trim().replace(/\s+/g, " ");
  const { amount } = extractAmountInfo(input, usdToBdtRate);
  const matches = findAccountMatches(input, accounts);
  const account = matches[0]?.account ?? null;

  return {
    amount,
    accountId: account?.id ?? null,
    accountName: account?.name ?? null,
    category: inferCategory(input, "expense"),
    description: input,
  };
}
