"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import type { AccountType, CurrencyCode } from "@/types/database";

export type ActionResult<T = void> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; error: string };

const currencyEnum = z.enum(["BDT", "USD", "EUR", "GBP", "INR"]);
const accountTypeEnum = z.enum([
  "cash",
  "mobile_wallet",
  "bank",
  "card",
  "freelance",
  "savings",
  "other",
]);

function revalidateAll() {
  revalidatePath("/");
  revalidatePath("/transactions");
  revalidatePath("/accounts");
  revalidatePath("/estimations");
  revalidatePath("/settings");
}

/* ---------------- Onboarding ---------------- */

const onboardingSchema = z.object({
  accounts: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(100),
        balance: z.coerce.number().min(0),
        account_type: accountTypeEnum.default("bank"),
        currency: currencyEnum.default("BDT"),
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#4f46e5"),
      })
    )
    .min(1, "Add at least one wallet to get started"),
  usdToBdtRate: z.coerce.number().positive().default(120),
});

export async function completeOnboardingAction(
  input: z.infer<typeof onboardingSchema>
): Promise<ActionResult> {
  const user = await getAuthUser();
  if (!user) return { ok: false, error: "Please sign in first." };

  const parsed = onboardingSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const supabase = await createClient();
  const rate = parsed.data.usdToBdtRate;

  const rows = parsed.data.accounts.map((acc) => ({
    user_id: user.id,
    name: acc.name,
    account_type: acc.account_type,
    currency: acc.currency,
    balance:
      acc.currency === "USD"
        ? Number((acc.balance * rate).toFixed(2))
        : Number(acc.balance.toFixed(2)),
    color: acc.color,
  }));

  const { error: accErr } = await supabase.from("accounts").insert(rows);
  if (accErr) return { ok: false, error: accErr.message };

  const { error: profErr } = await supabase.from("profiles").upsert({
    id: user.id,
    usd_to_bdt_rate: rate,
    onboarding_completed: true,
  });
  if (profErr) return { ok: false, error: profErr.message };

  revalidateAll();
  return { ok: true, message: "Wallets created successfully!" };
}

/* ---------------- Accounts ---------------- */

const accountSchema = z.object({
  name: z.string().trim().min(1, "Wallet name is required").max(100),
  account_type: accountTypeEnum.default("bank"),
  currency: currencyEnum.default("BDT"),
  balance: z.coerce.number().min(0, "Balance cannot be negative"),
  inputCurrency: currencyEnum.optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#4f46e5"),
});

export async function createAccountAction(
  input: z.infer<typeof accountSchema>
): Promise<ActionResult> {
  const user = await getAuthUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const parsed = accountSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const supabase = await createClient();
  let finalBalance = parsed.data.balance;

  if (parsed.data.inputCurrency === "USD") {
    const { data: prof } = await supabase
      .from("profiles")
      .select("usd_to_bdt_rate")
      .eq("id", user.id)
      .maybeSingle();
    const rate = Number(prof?.usd_to_bdt_rate ?? 120);
    finalBalance = Number((parsed.data.balance * rate).toFixed(2));
  }

  const { error } = await supabase.from("accounts").insert({
    user_id: user.id,
    name: parsed.data.name,
    account_type: parsed.data.account_type,
    currency: parsed.data.currency,
    balance: Number(finalBalance.toFixed(2)),
    color: parsed.data.color,
  });

  if (error) {
    if (error.code === "23505") {
      return { ok: false, error: "You already have a wallet with that name." };
    }
    return { ok: false, error: error.message };
  }

  // Mark onboarding complete if user creates first account directly
  await supabase
    .from("profiles")
    .update({ onboarding_completed: true })
    .eq("id", user.id);

  revalidateAll();
  return { ok: true, message: `Wallet "${parsed.data.name}" created.` };
}

export async function updateAccountAction(
  id: string,
  input: z.infer<typeof accountSchema>
): Promise<ActionResult> {
  const user = await getAuthUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const parsed = accountSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const supabase = await createClient();
  let finalBalance = parsed.data.balance;

  if (parsed.data.inputCurrency === "USD") {
    const { data: prof } = await supabase
      .from("profiles")
      .select("usd_to_bdt_rate")
      .eq("id", user.id)
      .maybeSingle();
    const rate = Number(prof?.usd_to_bdt_rate ?? 120);
    finalBalance = Number((parsed.data.balance * rate).toFixed(2));
  }

  const { error } = await supabase
    .from("accounts")
    .update({
      name: parsed.data.name,
      account_type: parsed.data.account_type,
      currency: parsed.data.currency,
      balance: Number(finalBalance.toFixed(2)),
      color: parsed.data.color,
    })
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) {
    if (error.code === "23505") {
      return { ok: false, error: "Another wallet already uses that name." };
    }
    return { ok: false, error: error.message };
  }

  revalidateAll();
  return { ok: true, message: "Wallet updated." };
}

