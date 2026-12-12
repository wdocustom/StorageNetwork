"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, ExternalLink, Loader2, Send } from "lucide-react";
import {
  closePlanHelp,
  getPlanHelpThread,
  listPlanHelpThreads,
  replyPlanHelp,
  type PlanHelpThreadDetail,
  type PlanHelpThreadSummary,
} from "@/app/actions/plan-help";
import { PLAN_HELP_MAX_CHARS, type PlanHelpStatus } from "@/lib/plan-help";

const STATUS: Record<PlanHelpStatus, { label: string; cls: string }> = {
  waiting_owner: { label: "Needs you", cls: "bg-red-500/15 text-red-300" },
  ai: { label: "AI answered", cls: "bg-slate-800 text-stone-400" },
  owner_replied: { label: "You replied", cls: "bg-emerald-500/15 text-emerald-300" },
  closed: { label: "Closed", cls: "bg-slate-800 text-stone-500" },
};

const WHO = { buyer: "Buyer", ai: "AI", owner: "You" } as const;

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default function PlanHelpAdmin({ initialThread }: { initialThread: string | null }) {
  const [threads, setThreads] = useState<PlanHelpThreadSummary[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(initialThread);
  const [detail, setDetail] = useState<PlanHelpThreadDetail | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    const r = await listPlanHelpThreads();
    if (r.ok) setThreads(r.threads);
    else setError(r.error);
  }, []);

  const loadThread = useCallback(async (id: string) => {
    setDetail(null);
    const r = await getPlanHelpThread(id);
    if (r.ok) setDetail(r.thread);
    else setError(r.error);
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);
  useEffect(() => {
    if (openId) void loadThread(openId);
  }, [openId, loadThread]);

  const send = async () => {
    if (!detail || !reply.trim() || busy) return;
    setBusy(true);
    setError(null);
    const r = await replyPlanHelp(detail.id, reply);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setReply("");
    await Promise.all([loadThread(detail.id), loadList()]);
  };

  const close = async () => {
    if (!detail) return;
    await closePlanHelp(detail.id);
    await Promise.all([loadThread(detail.id), loadList()]);
  };

  if (openId) {
    return (
      <div>
        <button
          type="button"
          onClick={() => {
            setOpenId(null);
            setDetail(null);
            window.history.replaceState(null, "", "/dashboard/admin/plan-help");
          }}
          className="mb-4 inline-flex items-center gap-1.5 text-sm text-stone-400 hover:text-yellow-400"
        >
          <ArrowLeft className="h-4 w-4" /> All conversations
        </button>
        {!detail ? (
          error ? (
            <p className="text-sm text-red-400">{error}</p>
          ) : (
            <Loader2 className="h-5 w-5 animate-spin text-stone-500" />
          )
        ) : (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${STATUS[detail.status].cls}`}>
                {STATUS[detail.status].label}
              </span>
              <a href={`mailto:${detail.email}`} className="text-sm font-semibold text-white hover:text-yellow-400">
                {detail.email}
              </a>
              <span className="text-sm text-stone-500">· {detail.planName}</span>
              <Link
                href={detail.buildHref}
                target="_blank"
                className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-yellow-400 hover:underline"
              >
                Open their plan <ExternalLink className="h-3 w-3" />
              </Link>
            </div>
            <div className="space-y-3">
              {detail.messages.map((m) => (
                <div key={m.id} className={m.role === "owner" ? "flex flex-col items-end" : "flex flex-col items-start"}>
                  <span className="mb-1 text-[10px] font-bold uppercase tracking-wider text-stone-500">
                    {WHO[m.role]} · {when(m.createdAt)}
                    {m.context ? ` · ${m.context}` : ""}
                  </span>
                  <p
                    className={`max-w-[85%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      m.role === "owner"
                        ? "bg-yellow-400 text-gray-950"
                        : m.role === "ai"
                          ? "bg-slate-800 text-stone-300"
                          : "border border-slate-700 bg-slate-950 text-white"
                    }`}
                  >
                    {m.body}
                  </p>
                </div>
              ))}
            </div>
            <div className="mt-5 flex items-end gap-2">
              <textarea
                value={reply}
                onChange={(e) => setReply(e.target.value.slice(0, PLAN_HELP_MAX_CHARS))}
                rows={3}
                placeholder="Reply to the buyer (they're emailed too)…"
                className="flex-1 resize-none rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-stone-600 focus:border-yellow-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void send()}
                disabled={busy || !reply.trim()}
                aria-label="Send reply"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-yellow-400 text-gray-950 hover:bg-yellow-300 disabled:opacity-40"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </button>
            </div>
            {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
            {detail.status !== "closed" && (
              <button
                type="button"
                onClick={() => void close()}
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-stone-400 hover:text-stone-200"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Mark done
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  if (!threads) {
    return error ? <p className="text-sm text-red-400">{error}</p> : <Loader2 className="h-5 w-5 animate-spin text-stone-500" />;
  }
  if (!threads.length) return <p className="text-sm text-stone-500">No questions yet.</p>;
  return (
    <ul className="space-y-2">
      {threads.map((t) => (
        <li key={t.id}>
          <button
            type="button"
            onClick={() => setOpenId(t.id)}
            className="w-full rounded-xl border border-slate-800 bg-slate-900 p-4 text-left transition hover:border-slate-600"
          >
            <div className="flex items-center gap-2">
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS[t.status].cls}`}>{STATUS[t.status].label}</span>
              <span className="truncate text-sm font-semibold text-white">{t.email}</span>
              <span className="ml-auto shrink-0 text-[11px] text-stone-500">{when(t.lastMessageAt)}</span>
            </div>
            <p className="mt-1.5 line-clamp-2 text-xs text-stone-400">
              {t.lastRole ? `${WHO[t.lastRole]}: ` : ""}
              {t.lastBody}
            </p>
          </button>
        </li>
      ))}
    </ul>
  );
}
