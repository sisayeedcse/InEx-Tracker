// Quick parser verification script (run with `npx tsx` or Node strip-types)
import assert from "node:assert/strict";
import { parseTransactionDeterministic, parseEstimationDeterministic } from "../src/lib/parser/deterministic.ts";

const mockAccounts = [
  { id: "1", user_id: "u", name: "bKash", account_type: "mobile_wallet", currency: "BDT", balance: 1200, color: "#e11d48", is_archived: false, created_at: "", updated_at: "" },
  { id: "2", user_id: "u", name: "Upay Card", account_type: "card", currency: "BDT", balance: 9540.42, color: "#f59e0b", is_archived: false, created_at: "", updated_at: "" },
  { id: "3", user_id: "u", name: "Payoneer", account_type: "freelance", currency: "USD", balance: 5000, color: "#0ea5e9", is_archived: false, created_at: "", updated_at: "" },
  { id: "4", user_id: "u", name: "OneBank", account_type: "bank", currency: "BDT", balance: 8807.11, color: "#4f46e5", is_archived: false, created_at: "", updated_at: "" },
  { id: "5", user_id: "u", name: "Personal MoneyBag", account_type: "cash", currency: "BDT", balance: 800, color: "#059669", is_archived: false, created_at: "", updated_at: "" },
];

const RATE = 118.71;

// 1. Multi-word account expense
const r1 = parseTransactionDeterministic("bought a jacket of 500 taka from personal moneybag", mockAccounts, RATE);
assert.equal(r1.success, true, `r1 failed: ${r1.errors}`);
assert.equal(r1.kind, "expense");
assert.equal(r1.amount, 500);
assert.equal(r1.accountName, "Personal MoneyBag");
assert.equal(r1.category, "Shopping");

// 2. USD income conversion
const r2 = parseTransactionDeterministic("I got 70 dollar in payoneer", mockAccounts, RATE);
assert.equal(r2.success, true, `r2 failed: ${r2.errors}`);
assert.equal(r2.kind, "income");
assert.equal(r2.originalCurrency, "USD");
assert.equal(r2.originalAmount, 70);
assert.equal(r2.amount, Number((70 * RATE).toFixed(2)));
assert.equal(r2.accountName, "Payoneer");

// 3. Multi-word transfer (from OneBank to Personal MoneyBag)
const r3 = parseTransactionDeterministic("I transferred 2000 taka from OneBank to personal Moneybag", mockAccounts, RATE);
assert.equal(r3.success, true, `r3 failed: ${r3.errors}`);
assert.equal(r3.kind, "transfer");
assert.equal(r3.amount, 2000);
assert.equal(r3.fromAccountName, "OneBank");
assert.equal(r3.toAccountName, "Personal MoneyBag");

// 4. Short token transfer (payoneer -> upay)
const r4 = parseTransactionDeterministic("transferred 957.10 taka from payoneer to upay", mockAccounts, RATE);
assert.equal(r4.success, true, `r4 failed: ${r4.errors}`);
assert.equal(r4.kind, "transfer");
assert.equal(r4.fromAccountName, "Payoneer");
assert.equal(r4.toAccountName, "Upay Card");

// 5. Banglish expense
const r5 = parseTransactionDeterministic("bkash theke 250 taka coffee kinlam", mockAccounts, RATE);
assert.equal(r5.success, true, `r5 failed: ${r5.errors}`);
assert.equal(r5.kind, "expense");
assert.equal(r5.accountName, "bKash");
assert.equal(r5.category, "Food & Dining");

// 6. Insufficient balance detection
const r6 = parseTransactionDeterministic("bought laptop 50000 from bKash", mockAccounts, RATE);
assert.equal(r6.success, false);
assert.match(r6.errors[0], /Insufficient balance/i);

// 7. Estimation parsing (Overall / no wallet specified)
const r7 = parseEstimationDeterministic("I will buy a trimmer for 2000 taka", mockAccounts, RATE);
assert.equal(r7.amount, 2000);
assert.equal(r7.accountId, null);
assert.equal(r7.category, "Shopping");

console.log("ALL 7 PARSER ASSERTIONS PASSED!");
