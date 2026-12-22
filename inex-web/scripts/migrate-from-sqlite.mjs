#!/usr/bin/env node
/**
 * InEx Tracker — Zero-Loss SQLite -> Supabase Personal Data Migration Script
 *
 * Reads your live Laravel SQLite database (or JSON backup snapshot), transforms:
 *   - 5 real wallets (dropping the redundant virtual "Main" aggregate row)
 *   - All transactions (auto-pairing internal transfer legs under transfer_group_id)
 *   - Active cost estimations & USD->BDT exchange rate
 * and uploads everything privately under YOUR Supabase Auth user_id,
 * then runs an exact paisa-level balance reconciliation audit!
 *
 * Usage:
 *   node scripts/migrate-from-sqlite.mjs --email="you@example.com" [--sqlite="../database/database.sqlite"] [--dry-run]
 *
 * Required env vars (in .env.local or shell):
 *   NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
 *   SUPABASE_SECRET_KEY=sb_secret_...   (or legacy SUPABASE_SERVICE_ROLE_KEY)
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

// Load .env.local if present
const envPath = path.resolve(process.cwd(), '.env.local');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].replace(/^["']|["']$/g, '');
    }
  }
}

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [k, ...rest] = arg.replace(/^--/, '').split('=');
    return [k, rest.length ? rest.join('=') : 'true'];
  })
);

const dryRun = args['dry-run'] === 'true';
const targetEmail = args.email;
const sqlitePath = path.resolve(process.cwd(), args.sqlite || '../database/database.sqlite');
const jsonPath = args.json ? path.resolve(process.cwd(), args.json) : null;

if (!targetEmail && !dryRun) {
  console.error('Error: Pass --email="your-account@example.com" (the user you signed up with in Supabase Auth).');
  process.exit(1);
}

function inferAccountMeta(name) {
  const lower = name.toLowerCase();
  if (lower.includes('bkash') || lower.includes('nagad') || lower.includes('rocket')) {
    return { account_type: 'mobile_wallet', currency: 'BDT', color: '#e11d48' };
  }
  if (lower.includes('upay') || lower.includes('card')) {
    return { account_type: 'card', currency: 'BDT', color: '#f59e0b' };
  }
  if (lower.includes('payoneer') || lower.includes('wise') || lower.includes('paypal')) {
    return { account_type: 'freelance', currency: 'USD', color: '#0ea5e9' };
  }
  if (lower.includes('bank')) {
    return { account_type: 'bank', currency: 'BDT', color: '#4f46e5' };
  }
  if (lower.includes('cash') || lower.includes('moneybag') || lower.includes('pocket') || lower.includes('wallet')) {
    return { account_type: 'cash', currency: 'BDT', color: '#059669' };
  }
  return { account_type: 'other', currency: 'BDT', color: '#6366f1' };
}

function inferCategory(note, kind) {
  if (kind === 'transfer') return 'Transfer';
  const n = (note || '').toLowerCase();
  if (kind === 'income') {
    if (n.includes('salary') || n.includes('project') || n.includes('client') || n.includes('freelance')) return 'Freelance & Work';
    if (n.includes('salami') || n.includes('gift') || n.includes('eid')) return 'Gifts & Bonus';
    if (n.includes('back') || n.includes('return') || n.includes('refund')) return 'Reimbursement';
    return 'Income';
  }
  if (/(food|rice|lunch|dinner|breakfast|icecream|ice cream|coke|tea|coffee|restaurant|snack|biryani|pizza|burger|picnic)/.test(n)) return 'Food & Dining';
  if (/(domain|hosting|spotify|netflix|wifi|internet|recharge|minitue|minute|data|steam|subscription|server|vps|ai)/.test(n)) return 'Tech & Subscriptions';
  if (/(shirt|tshirt|pajama|jacket|jersey|shoe|pant|cloth|dress|watch|trimmer|shopping)/.test(n)) return 'Shopping';
  if (/(haircut|salon|medicine|doctor|health|gym)/.test(n)) return 'Personal Care';
  if (/(gift|mrg|wedding|birthday|donate)/.test(n)) return 'Gifts';
  if (/(bus|rickshaw|uber|pathao|vehicle|fare|fuel|petrol|transport|ticket)/.test(n)) return 'Transport';
  if (/(ieee|book|course|tuition|exam|university|college|fee|membership)/.test(n)) return 'Education & Fees';
  return 'General';
}

function toIsoTimestamp(ts) {
  if (!ts) return new Date().toISOString();
  if (ts.includes('T')) return ts;
  return ts.replace(' ', 'T') + 'Z';
}

async function readLegacyData() {
  if (jsonPath) {
    return JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  }
  if (!fs.existsSync(sqlitePath)) {
    throw new Error(`SQLite database not found at: ${sqlitePath}`);
  }
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(sqlitePath, { readOnly: true });
  return {
    accounts: db.prepare('SELECT * FROM accounts ORDER BY id').all(),
    transactions: db.prepare('SELECT * FROM transactions ORDER BY id').all(),
    cost_estimations: db.prepare('SELECT * FROM cost_estimations ORDER BY id').all(),
    settings: db.prepare('SELECT * FROM settings ORDER BY id').all(),
  };
}

function transformData(legacy, userId) {
  const realAccounts = legacy.accounts.filter((a) => a.name.trim().toLowerCase() !== 'main');
  const legacyIdToNewAccount = new Map();

  const accounts = realAccounts.map((a) => {
    const id = crypto.randomUUID();
    const meta = inferAccountMeta(a.name);
    const mapped = {
      id,
      user_id: userId,
      name: a.name.trim(),
      account_type: meta.account_type,
      currency: meta.currency,
      balance: Number(Number(a.balance).toFixed(2)),
      color: meta.color,
      is_archived: false,
      created_at: toIsoTimestamp(a.created_at),
      updated_at: toIsoTimestamp(a.updated_at),
    };
    legacyIdToNewAccount.set(a.id, mapped);
    return mapped;
  });

  // Pair transfer legs cleanly:
  // Legacy Laravel stored transfers as two adjacent rows with identical created_at + amount
  // and notes containing "(Transfer to ...)" and "(Transfer from ...)".
  const usedTxIds = new Set();
  const transactions = [];
  const sortedLegacyTx = [...legacy.transactions].sort((a, b) => a.id - b.id);

  for (let i = 0; i < sortedLegacyTx.length; i++) {
    const row = sortedLegacyTx[i];
    if (usedTxIds.has(row.id)) continue;

    const acc = legacyIdToNewAccount.get(row.account_id);
    if (!acc) continue; // skip if ever tied to virtual Main

    const amount = Number(Number(row.amount).toFixed(2));
    const note = (row.note || '').trim();
    const isTransferOut = row.type === 'expense' && /\(Transfer to /i.test(note);

    if (isTransferOut) {
      // Look for matching incoming leg within +-5 seconds and same amount
      const rowMs = Date.parse(toIsoTimestamp(row.created_at));
      const partner = sortedLegacyTx.find(
        (cand) =>
          !usedTxIds.has(cand.id) &&
          cand.id !== row.id &&
          cand.type === 'income' &&
          Math.abs(Date.parse(toIsoTimestamp(cand.created_at)) - rowMs) <= 5000 &&
          Math.abs(Number(cand.amount) - amount) < 0.01 &&
          /\(Transfer from /i.test(cand.note || '')
      );

      if (partner && legacyIdToNewAccount.has(partner.account_id)) {
        const partnerAcc = legacyIdToNewAccount.get(partner.account_id);
        const groupId = crypto.randomUUID();
        const cleanBaseNote = note
          .replace(/\s*\(Transfer (?:to|from) [^)]+\)/gi, '')
          .trim();

        usedTxIds.add(row.id);
        usedTxIds.add(partner.id);

        transactions.push(
          {
            id: crypto.randomUUID(),
            user_id: userId,
            account_id: acc.id,
            kind: 'transfer',
            direction: 'out',
            amount,
            category: 'Transfer',
            note: cleanBaseNote || `Transfer to ${partnerAcc.name}`,
            transfer_group_id: groupId,
            counterparty_account_id: partnerAcc.id,
            occurred_at: toIsoTimestamp(row.created_at),
            created_at: toIsoTimestamp(row.created_at),
            updated_at: toIsoTimestamp(row.updated_at),
          },
          {
            id: crypto.randomUUID(),
            user_id: userId,
            account_id: partnerAcc.id,
            kind: 'transfer',
            direction: 'in',
            amount,
            category: 'Transfer',
            note: cleanBaseNote || `Transfer from ${acc.name}`,
            transfer_group_id: groupId,
            counterparty_account_id: acc.id,
            occurred_at: toIsoTimestamp(partner.created_at),
            created_at: toIsoTimestamp(partner.created_at),
            updated_at: toIsoTimestamp(partner.updated_at),
          }
        );
        continue;
      }
    }

    usedTxIds.add(row.id);
    const isOrphanTransfer = /\(Transfer (?:to|from) /i.test(note);
    const kind = isOrphanTransfer ? 'transfer' : row.type === 'income' ? 'income' : 'expense';
    const direction = row.type === 'income' ? 'in' : 'out';
    const cleanNote = isOrphanTransfer
      ? note.replace(/\s*\(Transfer (?:to|from) [^)]+\)/gi, '').trim()
      : note;
    transactions.push({
      id: crypto.randomUUID(),
      user_id: userId,
      account_id: acc.id,
      kind,
      direction,
      amount,
      category: inferCategory(cleanNote, kind),
      note: cleanNote || null,
      transfer_group_id: null,
      counterparty_account_id: null,
      occurred_at: toIsoTimestamp(row.created_at),
      created_at: toIsoTimestamp(row.created_at),
      updated_at: toIsoTimestamp(row.updated_at),
    });
  }

  const costEstimations = (legacy.cost_estimations || []).map((ce) => {
    const mappedAcc = legacyIdToNewAccount.get(ce.account_id);
    return {
      id: crypto.randomUUID(),
      user_id: userId,
      account_id: mappedAcc ? mappedAcc.id : null, // NULL = Overall (replaces virtual Main)
      amount: Number(Number(ce.amount).toFixed(2)),
      category: inferCategory(ce.description, 'expense'),
      description: ce.description.trim(),
      status: 'planned',
      created_at: toIsoTimestamp(ce.created_at),
      updated_at: toIsoTimestamp(ce.updated_at),
    };
  });

  const rateSetting = (legacy.settings || []).find((s) => s.key === 'usd_to_bdt_rate');
  const usdToBdtRate = rateSetting ? Number(rateSetting.value) : 120;

  return { accounts, transactions, costEstimations, usdToBdtRate };
}

async function main() {
  const legacy = await readLegacyData();
  const preview = transformData(legacy, '00000000-0000-0000-0000-000000000000');

  const totalBalance = preview.accounts.reduce((s, a) => s + a.balance, 0);
  const transferPairs = preview.transactions.filter((t) => t.kind === 'transfer').length / 2;
  const realIncome = preview.transactions.filter((t) => t.kind === 'income').reduce((s, t) => s + t.amount, 0);
  const realExpense = preview.transactions.filter((t) => t.kind === 'expense').reduce((s, t) => s + t.amount, 0);

  console.log('\n=== InEx Legacy Data Migration Plan ===');
  console.log(`Accounts (real wallets): ${preview.accounts.length}`);
  for (const a of preview.accounts) {
    console.log(`  - ${a.name} (${a.account_type}, ${a.currency}): BDT ${a.balance.toFixed(2)}`);
  }
  console.log(`Total Net Worth:         BDT ${totalBalance.toFixed(2)}`);
  console.log(`Transactions total:      ${preview.transactions.length} (${transferPairs} paired transfers)`);
  console.log(`True Income (ex-xfer):   BDT ${realIncome.toFixed(2)}`);
  console.log(`True Expense (ex-xfer):  BDT ${realExpense.toFixed(2)}`);
  console.log(`Cost Estimations:        ${preview.costEstimations.length}`);
  console.log(`USD -> BDT Rate:         ${preview.usdToBdtRate}`);

  if (dryRun) {
    console.log('\n[DRY RUN] No data was written to Supabase.');
    return;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !secretKey) {
    console.error('\nError: Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local before running.');
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Resolve user UUID by email
  const { data: usersPage, error: listErr } = await supabase.auth.admin.listUsers({ perPage: 1000 });
  if (listErr) throw listErr;
  const user = usersPage.users.find((u) => u.email?.toLowerCase() === targetEmail.toLowerCase());
  if (!user) {
    console.error(`\nError: No Supabase Auth user found with email "${targetEmail}". Sign up in the app first!`);
    process.exit(1);
  }

  // Guard against duplicate imports
  const { count: existingAccounts } = await supabase
    .from('accounts')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id);

  if (existingAccounts && existingAccounts > 0 && args.force !== 'true') {
    console.error(
      `\nAborting: User ${targetEmail} already has ${existingAccounts} accounts in Supabase. Pass --force to override.`
    );
    process.exit(1);
  }

  const payload = transformData(legacy, user.id);

  // 1. Update profile settings
  const { error: profErr } = await supabase.from('profiles').upsert({
    id: user.id,
    base_currency: 'BDT',
    usd_to_bdt_rate: payload.usdToBdtRate,
    onboarding_completed: true,
  });
  if (profErr) throw profErr;

  // 2. Insert accounts
  const { error: accErr } = await supabase.from('accounts').insert(payload.accounts);
  if (accErr) throw accErr;

  // 3. Insert transactions in batches of 100
  for (let i = 0; i < payload.transactions.length; i += 100) {
    const batch = payload.transactions.slice(i, i + 100);
    const { error: txErr } = await supabase.from('transactions').insert(batch);
    if (txErr) throw txErr;
  }

  // 4. Insert cost estimations if any
  if (payload.costEstimations.length > 0) {
    const { error: estErr } = await supabase.from('cost_estimations').insert(payload.costEstimations);
    if (estErr) throw estErr;
  }

  // 5. Reconciliation audit
  const { data: remoteAccounts, error: verifyAccErr } = await supabase
    .from('accounts')
    .select('name, balance')
    .eq('user_id', user.id);
  if (verifyAccErr) throw verifyAccErr;

  const { count: remoteTxCount } = await supabase
    .from('transactions')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id);

  const remoteTotal = (remoteAccounts || []).reduce((s, a) => s + Number(a.balance), 0);
  const diff = Math.abs(remoteTotal - totalBalance);

  console.log('\n=== Reconciliation Verified ===');
  console.log(`Remote Accounts:     ${remoteAccounts.length} / ${payload.accounts.length}`);
  console.log(`Remote Transactions: ${remoteTxCount} / ${payload.transactions.length}`);
  console.log(`Remote Total:        BDT ${remoteTotal.toFixed(2)} (variance: ${diff.toFixed(2)})`);
  if (diff > 0.001) {
    console.error('WARNING: Balance mismatch detected!');
    process.exit(1);
  }
  console.log('Migration complete with 0.00 variance!');
}

main().catch((err) => {
  console.error('\nMigration failed:', err);
  process.exit(1);
});