export async function deleteAccountAction(id: string): Promise<ActionResult> {
  const user = await getAuthUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("accounts")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) return { ok: false, error: error.message };

  revalidateAll();
  return { ok: true, message: "Wallet deleted." };
}

/* ---------------- Transactions (Atomic RPCs) ---------------- */

const recordTxSchema = z.object({
  accountId: z.string().uuid("Select a valid wallet"),
  kind: z.enum(["income", "expense"]),
  amount: z.coerce.number().positive("Amount must be greater than zero"),
  category: z.string().trim().min(1).max(60).default("General"),
  note: z.string().trim().max(500).optional().default(""),
  occurredAt: z.string().optional(),
  originalAmount: z.coerce.number().positive().nullable().optional(),
  originalCurrency: currencyEnum.nullable().optional(),
});

export async function createTransactionAction(
  input: z.infer<typeof recordTxSchema>
): Promise<ActionResult> {
  const user = await getAuthUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const parsed = recordTxSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid transaction." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("record_transaction", {
    p_account_id: parsed.data.accountId,
    p_kind: parsed.data.kind,
    p_amount: Number(parsed.data.amount.toFixed(2)),
    p_category: parsed.data.category,
    p_note: parsed.data.note || null,
    p_occurred_at: parsed.data.occurredAt || new Date().toISOString(),
    p_original_amount: parsed.data.originalAmount ?? null,
    p_original_currency: parsed.data.originalCurrency ?? null,
  });

  if (error) return { ok: false, error: error.message };

  revalidateAll();
  return { ok: true, message: "Transaction saved!" };
}

const updateTxSchema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid(),
  kind: z.enum(["income", "expense"]),
  amount: z.coerce.number().positive(),
  category: z.string().trim().min(1).max(60),
  note: z.string().trim().max(500).optional().default(""),
  occurredAt: z.string().optional(),
});

export async function updateTransactionAction(
  input: z.infer<typeof updateTxSchema>
): Promise<ActionResult> {
  const user = await getAuthUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const parsed = updateTxSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_transaction_atomic", {
    p_transaction_id: parsed.data.id,
    p_account_id: parsed.data.accountId,
    p_kind: parsed.data.kind,
    p_amount: Number(parsed.data.amount.toFixed(2)),
    p_category: parsed.data.category,
    p_note: parsed.data.note || null,
    p_occurred_at: parsed.data.occurredAt || null,
  });

  if (error) return { ok: false, error: error.message };

  revalidateAll();
  return { ok: true, message: "Transaction updated & balance adjusted." };
}

export async function deleteTransactionAction(id: string): Promise<ActionResult> {
  const user = await getAuthUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_transaction_atomic", {
    p_transaction_id: id,
  });

  if (error) return { ok: false, error: error.message };

  revalidateAll();
  return { ok: true, message: "Transaction deleted & balance restored." };
}

/* ---------------- Transfers (Atomic Linked Pair) ---------------- */

const transferSchema = z
  .object({
    fromAccountId: z.string().uuid("Select source wallet"),
    toAccountId: z.string().uuid("Select destination wallet"),
    amount: z.coerce.number().positive("Amount must be greater than zero"),
    note: z.string().trim().max(500).optional().default(""),
    occurredAt: z.string().optional(),
  })
  .refine((d) => d.fromAccountId !== d.toAccountId, {
    message: "Source and destination wallets must be different.",
  });

export async function createTransferAction(
  input: z.infer<typeof transferSchema>
): Promise<ActionResult> {
  const user = await getAuthUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const parsed = transferSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid transfer." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("record_transfer", {
    p_from_account_id: parsed.data.fromAccountId,
    p_to_account_id: parsed.data.toAccountId,
    p_amount: Number(parsed.data.amount.toFixed(2)),
    p_note: parsed.data.note || null,
    p_occurred_at: parsed.data.occurredAt || new Date().toISOString(),
  });

  if (error) return { ok: false, error: error.message };

  revalidateAll();
  return { ok: true, message: "Transfer completed!" };
}

