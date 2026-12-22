import { NextResponse, type NextRequest } from "next/server";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { escapeCsvCell } from "@/lib/utils";
import type { TransactionWithAccounts } from "@/types/database";

export async function GET(request: NextRequest) {
  const user = await getAuthUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sp = request.nextUrl.searchParams;
  const supabase = await createClient();

  let query = supabase
    .from("transactions")
    .select(
      "*, account:accounts!transactions_account_id_fkey(id,name,currency,color,account_type), counterparty_account:accounts!transactions_counterparty_account_id_fkey(id,name,currency,color)"
    )
    .eq("user_id", user.id)
    .order("occurred_at", { ascending: false });

  const accountId = sp.get("accountId");
  const kind = sp.get("kind");
  const category = sp.get("category");
  const startDate = sp.get("startDate");
  const endDate = sp.get("endDate");
  const q = sp.get("q");

  if (accountId) query = query.eq("account_id", accountId);
  if (kind && ["income", "expense", "transfer"].includes(kind)) {
    query = query.eq("kind", kind);
  }
  if (category) query = query.eq("category", category);
  if (startDate) query = query.gte("occurred_at", `${startDate}T00:00:00.000Z`);
  if (endDate) query = query.lte("occurred_at", `${endDate}T23:59:59.999Z`);
  if (q) query = query.ilike("note", `%${q.trim()}%`);

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = (data as TransactionWithAccounts[] | null) ?? [];
  const headers = [
    "Date",
    "Type",
    "Direction",
    "Wallet",
    "Counterparty",
    "Category",
    "Amount (BDT)",
    "Original Amount",
    "Original Currency",
    "Note",
  ];

  const csvLines = [
    headers.join(","),
    ...rows.map((r) =>
      [
        new Date(r.occurred_at).toISOString(),
        r.kind,
        r.direction,
        r.account?.name ?? "",
        r.counterparty_account?.name ?? "",
        r.category,
        Number(r.amount).toFixed(2),
        r.original_amount ?? "",
        r.original_currency ?? "",
        r.note ?? "",
      ]
        .map(escapeCsvCell)
        .join(",")
    ),
  ];

  const filename = `inex-transactions-${new Date().toISOString().slice(0, 10)}.csv`;

  return new NextResponse(csvLines.join("\r\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
