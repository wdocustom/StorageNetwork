"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, ExternalLink, Loader2, Mail } from "lucide-react";
import { checkMySiteDomain, connectMySiteDomain, findMySiteDomain, getMyDomainSignIn, removeMySiteDomain } from "@/app/actions/site-domain";
import type { ToteBusiness } from "@/app/actions/tote-business";
import { PROBLEMS, helperMessage, providerById, recordName, rootStep, wantsRoot, withoutWww, type SiteDomain } from "@/lib/site-domain";
import { TOTE_BUSINESS_ROOT_DOMAIN } from "@/lib/tote-business";

// The owner puts their booking site on their own domain. Where the company that
// manages it lets them sign in and approve, that's the whole job. Elsewhere,
// they add one record by hand, and either way this says when it's connected.

const CHECK_EVERY_MS = 15_000;
const box = "rounded-2xl border border-slate-800 bg-slate-900/60 p-5";
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-bold disabled:opacity-60";
const primary = `${button} bg-yellow-400 text-slate-950 hover:bg-yellow-300`;
const quiet = `${button} bg-slate-800 text-white hover:bg-slate-700`;

type SignIn = Awaited<ReturnType<typeof getMyDomainSignIn>>;
type Found = Extract<Awaited<ReturnType<typeof findMySiteDomain>>, { ok: true }>["found"];

