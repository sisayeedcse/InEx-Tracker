import { cache } from "react";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import type {
  Account,
  CostEstimation,
  MonthlyCashflow,
  Profile,
  TransactionWithAccounts,
} from "@/types/database";

export const getWorkspaceContext = cache(async () => {
  const user = await getAuthUser();
  if (!user) return null;

  const supabase = await createClient();

  const [profileRes, accountsRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle<Profile>(),
    supabase
      .from("accounts")
      .select("*")
      .eq("user_id", user.id)
      .eq("is_archived", false)
      .order("created_at", { ascending: true })
      .returns<Account[]>(),
  ]);

  let profile = profileRes.data;
  if (!profile) {
    // Auto-create profile if user existed before trigger ran
    const { data: created } = await supabase
      .from("profiles")
      .upsert({ id: user.id, base_currency: "BDT", usd_to_bdt_rate: 120 })
      .select("*")
      .single<Profile>();
    profile = created ?? {
      id: user.id,
      full_name: null,
      avatar_url: null,
      base_currency: "BDT",
      usd_to_bdt_rate: 120,
      onboarding_completed: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  const accounts = (accountsRes.data ?? []).map((a) => ({
    ...a,
    balance: Number(a.balance),
  }));

  return {
    user,
    profile: {
      ...profile,
      usd_to_bdt_rate: Number(profile.usd_to_bdt_rate || 120),
    },
    accounts,
  };
});

export async function getDashboardData() {
  const ctx = await getWorkspaceContext();
  if (!ctx) return null;

  const supabase = await createClient();
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);

  const [recentRes, allTimeRes, monthRes, cashflowRes, plannedRes] =
    await Promise.all([
      supabase
        .from("transactions")
        .select(
          "*, account:accounts!transactions_account_id_fkey(id,name,currency,color,account_type), counterparty_account:accounts!transactions_counterparty_account_id_fkey(id,name,currency,color)"
        )
        .eq("user_id", ctx.user.id)
        .order("occurred_at", { ascending: false })
        .limit(10),
      supabase
        .from("transactions")
        .select("kind, amount, category")
        .eq("user_id", ctx.user.id)
        .in("kind", ["income", "expense"]),
      supabase
        .from("transactions")
        .select("kind, amount, category")
        .eq("user_id", ctx.user.id)
        .in("kind", ["income", "expense"])
        .gte("occurred_at", startOfMonth.toISOString()),
      supabase.rpc("get_monthly_cashflow", { p_months: 6 }),
      supabase
        .from("cost_estimations")
        .select("amount")
        .eq("user_id", ctx.user.id)
        .eq("status", "planned"),
    ]);

  const totalBalance = ctx.accounts.reduce((sum, a) => sum + a.balance, 0);

  let allTimeIncome = 0;
  let allTimeExpense = 0;
  for (const row of allTimeRes.data ?? []) {
    const amt = Number(row.amount);
    if (row.kind === "income") allTimeIncome += amt;
    else if (row.kind === "expense") allTimeExpense += amt;
  }

  let monthIncome = 0;
  let monthExpense = 0;
  const categoryMap = new Map<string, number>();

  for (const row of monthRes.data ?? []) {
    const amt = Number(row.amount);
    if (row.kind === "income") {
      monthIncome += amt;
    } else if (row.kind === "expense") {
      monthExpense += amt;
      categoryMap.set(row.category, (categoryMap.get(row.category) ?? 0) + amt);
    }
  }

  // If no expenses yet this month, fall back to all-time category breakdown so chart stays useful
  if (categoryMap.size === 0) {
    for (const row of allTimeRes.data ?? []) {
      if (row.kind === "expense") {
        categoryMap.set(
          row.category,
          (categoryMap.get(row.category) ?? 0) + Number(row.amount)
        );
      }
    }
  }

  const categoryBreakdown = Array.from(categoryMap.entries())
    .map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);

  const monthlyCashflow: MonthlyCashflow[] = (
    (cashflowRes.data as MonthlyCashflow[] | null) ?? []
  ).map((m) => ({
    ...m,
    income: Number(m.income),
    expense: Number(m.expense),
  }));

  const plannedTotal = (plannedRes.data ?? []).reduce(
    (s, r) => s + Number(r.amount),
    0
  );

  const recentTransactions = (
    (recentRes.data as TransactionWithAccounts[] | null) ?? []
  ).map((t) => ({
    ...t,
    amount: Number(t.amount),
    original_amount:
      t.original_amount !== null ? Number(t.original_amount) : null,
  }));

  return {
    ...ctx,
    totalBalance: Number(totalBalance.toFixed(2)),
    allTimeIncome: Number(allTimeIncome.toFixed(2)),
    allTimeExpense: Number(allTimeExpense.toFixed(2)),
    monthIncome: Number(monthIncome.toFixed(2)),
    monthExpense: Number(monthExpense.toFixed(2)),
    plannedTotal: Number(plannedTotal.toFixed(2)),
    categoryBreakdown,
    categoryScope: monthExpense > 0 ? "this_month" : "all_time",
    monthlyCashflow,
    recentTransactions,
  };
}

export interface TransactionFilters {
  accountId?: string;
  kind?: string;
  category?: string;
  startDate?: string;
  endDate?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

export async function getTransactionsData(filters: TransactionFilters) {
  const ctx = await getWorkspaceContext();
  if (!ctx) return null;

  const supabase = await createClient();
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(10, filters.pageSize ?? 25));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const validKind =
    filters.kind && ["income", "expense", "transfer"].includes(filters.kind)
      ? filters.kind
      : null;
  const trimmedQ = filters.q?.trim() || null;