/* ---------------- Cost Estimations ---------------- */

const estimationSchema = z.object({
  accountId: z.string().uuid().nullable().optional(),
  amount: z.coerce.number().positive("Amount must be greater than zero"),
  category: z.string().trim().min(1).max(60).default("Planned"),
  description: z.string().trim().min(1, "Description is required").max(500),
  dueDate: z.string().nullable().optional(),
});

export async function createEstimationAction(
  input: z.infer<typeof estimationSchema>
): Promise<ActionResult> {
  const user = await getAuthUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const parsed = estimationSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid planned cost." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("cost_estimations").insert({
    user_id: user.id,
    account_id: parsed.data.accountId || null,
    amount: Number(parsed.data.amount.toFixed(2)),
    category: parsed.data.category,
    description: parsed.data.description,
    due_date: parsed.data.dueDate || null,
    status: "planned",
  });

  if (error) return { ok: false, error: error.message };

  revalidateAll();
  return { ok: true, message: "Planned expense added." };
}

export async function deleteEstimationAction(id: string): Promise<ActionResult> {
  const user = await getAuthUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("cost_estimations")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) return { ok: false, error: error.message };

  revalidateAll();
  return { ok: true, message: "Planned expense removed." };
}

export async function markEstimationPaidAction(
  estimationId: string,
  accountId: string
): Promise<ActionResult> {
  const user = await getAuthUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("convert_estimation_to_transaction", {
    p_estimation_id: estimationId,
    p_account_id: accountId,
  });

  if (error) return { ok: false, error: error.message };

  revalidateAll();
  return { ok: true, message: "Marked as paid & logged as expense!" };
}

/* ---------------- Profile Settings ---------------- */

const settingsSchema = z.object({
  fullName: z.string().trim().max(120).optional(),
  baseCurrency: currencyEnum.default("BDT"),
  usdToBdtRate: z.coerce.number().positive("Exchange rate must be positive"),
});

export async function updateProfileSettingsAction(
  input: z.infer<typeof settingsSchema>
): Promise<ActionResult> {
  const user = await getAuthUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid settings." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .upsert({
      id: user.id,
      full_name: parsed.data.fullName || null,
      base_currency: parsed.data.baseCurrency,
      usd_to_bdt_rate: parsed.data.usdToBdtRate,
    });

  if (error) return { ok: false, error: error.message };

  revalidateAll();
  return { ok: true, message: "Preferences updated." };
}

/* ---------------- Authenticated In-App Legacy Backup Importer ---------------- */

const legacyBackupSchema = z.object({
  accounts: z.array(
    z.object({
      id: z.union([z.number(), z.string()]),
      name: z.string(),
      balance: z.coerce.number(),
      created_at: z.string().nullable().optional(),
      updated_at: z.string().nullable().optional(),
    })
  ),
  transactions: z
    .array(
      z.object({
        id: z.union([z.number(), z.string()]),
        account_id: z.union([z.number(), z.string()]),
        type: z.string(),
        amount: z.coerce.number(),
        note: z.string().nullable().optional(),
        created_at: z.string().nullable().optional(),
        updated_at: z.string().nullable().optional(),
      })
    )
    .default([]),
  cost_estimations: z
    .array(
      z.object({
        account_id: z.union([z.number(), z.string()]).nullable().optional(),
        amount: z.coerce.number(),
        description: z.string(),
        created_at: z.string().nullable().optional(),
      })
    )
    .default([]),
  settings: z
    .array(z.object({ key: z.string(), value: z.string().nullable() }))
    .default([]),
});

function inferLegacyAccountMeta(name: string): {
  account_type: AccountType;
  currency: CurrencyCode;
  color: string;
} {
  const lower = name.toLowerCase();
  if (/(bkash|nagad|rocket)/.test(lower))
    return { account_type: "mobile_wallet", currency: "BDT", color: "#e11d48" };
  if (/(upay|card)/.test(lower))
    return { account_type: "card", currency: "BDT", color: "#f59e0b" };
  if (/(payoneer|wise|paypal)/.test(lower))
    return { account_type: "freelance", currency: "USD", color: "#0ea5e9" };
  if (/bank/.test(lower))
    return { account_type: "bank", currency: "BDT", color: "#4f46e5" };
  if (/(cash|moneybag|pocket|wallet)/.test(lower))
    return { account_type: "cash", currency: "BDT", color: "#059669" };
  return { account_type: "other", currency: "BDT", color: "#6366f1" };
}