function CopyValue({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex items-center gap-3 px-3 py-2">
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-slate-400">{label}</span>
        <span className="block font-mono text-sm text-white [overflow-wrap:anywhere]">{value}</span>
      </span>
      <button
        type="button"
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 px-2 text-sm font-bold text-yellow-400"
        aria-label={`Copy ${label.toLowerCase()}`}
        onClick={() =>
          navigator.clipboard
            .writeText(value)
            .then(() => {
              setDone(true);
              setTimeout(() => setDone(false), 1500);
            })
            .catch(() => {})
        }
      >
        {done ? <Check className="h-4 w-4 text-emerald-400" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
        {done ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

function DnsRecord({ name, value, dnsOnly }: { name: string; value: string; dnsOnly: boolean }) {
  return (
    <div className="mt-2 divide-y divide-slate-800 rounded-xl border border-slate-700 bg-slate-950/60">
      <div className="px-3 py-2">
        <span className="block text-sm text-slate-400">Type</span>
        <span className="block font-mono text-sm text-white">CNAME</span>
      </div>
      <CopyValue label="Name" value={name} />
      <CopyValue label="Value" value={value} />
      {dnsOnly && (
        <div className="px-3 py-2">
          <span className="block text-sm text-slate-400">Proxy status</span>
          <span className="block text-sm text-white">DNS only (gray cloud)</span>
        </div>
      )}
    </div>
  );
}

function RootHelp({ d }: { d: SiteDomain }) {
  if (rootStep(d.provider) === "record")
    return (
      <>
        <p>
          Add the same record for <b className="text-white">{d.zone}</b> itself. It takes the place of any A or AAAA record named {d.zone}.
        </p>
        <DnsRecord name="@" value={d.target} dnsOnly />
      </>
    );
  return (
    <>
      <p>
        Find <b className="text-white">forwarding</b> (some call it redirect) for {d.zone} and send it to this address, as a permanent (301) forward:
      </p>
      <div className="mt-2 rounded-xl border border-slate-700 bg-slate-950/60">
        <CopyValue label="To" value={`https://${d.host}`} />
      </div>
    </>
  );
}

export default function SiteDomainCard({ biz, setBiz, start }: { biz: ToteBusiness; setBiz: (f: (b: ToteBusiness) => ToteBusiness) => void; start: SiteDomain | null }) {
  const [d, setD] = useState(start);
  const [typed, setTyped] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [use, setUse] = useState<"main" | "book" | null>(null);
  const [busy, setBusy] = useState<"find" | "connect" | "check" | "remove" | null>(null);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);
  const [sent, setSent] = useState(false);
  const [signIn, setSignIn] = useState<SignIn>(null);
  // Back from the company's site: did they approve, or stop?
  const [back, setBack] = useState<"yes" | "no" | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("connected") !== "domain") return;
    setBack(q.has("error") ? "no" : "yes");
    window.history.replaceState(null, "", `${window.location.pathname}?tab=settings#domain`);
    setTimeout(() => document.getElementById("domain")?.scrollIntoView({ block: "start" }), 300);
  }, []);
  const ours = `${biz.slug}.${TOTE_BUSINESS_ROOT_DOMAIN}`;

  const show = useCallback(
    (next: SiteDomain | null) => {
      setD(next);
      setBiz((b) => ({ ...b, custom_domain: next?.status === "live" ? next.host : null }));
    },
    [setBiz],
  );

  const run = async <T extends { ok: true }>(kind: NonNullable<typeof busy>, p: Promise<T | { ok: false; error: string }>): Promise<T | null> => {
    setBusy(kind);
    setError("");
    const r = await p.catch(() => ({ ok: false as const, error: "Something went wrong. Try again." }));
    setBusy(null);
    if (r.ok) return r;
    setError(r.error);
    return null;
  };

  // While it's being set up and on screen, keep looking
  const waiting = d?.status === "pending";
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      checkMySiteDomain()
        .then((r) => r.ok && show(r.domain))
        .catch(() => {});
    }, CHECK_EVERY_MS);
    return () => clearInterval(t);
  }, [waiting, show]);

  const host = d?.host;
  useEffect(() => {
    if (!waiting || !host) return;
    let on = true;
    getMyDomainSignIn()
      .then((s) => on && setSignIn(s))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [waiting, host]);

  const alert = error && (
    <p className="text-sm font-semibold text-red-400" role="alert">
      {error}
    </p>
  );

  const remove = removing ? (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-slate-300">
        {d?.status === "live" ? `Your site goes back to ${ours} only.` : "This clears the setup."}
      </span>
      <button
        type="button"
        className={`${button} bg-red-500 text-white hover:bg-red-400`}
        disabled={!!busy}
        onClick={async () => {
          if (!(await run("remove", removeMySiteDomain()))) return;
          setRemoving(false);
          setFound(null);
          setTyped("");
          show(null);
        }}
      >
        {busy === "remove" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Remove domain
      </button>
      <button type="button" className={quiet} onClick={() => setRemoving(false)}>
        Keep it
      </button>
    </div>
  ) : (
    <button type="button" className="min-h-11 text-sm font-semibold text-slate-400 underline underline-offset-4 hover:text-white" onClick={() => setRemoving(true)}>
      {d?.status === "live" ? "Remove this domain" : "Use a different domain"}
    </button>
  );

  // ── Nothing yet: type it, then choose where ────────────────────────────
  if (!d) {
    const options = found && !found.exact;
    return (
      <div className={`${box} space-y-4`}>
        <p className="text-slate-300">
          Own a domain, like yourbusiness.com? Put your booking site on it. {ours} keeps working too, and both open the same site.
        </p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setFound(null);
            const r = await run("find", findMySiteDomain(typed));
            if (!r) return;
            setFound(r.found);
            setUse(r.found.exact || !r.found.hasSite ? "main" : null);
          }}
        >
          <label className="block text-sm font-bold text-slate-300" htmlFor="own-domain">
            Your domain
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id="own-domain"
              className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-white outline-none focus:border-yellow-400"
              placeholder="yourbusiness.com"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value);
                setFound(null);
              }}
            />
            <button className={found ? quiet : primary} disabled={!!busy || !typed.trim()}>
              {busy === "find" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Find it
            </button>
          </div>
        </form>
        {options && (
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-bold text-slate-300">Where should your booking site go?</legend>
            {(
              [
                ["main", found.zone, found.hasSite ? "Your booking site replaces the website that's there now." : "Your booking site is your website."],
                ["book", `book.${found.zone}`, "Your current website stays as it is. Link its Book button here."],
              ] as const
            ).map(([id, name, what]) => (
              <label key={id} className={`flex cursor-pointer gap-3 rounded-xl border p-4 ${use === id ? "border-yellow-400 bg-yellow-400/5" : "border-slate-700"}`}>
                <input type="radio" name="domain-use" className="mt-1 h-4 w-4 accent-yellow-400" checked={use === id} onChange={() => setUse(id)} />
                <span>
                  <span className="block break-words font-bold text-white">{name}</span>
                  <span className="text-sm text-slate-300">{what}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {found && (
          <button
            type="button"
            className={primary}
            disabled={!!busy || !use}
            onClick={async () => {
              const r = await run("connect", connectMySiteDomain(found.exact ?? found.zone, use ?? "main"));
              if (!r) return;
              show(r.domain);
              if (r.domain.status === "live" || !found.signIn) return;
              setBusy("connect");
              const s = await getMyDomainSignIn().catch(() => null);
              if (s?.url) window.location.assign(s.url);
              else setBusy(null);
            }}
          >
            {busy === "connect" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {use && found.signIn ? `Connect with ${found.company}` : use ? `Set up ${found.exact ?? (use === "book" ? `book.${found.zone}` : found.zone)}` : "Pick one to continue"}
          </button>
        )}
        {found && (
          <p className="text-sm text-slate-400">
            {found.signIn
              ? `You'll sign in at ${found.company} and approve the change. We never see your password.`
              : found.company
                ? `${found.company} manages this domain. We'll show you what to add there.`
                : "We'll show you what to add where you bought the domain."}
          </p>
        )}
        {alert}
      </div>
    );
  }

  // ── Connected ──────────────────────────────────────────────────────────
  if (d.status === "live") {
    return (
      <div className={`${box} space-y-4`}>
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-slate-950">
            <Check className="h-4 w-4" aria-hidden />
          </span>
          <div>
            <p className="break-words text-lg font-extrabold text-white">{withoutWww(d.host)} is connected</p>
            <p className="text-sm text-slate-300">It opens your booking site. So does {ours}.</p>
          </div>
        </div>
        {d.problem === "moved" && <p className="rounded-xl bg-yellow-400/10 p-3 text-sm text-yellow-200">{PROBLEMS.moved}</p>}
        {d.problem === "moved" && <DnsRecord name={recordName(d.host, d.zone)} value={d.target} dnsOnly={d.provider === "cloudflare"} />}
        {wantsRoot(d) && !d.root_ok && (
          <div className="rounded-xl border border-slate-700 p-4 text-sm text-slate-300">
            <p className="mb-1 font-bold text-white">One more step: {d.zone} without the www</p>
            <RootHelp d={d} />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <a href={`https://${d.host}`} target="_blank" rel="noopener" className={primary}>
            Open my site <ExternalLink className="h-4 w-4" aria-hidden />
          </a>
          {((wantsRoot(d) && !d.root_ok) || d.problem) && (
            <button type="button" className={quiet} disabled={!!busy} onClick={async () => { const r = await run("check", checkMySiteDomain()); if (r) show(r.domain); }}>
              {busy === "check" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Check again
            </button>
          )}
        </div>
        {remove}
        {alert}
      </div>
    );
  }

  // ── Setting up ─────────────────────────────────────────────────────────
  const provider = providerById(d.provider);
  const company = signIn?.company ?? provider?.name ?? null;
  const settings = signIn?.panel ?? provider?.url ?? null;
  const dnsOnly = d.provider === "cloudflare";
  const message = helperMessage(d);
  const recordFound = d.problem === "finishing" || d.problem === "blocked";
  const step = "grid grid-cols-[1.75rem_1fr] gap-3 text-sm text-slate-300";
  const number = "flex h-7 w-7 items-center justify-center rounded-full bg-slate-800 text-sm font-bold text-white";
  const status = recordFound
    ? PROBLEMS[d.problem!]
    : back === "yes"
      ? `Thanks. We're waiting for ${company ?? "the company"} to publish the change, usually a few minutes.`
      : signIn?.url
        ? `Waiting for you to approve it at ${company}.`
        : PROBLEMS[d.problem ?? "no_record"];
  const byHand = (
    <>
      <ol className="space-y-5">
        <li className={step}>
          <span className={number}>1</span>
          <div className="min-w-0">
            <p className="font-bold text-white">{company ? `Sign in to ${company}` : "Sign in where you bought your domain"}</p>
            <p>
              {company ? `That's where ${d.zone} is managed. ` : ""}Open {d.zone} and find its <b className="text-white">DNS</b> settings.
            </p>
            {settings && (
              <a href={settings} target="_blank" rel="noopener noreferrer" className={`${quiet} mt-2`}>
                {signIn?.panel ? "Open the settings" : `Open ${company}`} <ExternalLink className="h-4 w-4" aria-hidden />
              </a>
            )}
          </div>
        </li>
        <li className={step}>
          <span className={recordFound ? `${number} !bg-emerald-500 !text-slate-950` : number}>{recordFound ? <Check className="h-4 w-4" aria-label="Done" /> : 2}</span>
          <div className="min-w-0">
            <p className="font-bold text-white">Add this record</p>
            <p>If there&apos;s already a record named {recordName(d.host, d.zone)}, change that one.</p>
            <DnsRecord name={recordName(d.host, d.zone)} value={d.target} dnsOnly={dnsOnly} />
          </div>
        </li>
        {wantsRoot(d) && (
          <li className={step}>
            <span className={number}>3</span>
            <div className="min-w-0">
              <p className="font-bold text-white">Point {d.zone} there too</p>
              <RootHelp d={d} />
            </div>
          </li>
        )}
      </ol>
      <p className="text-sm text-slate-400">Leave everything else alone, especially the name servers and the email (MX) records. Your email keeps working.</p>
      <div className="flex flex-wrap gap-2">
        <a href={`mailto:?subject=${encodeURIComponent(`Connect ${withoutWww(d.host)} to our booking site`)}&body=${encodeURIComponent(message)}`} className={quiet}>
          <Mail className="h-4 w-4" aria-hidden /> Email it to my web person
        </a>
        <button
          type="button"
          className={quiet}
          onClick={() =>
            navigator.clipboard
              .writeText(message)
              .then(() => {
                setSent(true);
                setTimeout(() => setSent(false), 1500);
              })
              .catch(() => {})
          }
        >
          {sent ? <Check className="h-4 w-4 text-emerald-400" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />} {sent ? "Copied" : "Copy instructions"}
        </button>
      </div>
    </>
  );
  return (
    <div className={`${box} space-y-5`}>
      <div>
        <p className="break-words text-lg font-extrabold text-white">Connect {withoutWww(d.host)}</p>
        <p className="text-sm text-slate-300">{signIn?.url ? "" : "About five minutes. "}Your site stays up at {ours} the whole time.</p>
      </div>
      {signIn?.url && !recordFound && (
        <div className="space-y-2">
          {back === "no" && <p className="rounded-xl bg-yellow-400/10 p-3 text-sm text-yellow-200">It wasn&apos;t approved at {company}, so nothing changed. Try again, or do it by hand below.</p>}
          <a href={signIn.url} className={`${primary} w-full sm:w-auto`}>
            {back === "yes" ? `Open ${company} again` : `Connect with ${company}`}
          </a>
          <p className="text-sm text-slate-400">Sign in there and approve the change. We never see your password.</p>
        </div>
      )}
      {!signIn?.url ? byHand : !recordFound && (
        <details className="rounded-xl border border-slate-800 p-4">
          <summary className="min-h-6 cursor-pointer text-sm font-bold text-slate-300">Do it by hand instead</summary>
          <div className="mt-4 space-y-5">{byHand}</div>
        </details>
      )}
      <div className="flex items-start gap-3 rounded-xl bg-slate-950/60 p-4" role="status">
        <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-yellow-400" aria-hidden />
        <div className="text-sm text-slate-300">
          <p>{status}</p>
          <p className="mt-1 text-slate-400">You can close this page. We keep checking.</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={signIn?.url ? quiet : primary} disabled={!!busy} onClick={async () => { const r = await run("check", checkMySiteDomain()); if (r) show(r.domain); }}>
          {busy === "check" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Check now
        </button>
      </div>
      {remove}
      {alert}
    </div>
  );
}
