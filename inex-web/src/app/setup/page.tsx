import Link from "next/link";
import {
  CheckCircle2,
  Database,
  KeyRound,
  Rocket,
  Terminal,
  Wallet,
} from "lucide-react";
import { isSupabaseConfigured } from "@/lib/supabase/server";

export default function SetupPage() {
  const configured = isSupabaseConfigured();

  return (
    <div className="min-h-screen bg-[#f8fafc] flex items-center justify-center p-6">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                Connect Supabase to Launch InEx Tracker
              </h1>
              <p className="text-sm text-slate-500">
                Complete these 3 quick steps to activate your production database.
              </p>
            </div>
          </div>
          {configured && (
            <Link
              href="/"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Open App
            </Link>
          )}
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Database className="h-4 w-4 text-indigo-600" />
              1. Run the SQL Migration in Supabase SQL Editor
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Open your Supabase project → <strong>SQL Editor</strong> → paste
              and run{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-800">
                supabase/migrations/20261222000001_initial_schema.sql
              </code>
              . This creates all tables, strict RLS policies, indexes, and
              atomic ledger functions.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <KeyRound className="h-4 w-4 text-indigo-600" />
              2. Add Environment Variables to{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
                .env.local
              </code>
            </div>
            <pre className="rounded-lg bg-slate-900 p-3.5 text-xs text-slate-100 overflow-x-auto font-mono">
{`NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_YOUR_KEY

# Optional: enables Gemini AI fallback for Banglish / complex inputs
GOOGLE_GENERATIVE_AI_API_KEY=your_gemini_key`}
            </pre>
            <p className="text-xs text-slate-500">
              For Google OAuth, enable Google in{" "}
              <strong>Supabase → Authentication → Providers → Google</strong>{" "}
              and add{" "}
              <code className="rounded bg-slate-100 px-1 py-0.5">
                /auth/callback
              </code>{" "}
              to your Redirect URLs.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Terminal className="h-4 w-4 text-indigo-600" />
              3. Import Your Existing SQLite Data (100% Zero-Loss)
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Sign up inside the app, then either upload your backup JSON in{" "}
              <strong>Settings → Import Legacy Data</strong> OR run:
            </p>
            <pre className="rounded-lg bg-slate-900 p-3 text-xs text-slate-100 overflow-x-auto font-mono">
              npm run migrate:sqlite -- --email=&quot;you@example.com&quot;
            </pre>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs text-slate-500">
          <span className="flex items-center gap-1.5">
            {configured ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Supabase environment variables detected!
              </>
            ) : (
              <>
                <Rocket className="h-4 w-4 text-indigo-600" />
                Restart <code className="bg-slate-100 px-1 rounded">npm run dev</code> after saving .env.local
              </>
            )}
          </span>
          <Link
            href="/login"
            className="font-semibold text-indigo-600 hover:text-indigo-700"
          >
            Go to Sign In →
          </Link>
        </div>
      </div>
    </div>
  );
}
