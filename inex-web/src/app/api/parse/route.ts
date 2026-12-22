import { NextResponse, type NextRequest } from "next/server";
import { generateText, Output } from "ai";
import { google } from "@ai-sdk/google";
import { z } from "zod";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { parseTransactionDeterministic } from "@/lib/parser/deterministic";
import { DEFAULT_CATEGORIES, type Account, type ParsedEntry } from "@/types/database";

// Simple per-user in-memory sliding window rate limit (15 requests / 60s)
const rateLimitMap = new Map<string, number[]>();
const RATE_LIMIT_MAX = 15;
const RATE_LIMIT_WINDOW_MS = 60_000;

function checkRateLimit(userId: string): boolean {
  const now = Date.now();
  const timestamps = (rateLimitMap.get(userId) ?? []).filter(
    (t) => now - t < RATE_LIMIT_WINDOW_MS
  );
  if (timestamps.length >= RATE_LIMIT_MAX) {
    rateLimitMap.set(userId, timestamps);
    return false;
  }
  timestamps.push(now);
  rateLimitMap.set(userId, timestamps);
  return true;
}

const requestSchema = z.object({
  message: z.string().trim().min(1).max(500),
  forceAi: z.boolean().optional().default(false),
});

const aiOutputSchema = z.object({
  kind: z.enum(["income", "expense", "transfer"]),
  amount: z.number().positive(),
  currency: z.enum(["BDT", "USD"]).default("BDT"),
  accountName: z.string().nullable(),
  fromAccountName: z.string().nullable(),
  toAccountName: z.string().nullable(),
  category: z.string(),
  cleanNote: z.string(),
  daysAgo: z.number().int().min(0).max(365).default(0),
});

function hasAiProviderConfigured(): "gateway" | "google" | null {
  if (process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN) {
    return "gateway";
  }
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return "google";
  }
  return null;
}

function matchAccountByName(name: string | null, accounts: Account[]): Account | null {
  if (!name) return null;
  const target = name.trim().toLowerCase();
  return (
    accounts.find((a) => a.name.toLowerCase() === target) ??
    accounts.find(
      (a) =>
        a.name.toLowerCase().includes(target) ||
        target.includes(a.name.toLowerCase())
    ) ??
    null
  );
}