  let listQuery = supabase
    .from("transactions")
    .select(
      "*, account:accounts!transactions_account_id_fkey(id,name,currency,color,account_type), counterparty_account:accounts!transactions_counterparty_account_id_fkey(id,name,currency,color)",
      { count: "exact" }
    )
    .eq("user_id", ctx.user.id);

  let summaryQuery = supabase
    .from("transactions")
    .select("kind, amount")
    .eq("user_id", ctx.user.id);

  if (filters.accountId) {
    listQuery = listQuery.eq("account_id", filters.accountId);
    summaryQuery = summaryQuery.eq("account_id", filters.accountId);
  }
  if (validKind) {
    listQuery = listQuery.eq("kind", validKind);
    summaryQuery = summaryQuery.eq("kind", validKind);
  }
  if (filters.category) {
    listQuery = listQuery.eq("category", filters.category);
    summaryQuery = summaryQuery.eq("category", filters.category);
  }
  if (filters.startDate) {
    const startIso = `${filters.startDate}T00:00:00.000Z`;
    listQuery = listQuery.gte("occurred_at", startIso);
    summaryQuery = summaryQuery.gte("occurred_at", startIso);
  }
  if (filters.endDate) {
    const endIso = `${filters.endDate}T23:59:59.999Z`;
    listQuery = listQuery.lte("occurred_at", endIso);
    summaryQuery = summaryQuery.lte("occurred_at", endIso);
  }
  if (trimmedQ) {
    const pattern = `%${trimmedQ}%`;
    listQuery = listQuery.ilike("note", pattern);
    summaryQuery = summaryQuery.ilike("note", pattern);
  }

  const [listRes, summaryRes] = await Promise.all([
    listQuery.order("occurred_at", { ascending: false }).range(from, to),
    summaryQuery,
  ]);

  let sumIncome = 0;
  let sumExpense = 0;
  let sumTransfer = 0;
  for (const r of summaryRes.data ?? []) {
    const amt = Number(r.amount);
    if (r.kind === "income") sumIncome += amt;
    else if (r.kind === "expense") sumExpense += amt;
    else if (r.kind === "transfer") sumTransfer += amt / 2; // 2 legs per transfer
  }

  const transactions = (
    (listRes.data as TransactionWithAccounts[] | null) ?? []
  ).map((t) => ({
    ...t,
    amount: Number(t.amount),
    original_amount:
      t.original_amount !== null ? Number(t.original_amount) : null,
  }));

  return {
    ...ctx,
    transactions,
    totalCount: listRes.count ?? 0,
    page,
    pageSize,
    sumIncome: Number(sumIncome.toFixed(2)),
    sumExpense: Number(sumExpense.toFixed(2)),
    sumTransfer: Number(sumTransfer.toFixed(2)),
  };
}

export async function getAccountDetailData(accountId: string) {
  const ctx = await getWorkspaceContext();
  if (!ctx) return null;

  const account = ctx.accounts.find((a) => a.id === accountId);
  if (!account) return { ...ctx, account: null, transactions: [], stats: null };

  const supabase = await createClient();
  const { data } = await supabase
    .from("transactions")
    .select(
      "*, account:accounts!transactions_account_id_fkey(id,name,currency,color,account_type), counterparty_account:accounts!transactions_counterparty_account_id_fkey(id,name,currency,color)"
    )
    .eq("user_id", ctx.user.id)
    .eq("account_id", accountId)
    .order("occurred_at", { ascending: false })
    .limit(100);

  const transactions = (
    (data as TransactionWithAccounts[] | null) ?? []
  ).map((t) => ({
    ...t,
    amount: Number(t.amount),
    original_amount:
      t.original_amount !== null ? Number(t.original_amount) : null,
  }));

  let totalIn = 0;
  let totalOut = 0;
  for (const t of transactions) {
    if (t.direction === "in") totalIn += t.amount;
    else totalOut += t.amount;
  }

  return {
    ...ctx,
    account,
    transactions,
    stats: {
      totalIn: Number(totalIn.toFixed(2)),
      totalOut: Number(totalOut.toFixed(2)),
      txCount: transactions.length,
    },
  };
}

export async function getCostEstimationsData() {
  const ctx = await getWorkspaceContext();
  if (!ctx) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from("cost_estimations")
    .select("*, account:accounts(id,name,color,currency)")
    .eq("user_id", ctx.user.id)
    .order("status", { ascending: true }) // planned first
    .order("created_at", { ascending: false });

  const estimations = ((data as CostEstimation[] | null) ?? []).map((e) => ({
    ...e,
    amount: Number(e.amount),
  }));

  const totalCurrentBalance = ctx.accounts.reduce((s, a) => s + a.balance, 0);
  const totalPlannedCosts = estimations
    .filter((e) => e.status === "planned")
    .reduce((s, e) => s + e.amount, 0);

  return {
    ...ctx,
    estimations,
    totalCurrentBalance: Number(totalCurrentBalance.toFixed(2)),
    totalPlannedCosts: Number(totalPlannedCosts.toFixed(2)),
    projectedBalance: Number((totalCurrentBalance - totalPlannedCosts).toFixed(2)),
  };
}