function inferLegacyCategory(note: string, kind: string): string {
  if (kind === "transfer") return "Transfer";
  const n = note.toLowerCase();
  if (kind === "income") {
    if (/(salary|project|client|freelance)/.test(n)) return "Freelance & Work";
    if (/(salami|gift|eid)/.test(n)) return "Gifts & Bonus";
    if (/(back|return|refund)/.test(n)) return "Reimbursement";
    return "Income";
  }
  if (/(food|rice|lunch|dinner|breakfast|icecream|ice cream|coke|tea|coffee|restaurant|snack|biryani|pizza|burger|picnic)/.test(n)) return "Food & Dining";
  if (/(domain|hosting|spotify|netflix|wifi|internet|recharge|minitue|minute|data|steam|subscription|server|vps|ai)/.test(n)) return "Tech & Subscriptions";
  if (/(shirt|tshirt|pajama|jacket|jersey|shoe|pant|cloth|dress|watch|trimmer|shopping)/.test(n)) return "Shopping";
  if (/(haircut|salon|medicine|doctor|health|gym)/.test(n)) return "Personal Care";
  if (/(gift|mrg|wedding|birthday|donate)/.test(n)) return "Gifts";
  if (/(bus|rickshaw|uber|pathao|vehicle|fare|fuel|petrol|transport|ticket)/.test(n)) return "Transport";
  if (/(ieee|book|course|tuition|exam|university|college|fee|membership)/.test(n)) return "Education & Fees";
  return "General";
}

function normalizeTs(ts?: string | null): string {
  if (!ts) return new Date().toISOString();
  return ts.includes("T") ? ts : `${ts.replace(" ", "T")}Z`;
}

export async function importLegacyBackupAction(
  rawJson: unknown
): Promise<
  ActionResult<{
    accountsImported: number;
    transactionsImported: number;
    transfersPaired: number;
    totalBalance: number;
  }>
