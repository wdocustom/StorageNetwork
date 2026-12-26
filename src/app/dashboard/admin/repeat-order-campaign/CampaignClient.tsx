"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import {
  runRepeatOrderCampaignAdmin,
} from "@/app/actions/admin-repeat-order-campaign";
import type { CampaignRunResult } from "@/lib/server/repeat-order-campaign";

export default function CampaignClient() {
  const [testTo, setTestTo] = useState("");
  const [limit, setLimit] = useState(5);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<CampaignRunResult | null>(null);
  const [error, setError] = useState("");

  async function run(mode: "dry-run" | "test" | "send") {
    setError("");
    setResult(null);
    if (mode === "send" && !window.confirm(`Send this email to up to ${limit} customers now?`)) return;
    setBusy(mode);
    try {
      const res = await runRepeatOrderCampaignAdmin({ mode, testTo, limit });
      if (res.success) setResult(res.result);
      else setError(res.error);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  }

  const btn =
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-50";

  return (
    <div className="space-y-3">
      <section className="rounded-2xl bg-slate-900 p-4">
        <h2 className="text-lg font-extrabold">1. See who would get it</h2>
        <p className="mb-3 mt-1 text-slate-300">
          Counts them and shows a few, with the emails partly hidden. Sends nothing.
        </p>
        <button onClick={() => run("dry-run")} disabled={!!busy} className={`${btn} bg-slate-700 text-white`}>
          {busy === "dry-run" && <Loader2 className="h-4 w-4 animate-spin" />} Check
        </button>
      </section>

      <section className="rounded-2xl bg-slate-900 p-4">
        <h2 className="text-lg font-extrabold">2. Send yourself one</h2>
        <p className="mb-3 mt-1 text-slate-300">
          Sends one &ldquo;[TEST]&rdquo; email to the address below only, built from the first eligible
          customer&rsquo;s installer and order. Its links work, so the order page shows that
          customer&rsquo;s details and last order. Nobody else is emailed.
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="email"
            value={testTo}
            onChange={(e) => setTestTo(e.target.value)}
            placeholder="you@example.com"
            className="min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-base text-white placeholder:text-slate-500 focus:border-yellow-400 focus:outline-none"
          />
          <button onClick={() => run("test")} disabled={!!busy} className={`${btn} bg-yellow-400 text-slate-950`}>
            {busy === "test" && <Loader2 className="h-4 w-4 animate-spin" />} Send test
          </button>
        </div>
      </section>

      <section className="rounded-2xl bg-slate-900 p-4">
        <h2 className="text-lg font-extrabold">3. Send it to customers</h2>
        <p className="mb-3 mt-1 text-slate-300">
          Each customer gets it once. Start with a few, then send again until nobody is left.
        </p>
        <div className="flex items-center gap-2">
          <label htmlFor="batch" className="text-slate-300">How many</label>
          <input
            id="batch"
            type="number"
            min={1}
            max={200}
            value={limit}
            onChange={(e) => setLimit(Math.max(1, Math.min(200, parseInt(e.target.value) || 1)))}
            className="min-h-11 w-24 rounded-xl border border-slate-700 bg-slate-950 px-3 text-base text-white focus:border-yellow-400 focus:outline-none"
          />
          <button onClick={() => run("send")} disabled={!!busy} className={`${btn} bg-red-600 text-white`}>
            {busy === "send" && <Loader2 className="h-4 w-4 animate-spin" />} Send
          </button>
        </div>
      </section>

      {error && <p className="rounded-xl bg-red-500/15 p-3 text-red-300">{error}</p>}

      {result && (
        <section className="rounded-2xl bg-slate-900 p-4 text-sm">
          <h2 className="mb-3 text-lg font-extrabold">{result.mode === "dry-run" ? "Nothing was sent" : result.mode === "test" ? "Your test" : "Sent"}</h2>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Can get it", result.eligible],
              ["Tried", result.attempted],
              ["Sent", result.sent],
              ["Skipped", result.skipped],
            ].map(([k, v]) => (
              <div key={k as string} className="rounded-xl bg-slate-800 p-3">
                <dd className="text-2xl font-extrabold text-white">{v}</dd>
                <dt className="text-sm text-slate-400">{k}</dt>
              </div>
            ))}
          </dl>
          {result.sample && result.sample.length > 0 && (
            <div className="mt-4">
              <p className="mb-1 text-sm font-bold text-slate-400">A few of them</p>
              <ul className="space-y-1 text-slate-300">
                {result.sample.map((s, i) => (
                  <li key={i}>{s.email}, from {s.installer}</li>
                ))}
              </ul>
            </div>
          )}
          {result.errors.length > 0 && (
            <div className="mt-4">
              <p className="mb-1 text-sm font-bold text-red-300">Didn&apos;t send</p>
              <ul className="space-y-1 text-red-300">
                {result.errors.map((e, i) => <li key={i}>{e}</li>)}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
