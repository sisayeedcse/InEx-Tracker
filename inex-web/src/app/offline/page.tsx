"use client";

import { WifiOff, RefreshCw, Wallet } from "lucide-react";

export default function OfflinePage() {
  return (
    <div className="min-h-screen bg-[#f8fafc] flex items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 border border-indigo-100">
          <WifiOff className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600">
            <Wallet className="h-3.5 w-3.5" />
            InEx Tracker
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            You&apos;re offline
          </h1>
          <p className="text-sm text-slate-500">
            Reconnect to the internet to sync your live wallets and log new
            transactions safely.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 transition-colors cursor-pointer"
        >
          <RefreshCw className="h-4 w-4" />
          Try Again
        </button>
      </div>
    </div>
  );
}