> {
  const user = await getAuthUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const parsed = legacyBackupSchema.safeParse(rawJson);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Invalid backup JSON structure. Export from database.sqlite first.",
    };
  }

  const supabase = await createClient();
  const { count: existingCount } = await supabase
    .from("accounts")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("is_archived", false);

  if (existingCount && existingCount > 0) {
    return {
      ok: false,
      error: `Your account already has ${existingCount} wallet(s). Import into a fresh account to avoid duplicates.`,
    };
  }

  const realAccounts = parsed.data.accounts.filter(
    (a) => a.name.trim().toLowerCase() !== "main"
  );

  const legacyMap = new Map<
    string,
    { id: string; name: string; balance: number }
  >();

  const accountRows = realAccounts.map((a) => {
    const id = crypto.randomUUID();
    const meta = inferLegacyAccountMeta(a.name);
    const balance = Number(Number(a.balance).toFixed(2));
    legacyMap.set(String(a.id), { id, name: a.name.trim(), balance });
    return {
      id,
      user_id: user.id,
      name: a.name.trim(),
      account_type: meta.account_type,
      currency: meta.currency,
      balance,
      color: meta.color,
      created_at: normalizeTs(a.created_at),
      updated_at: normalizeTs(a.updated_at),
    };
  });

  const usedIds = new Set<string>();
  const txRows: Record<string, unknown>[] = [];
  let transfersPaired = 0;

  const sorted = [...parsed.data.transactions].sort(
    (a, b) => Number(a.id) - Number(b.id)
  );

  for (const row of sorted) {
    const rid = String(row.id);
    if (usedIds.has(rid)) continue;
    const acc = legacyMap.get(String(row.account_id));
    if (!acc) continue;

    const amount = Number(Number(row.amount).toFixed(2));
    const note = (row.note ?? "").trim();
    const isTransferOut =
      row.type === "expense" && /\(Transfer to /i.test(note);

    if (isTransferOut) {
      const rowMs = Date.parse(normalizeTs(row.created_at));
      const partner = sorted.find(
        (c) =>
          !usedIds.has(String(c.id)) &&
          String(c.id) !== rid &&
          c.type === "income" &&
          Math.abs(Date.parse(normalizeTs(c.created_at)) - rowMs) <= 5000 &&
          Math.abs(Number(c.amount) - amount) < 0.01 &&
          /\(Transfer from /i.test(c.note ?? "")
      );

      if (partner && legacyMap.has(String(partner.account_id))) {
        const partnerAcc = legacyMap.get(String(partner.account_id))!;
        const groupId = crypto.randomUUID();
        const cleanNote = note
          .replace(/\s*\(Transfer (?:to|from) [^)]+\)/gi, "")
          .trim();

        usedIds.add(rid);
        usedIds.add(String(partner.id));
        transfersPaired++;

        txRows.push(
          {
            id: crypto.randomUUID(),
            user_id: user.id,
            account_id: acc.id,
            kind: "transfer",
            direction: "out",
            amount,
            category: "Transfer",
            note: cleanNote || `Transfer to ${partnerAcc.name}`,
            transfer_group_id: groupId,
            counterparty_account_id: partnerAcc.id,
            occurred_at: normalizeTs(row.created_at),
            created_at: normalizeTs(row.created_at),
          },
          {
            id: crypto.randomUUID(),
            user_id: user.id,
            account_id: partnerAcc.id,
            kind: "transfer",
            direction: "in",
            amount,
            category: "Transfer",
            note: cleanNote || `Transfer from ${acc.name}`,
            transfer_group_id: groupId,
            counterparty_account_id: acc.id,
            occurred_at: normalizeTs(partner.created_at),
            created_at: normalizeTs(partner.created_at),
          }
        );
        continue;
      }
    }

    usedIds.add(rid);
    const isOrphanTransfer = /\(Transfer (?:to|from) /i.test(note);
    const kind = isOrphanTransfer
      ? "transfer"
      : row.type === "income"
      ? "income"
      : "expense";
    const direction = row.type === "income" ? "in" : "out";
    const cleanNote = isOrphanTransfer
      ? note.replace(/\s*\(Transfer (?:to|from) [^)]+\)/gi, "").trim()
      : note;

    txRows.push({
      id: crypto.randomUUID(),
      user_id: user.id,
      account_id: acc.id,
      kind,
      direction,
      amount,
      category: inferLegacyCategory(cleanNote, kind),
      note: cleanNote || null,
      transfer_group_id: null,
      counterparty_account_id: null,
      occurred_at: normalizeTs(row.created_at),
      created_at: normalizeTs(row.created_at),
    });
  }

  const rateSetting = parsed.data.settings.find(
    (s) => s.key === "usd_to_bdt_rate"
  );
  const rate = rateSetting?.value ? Number(rateSetting.value) : 120;

  const { error: profErr } = await supabase.from("profiles").upsert({
    id: user.id,
    base_currency: "BDT",
    usd_to_bdt_rate: rate > 0 ? rate : 120,
    onboarding_completed: true,
  });
  if (profErr) return { ok: false, error: profErr.message };

  const { error: accErr } = await supabase.from("accounts").insert(accountRows);
  if (accErr) return { ok: false, error: accErr.message };

  for (let i = 0; i < txRows.length; i += 100) {
    const { error: txErr } = await supabase
      .from("transactions")
      .insert(txRows.slice(i, i + 100));
    if (txErr) return { ok: false, error: txErr.message };
  }

  if (parsed.data.cost_estimations.length > 0) {
    const estRows = parsed.data.cost_estimations.map((e) => ({
      user_id: user.id,
      account_id: e.account_id
        ? legacyMap.get(String(e.account_id))?.id ?? null
        : null,
      amount: Number(Number(e.amount).toFixed(2)),
      category: inferLegacyCategory(e.description, "expense"),
      description: e.description.trim(),
      status: "planned",
      created_at: normalizeTs(e.created_at),
    }));
    const { error: estErr } = await supabase
      .from("cost_estimations")
      .insert(estRows);
    if (estErr) return { ok: false, error: estErr.message };
  }

  const totalBalance = Number(
    accountRows.reduce((s, a) => s + a.balance, 0).toFixed(2)
  );

  revalidateAll();
  return {
    ok: true,
    message: `Imported ${accountRows.length} wallets and ${txRows.length} transactions!`,
    data: {
      accountsImported: accountRows.length,
      transactionsImported: txRows.length,
      transfersPaired,
      totalBalance,
    },
  };
}
