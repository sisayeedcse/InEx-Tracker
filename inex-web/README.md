# InEx Tracker — Production Next.js + Supabase + Vercel Edition

Multi-tenant, fast, light-mode Personal Finance OS built with **Next.js 16 (App Router)**, **TypeScript**, **Tailwind CSS v4**, **Supabase (PostgreSQL + Auth + RLS)**, and **Vercel AI SDK**.

## Key Upgrades Over Legacy Laravel + SQLite
- **True Multi-Tenant SaaS:** Supabase Auth (Email/Password + Google OAuth) + strict PostgreSQL Row Level Security (`(select auth.uid()) = user_id`) on every table.
- **Atomic Concurrency-Safe Ledger:** All balance mutations run inside `SECURITY INVOKER` PostgreSQL RPC functions (`record_transaction`, `update_transaction_atomic`, `record_transfer`, `delete_transaction_atomic`, `convert_estimation_to_transaction`) with exact `NUMERIC(14,2)` math and deadlock-free `FOR UPDATE` row locking.
- **Linked Transfers:** Transfers share a `transfer_group_id` and `counterparty_account_id`, so internal wallet moves never distort Income/Expense charts and deleting a transfer reverses both legs cleanly.
- **Hybrid Smart Entry (`Ctrl+K` everywhere):** 0ms deterministic English/Banglish/multi-word wallet parser + optional Gemini AI fallback via Vercel AI SDK (`generateText` + `Output.object()`).
- **Zero-Loss SQLite Migration:** Migrate all live accounts, transactions, paired transfers, and exchange rate either via **Settings → Import Legacy Backup** (browser UI, zero admin keys needed) or via CLI (`npm run migrate:sqlite`).

---

## 1. Set Up Supabase (2 Minutes)
1. Create a new Supabase project (recommended region: **Singapore `ap-southeast-1`** or **Mumbai `ap-south-1`** for lowest latency).
2. Open **SQL Editor** → paste and run `supabase/migrations/20261222000001_initial_schema.sql`.
3. *(For Google Login)* Go to **Authentication → Providers → Google**, enable it, and add `https://your-vercel-domain.vercel.app/auth/callback` and `http://localhost:3000/auth/callback` to **Authentication → URL Configuration → Redirect URLs**.
4. Go to **Settings → API Keys** and copy:
   - Project URL (`NEXT_PUBLIC_SUPABASE_URL`)
   - Publishable key (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`)

## 2. Configure Local Environment
```bash
cp .env.example .env.local
```
Fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (plus optionally `GOOGLE_GENERATIVE_AI_API_KEY` or `AI_GATEWAY_API_KEY` to enable Gemini AI fallback).

```bash
npm install
npm run dev
```

## 3. Migrate Your Existing Live SQLite Data (2 Easy Options)

### Option A — One-Click Browser Import (Easiest, No Secret Key Needed)
1. Sign up in the app with your personal email or Google account.
2. Go to **Settings → Import Legacy Laravel SQLite Backup**.
3. Upload your live backup JSON (`live-sqlite-backup-2026-12-22.json`).
4. Review the preview (5 wallets, 137 transactions, paired transfers, exact net worth `৳19,347.53`) and click **Import Into My Account**.

### Option B — CLI Migration Directly From `database.sqlite`
Add `SUPABASE_SECRET_KEY=sb_secret_...` temporarily to `.env.local` (never commit it!), then run:
```bash
# Preview first without writing
npm run migrate:sqlite -- --dry-run

# Import into your signed-up user account & run 0.00-variance balance check
npm run migrate:sqlite -- --email="your-email@example.com"
```

## 4. Deploy to Vercel
1. Push `inex-web/` to GitHub (or connect your repo in Vercel and set **Root Directory** to `inex-web`).
2. Add environment variables in Vercel Project Settings:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - *(Optional)* `GOOGLE_GENERATIVE_AI_API_KEY` or enable Vercel AI Gateway
3. Deploy — Vercel automatically builds and serves Next.js 16 on Fluid Compute!