export async function POST(request: NextRequest) {
  const user = await getAuthUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!checkRateLimit(user.id)) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Please wait a moment and try again." },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsedReq = requestSchema.safeParse(body);
  if (!parsedReq.success) {
    return NextResponse.json(
      { error: parsedReq.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  // Strip basic HTML tags for defense-in-depth
  const cleanMessage = parsedReq.data.message.replace(/<[^>]*>/g, "").trim();

  const supabase = await createClient();
  const [accountsRes, profileRes] = await Promise.all([
    supabase
      .from("accounts")
      .select("*")
      .eq("user_id", user.id)
      .eq("is_archived", false)
      .returns<Account[]>(),
    supabase
      .from("profiles")
      .select("usd_to_bdt_rate")
      .eq("id", user.id)
      .maybeSingle(),
  ]);

  const accounts = (accountsRes.data ?? []).map((a) => ({
    ...a,
    balance: Number(a.balance),
  }));
  const usdToBdtRate = Number(profileRes.data?.usd_to_bdt_rate ?? 120);

  // 1. Always run instant 0ms deterministic parser first
  const instantResult = parseTransactionDeterministic(
    cleanMessage,
    accounts,
    usdToBdtRate
  );

  const aiMode = hasAiProviderConfigured();

  // If instant parser succeeded and user didn't explicitly request AI, return immediately!
  if (instantResult.success && !parsedReq.data.forceAi) {
    return NextResponse.json({
      result: instantResult,
      aiAvailable: Boolean(aiMode),
    });
  }

  // 2. Optional Gemini AI Fallback for messy / Banglish / ambiguous sentences
  if (!aiMode) {
    return NextResponse.json({
      result: instantResult,
      aiAvailable: false,
    });
  }

  try {
    const modelName = process.env.GEMINI_MODEL || "gemini-2.5-flash";
    const model =
      aiMode === "gateway"
        ? `google/${modelName}`
        : google(modelName);

    const walletList = accounts
      .map((a) => `${a.name} (${a.currency}, balance: ৳${a.balance.toFixed(2)})`)
      .join("; ");

    const { output } = await generateText({
      model,
      output: Output.object({ schema: aiOutputSchema }),
      system: [
        "You extract structured personal finance transactions from English, Bangla, or Banglish messages.",
        `User's wallets: ${walletList || "None"}.`,
        `Allowed categories: ${DEFAULT_CATEGORIES.join(", ")}, Transfer.`,
        "Always match accountName/fromAccountName/toAccountName to the exact wallet name from the user's wallets list when possible.",
        "If the user says dollar / USD / $, set currency to USD and keep amount as the raw USD number.",
        "Otherwise set currency to BDT.",
      ].join("\n"),
      prompt: cleanMessage,
    });

    const isUsd = output.currency === "USD";
    const amountBdt = isUsd
      ? Number((output.amount * usdToBdtRate).toFixed(2))
      : Number(output.amount.toFixed(2));

    const occurredDate = new Date();
    if (output.daysAgo > 0) {
      occurredDate.setDate(occurredDate.getDate() - output.daysAgo);
    }

    const errors: string[] = [];

    if (output.kind === "transfer") {
      const fromAcc = matchAccountByName(output.fromAccountName, accounts);
      const toAcc = matchAccountByName(output.toAccountName, accounts);
      if (!fromAcc) errors.push("Could not identify source wallet.");
      if (!toAcc) errors.push("Could not identify destination wallet.");
      if (fromAcc && toAcc && fromAcc.id === toAcc.id) {
        errors.push("Cannot transfer to the same wallet.");
      }
      if (fromAcc && fromAcc.balance < amountBdt) {
        errors.push(`Insufficient balance in ${fromAcc.name}.`);
      }

      const aiResult: ParsedEntry = {
        success: errors.length === 0,
        source: "ai",
        kind: "transfer",
        amount: amountBdt,
        originalAmount: isUsd ? output.amount : null,
        originalCurrency: isUsd ? "USD" : null,
        accountId: fromAcc?.id ?? null,
        accountName: fromAcc?.name ?? null,
        fromAccountId: fromAcc?.id ?? null,
        fromAccountName: fromAcc?.name ?? null,
        toAccountId: toAcc?.id ?? null,
        toAccountName: toAcc?.name ?? null,
        category: "Transfer",
        note: output.cleanNote || cleanMessage,
        occurredAt: occurredDate.toISOString(),
        errors,
        confidence: errors.length === 0 ? 0.92 : 0.5,
      };
      return NextResponse.json({ result: aiResult, aiAvailable: true });
    }

    const acc = matchAccountByName(output.accountName, accounts);
    if (!acc) errors.push("Could not match one of your wallets.");
    if (output.kind === "expense" && acc && acc.balance < amountBdt) {
      errors.push(`Insufficient balance in ${acc.name}.`);
    }

    const aiResult: ParsedEntry = {
      success: errors.length === 0,
      source: "ai",
      kind: output.kind,
      amount: amountBdt,
      originalAmount: isUsd ? output.amount : null,
      originalCurrency: isUsd ? "USD" : null,
      accountId: acc?.id ?? null,
      accountName: acc?.name ?? null,
      fromAccountId: null,
      fromAccountName: null,
      toAccountId: null,
      toAccountName: null,
      category: output.category || "General",
      note: output.cleanNote || cleanMessage,
      occurredAt: occurredDate.toISOString(),
      errors,
      confidence: errors.length === 0 ? 0.92 : 0.5,
    };

    return NextResponse.json({ result: aiResult, aiAvailable: true });
  } catch (err) {
    console.error("[parse/route] Gemini fallback failed:", err);
    return NextResponse.json({
      result: instantResult,
      aiAvailable: true,
      warning: "AI parser temporarily unavailable; showing instant parse result.",
    });
  }
}
