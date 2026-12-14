"use client";

// ═══════════════════════════════════════════════════════════════════════════
// "Text a builder" — the buyer's build-help chat on /plans/build.
//
// A floating button (it stays above the 3D guide too) opens a chat. The AI
// answers from the buyer's own plan first; "Text a real builder" or a
// question it can't answer goes to the owner, whose reply shows up here
// (polled while waiting) and by email. See src/app/actions/plan-help.ts.
//
// kind="design": "Message a builder" for a shed or coop design's 3D guide.
// No AI there (the guide's "Ask about this step" is the instant answer):
// every message goes to the owner. The guide opens it from its own button
// (hideLauncher + open/onOpenChange).
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, MessageCircle, Send, UserRound, X } from "lucide-react";
import { askForBuilder, getDesignHelp, getPlanHelp, sendDesignHelp, sendPlanHelp, type PlanHelpView } from "@/app/actions/plan-help";
import { PLAN_HELP_MAX_CHARS, type PlanHelpMessage, type PlanHelpStatus } from "@/lib/plan-help";

const POLL_MS = 15_000;

const WHO: Record<PlanHelpMessage["role"], string> = {
  buyer: "You",
  ai: "Build helper (AI)",
  owner: "Builder",
};

export default function PlanHelpChat({
  token,
  context,
  autoOpen = false,
  kind = "plan",
  open: openProp,
  onOpenChange,
  hideLauncher = false,
}: {
  /** The tote plan purchase token, or the shed/coop design token (kind="design") */
  token: string;
  /** Where the buyer is right now, e.g. "Module A · Build the Ladder Frames" */
  context?: string | null;
  autoOpen?: boolean;
  kind?: "plan" | "design";
  /** Controlled open state (optional) */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Don't render the floating button; the page opens the chat itself */
  hideLauncher?: boolean;
}) {
  const design = kind === "design";
  const [openState, setOpenState] = useState(autoOpen);
  const open = openProp ?? openState;
  const setOpen = (o: boolean) => {
    setOpenState(o);
    onOpenChange?.(o);
  };
  const title = design ? "Message a builder" : "Text a builder";
  const who = design ? { ...WHO, ai: "Storage Network" } : WHO;
  const [messages, setMessages] = useState<PlanHelpMessage[]>([]);
  const [status, setStatus] = useState<PlanHelpStatus>("ai");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const apply = useCallback((v: PlanHelpView) => {
    if (v.ok) {
      setMessages(v.messages);
      setStatus(v.status);
      setError(null);
    } else {
      setError(v.error);
    }
  }, []);

  // Load when first opened; poll while a builder's answer is pending.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const load = () =>
      (design ? getDesignHelp(token) : getPlanHelp(token))
        .then((v) => alive && apply(v))
        .catch(() => {})
        .finally(() => alive && setLoaded(true));
    if (!loaded) load();
    if (status !== "waiting_owner") return () => {
      alive = false;
    };
    const t = setInterval(load, POLL_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [open, token, status, loaded, apply, design]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, open, busy]);

  const send = async () => {
    const q = text.trim();
    if (!q || busy) return;
    setBusy(true);
    setError(null);
    // Show it right away; the server's copy replaces it.
    setMessages((m) => [...m, { id: `pending-${Date.now()}`, role: "buyer", body: q, context: context ?? null, createdAt: new Date().toISOString() }]);
    setText("");
    try {
      apply(await (design ? sendDesignHelp(token, q, context) : sendPlanHelp(token, q, context)));
    } catch {
      setError("That didn't send. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const human = async () => {
    if (busy) return;
    setBusy(true);
    try {
      apply(await askForBuilder(token, context));
    } catch {
      setError("That didn't send. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    if (hideLauncher) return null;
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-4 z-[60] flex items-center gap-2 rounded-full bg-yellow-400 px-4 py-3 text-sm font-black text-gray-950 shadow-xl shadow-black/40 transition hover:bg-yellow-300"
      >
        <MessageCircle className="h-4 w-4" />
        {title}
      </button>
    );
  }

  const waiting = status === "waiting_owner";
  return (
    <div
      role="dialog"
      aria-label={title}
      className="fixed inset-x-0 bottom-0 z-[60] flex max-h-[80vh] flex-col rounded-t-2xl border border-slate-700 bg-slate-900 shadow-2xl shadow-black/60 sm:inset-x-auto sm:bottom-5 sm:right-4 sm:w-[380px] sm:rounded-2xl"
    >
      <div className="flex items-center gap-2 border-b border-slate-800 px-4 py-3">
        <MessageCircle className="h-4 w-4 text-yellow-400" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-white">{title}</p>
          <p className="text-[11px] text-stone-500">
            {design
              ? "A real builder reads every message. We'll get back to you here as soon as we can."
              : "Instant answers from your plan, and a real builder when you need one."}
          </p>
        </div>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-lg p-1.5 text-stone-400 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div ref={listRef} className="min-h-[180px] flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {!loaded && (
          <div className="flex justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-stone-500" />
          </div>
        )}
        {loaded && messages.length === 0 && (
          <p className="text-sm leading-relaxed text-stone-400">
            {design
              ? "Stuck, or want a second opinion before you cut? Message a builder about your shed or coop."
              : <>Stuck on a step? Ask anything about your build, like &ldquo;which screws go in the plates?&rdquo; or &ldquo;how far apart are the rails?&rdquo;</>}
            {context && <span className="mt-2 block text-xs text-stone-500">You&rsquo;re on: {context}</span>}
          </p>
        )}
        {messages.map((m) => (
          <div key={m.id} className={m.role === "buyer" ? "flex flex-col items-end" : "flex flex-col items-start"}>
            <span className={`mb-1 text-[10px] font-bold uppercase tracking-wider ${m.role === "owner" ? "text-emerald-400" : "text-stone-500"}`}>
              {who[m.role]}
            </span>
            <p
              className={`max-w-[85%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                m.role === "buyer"
                  ? "rounded-br-md bg-yellow-400 text-gray-950"
                  : m.role === "owner"
                    ? "rounded-bl-md border border-emerald-500/40 bg-emerald-500/10 text-stone-100"
                    : "rounded-bl-md bg-slate-800 text-stone-200"
              }`}
            >
              {m.body}
            </p>
          </div>
        ))}
        {busy && (
          <div className="flex items-center gap-2 text-xs text-stone-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> {design ? "Sending…" : "Thinking about your plan…"}
          </div>
        )}
      </div>

      {waiting && (
        <p className="mx-4 mb-2 rounded-lg bg-emerald-500/10 px-3 py-2 text-[11px] font-semibold text-emerald-300">
          {design
            ? "Sent to a builder. Their answer shows up here."
            : <>A builder has been texted. Their answer shows up here, and we&rsquo;ll email you too.</>}
        </p>
      )}
      {error && <p className="mx-4 mb-2 text-xs font-semibold text-red-400">{error}</p>}

      <div className="border-t border-slate-800 p-3">
        <div className="flex items-end gap-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, PLAN_HELP_MAX_CHARS))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            rows={2}
            placeholder={design ? "Message a builder…" : "Ask about your build…"}
            className="min-h-[44px] flex-1 resize-none rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-stone-600 focus:border-yellow-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void send()}
            disabled={busy || !text.trim()}
            aria-label="Send"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-yellow-400 text-gray-950 transition hover:bg-yellow-300 disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
        {!waiting && !design && (
          <button
            type="button"
            onClick={() => void human()}
            disabled={busy}
            className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-stone-400 underline-offset-2 hover:text-stone-200 hover:underline disabled:opacity-40"
          >
            <UserRound className="h-3.5 w-3.5" /> Text a real builder instead
          </button>
        )}
      </div>
    </div>
  );
}
