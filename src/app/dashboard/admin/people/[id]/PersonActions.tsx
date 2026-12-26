"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Mail } from "lucide-react";
import { addMarketingCredits, toggleInstallerSuspension } from "@/app/actions/partner";
import { extendProTrial, setComplimentaryPro } from "@/app/actions/admin-installer-outreach";
import { deleteUserCompletely, getUserDeletionPreflight } from "@/app/actions/admin-user-management";
import { getRealtorDeletionPreflight } from "@/app/actions/admin-realtor-management";
import { setDesignerAccess } from "@/app/actions/structure-projects";
import { terminateAgreement } from "@/app/actions/affiliate-program";
import { terminatePromoterAgreement } from "@/app/actions/admin-promoter-management";
import { personName, type Person } from "@/lib/admin-people";
import { Panel, adminDay, smallBtn, smallPrimary } from "@/components/admin/ui";
import InstallerOutreachModal from "@/components/admin/InstallerOutreachModal";
import FullView from "@/components/dashboard/FullView";
import { Busy, ErrorNote, inputCls } from "@/components/dashboard/ui";
import { NumberInput, SwitchRow } from "@/components/dashboard/settings/kit";

type Result = { ok: true } | { ok: false; error: string };
const FAILED = "That didn't go through. Check your connection and try again.";

/** Runs one change at a time, then reloads the page's facts */
function useChange() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const run = async (key: string, work: () => Promise<Result>, done?: string): Promise<boolean> => {
    setBusy(key);
    setError(null);
    setSaid(null);
    const r = await work().catch(() => ({ ok: false as const, error: FAILED }));
    setBusy(null);
    if (!r.ok) setError(r.error);
    else {
      setSaid(done ?? null);
      router.refresh();
    }
    return r.ok;
  };
  return { busy, error, said, run };
}
const from = (r: { success: boolean; error?: string }): Result => (r.success ? { ok: true } : { ok: false, error: r.error ?? FAILED });

export function EmailThem({ people, id }: { people: Person[]; id: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${smallPrimary} flex-1`}>
        <Mail className="h-4 w-4" aria-hidden /> Email
      </button>
      {open && (
        <InstallerOutreachModal
          people={people}
          initialRecipientIds={[id]}
          onClose={() => {
            setOpen(false);
            router.refresh();
          }}
        />
      )}
    </>
  );
}

/** Pro, the trial, the shed designer and marketing credits */
export function AccessPanel({ person: p }: { person: Person }) {
  const { busy, error, said, run } = useChange();
  const [days, setDays] = useState("14");
  const [credits, setCredits] = useState("50");
  const [openRow, setOpenRow] = useState<"trial" | "credits" | null>(null);
  const line = "flex min-h-[3.25rem] w-full items-center gap-4 px-4 py-2.5 text-left hover:bg-slate-800/60";
  const canTrial = !p.has_subscription && !p.pro_comped;

  return (
    <Panel title="What they can use">
      <div className="divide-y divide-slate-800">
        {p.has_subscription ? (
          <p className="px-4 py-3 text-slate-300">They pay for Pro. Refunds and cancellations are in Stripe.</p>
        ) : (
          <SwitchRow
            title="Free Pro"
            detail={p.pro_comped ? `On since ${adminDay(p.pro_comped_at) ?? "you turned it on"}, with no end date` : "No charge and no end date, until you turn it off"}
            on={p.pro_comped}
            busy={busy === "pro"}
            onChange={(on) => {
              if (!on && !window.confirm(`Turn off free Pro for ${personName(p)}? They go to the free plan right away.`)) return;
              run("pro", async () => from(await setComplimentaryPro(p.id, on)));
            }}
          />
        )}
        {canTrial && (
          <div>
            <button type="button" aria-expanded={openRow === "trial"} onClick={() => setOpenRow(openRow === "trial" ? null : "trial")} className={line}>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{p.trial_ends_at ? "Add trial days" : "Start a Pro trial"}</span>
                <span className="block text-sm text-slate-400">
                  {p.trial_ends_at ? `Trial ${p.trial_expired ? "ended" : "runs until"} ${adminDay(p.trial_ends_at)}${p.trial_expired ? ". Their booking page has lost its branding." : ""}` : "Pro features for a set number of days"}
                </span>
              </span>
            </button>
            {openRow === "trial" && (
              <div className="flex items-center gap-2 px-4 pb-3">
                <NumberInput label="Days" value={days} onChange={setDays} />
                <span className="text-slate-300">days</span>
                <button
                  type="button"
                  disabled={!Number(days) || busy === "trial"}
                  onClick={async () => (await run("trial", async () => from(await extendProTrial(p.id, Number(days))), `Trial extended by ${days} days.`)) && setOpenRow(null)}
                  className={`${smallPrimary} ml-auto`}
                >
                  <Busy on={busy === "trial"}>{p.trial_ends_at ? "Add days" : "Start trial"}</Busy>
                </button>
              </div>
            )}
          </div>
        )}
        <SwitchRow
          title="Shed and coop designer"
          detail="Lets them quote sheds and coops to customers"
          on={p.designer}
          busy={busy === "designer"}
          onChange={(on) =>
            run("designer", async () => {
              const r = await setDesignerAccess(p.id, on);
              return r.ok ? { ok: true } : { ok: false, error: r.error };
            })
          }
        />
        <div>
          <button type="button" aria-expanded={openRow === "credits"} onClick={() => setOpenRow(openRow === "credits" ? null : "credits")} className={line}>
            <span className="min-w-0 flex-1 font-bold">Marketing credits</span>
            <span className="tabular-nums text-slate-300">{p.marketing_credits}</span>
          </button>
          {openRow === "credits" && (
            <div className="flex items-center gap-2 px-4 pb-3">
              <NumberInput label="Credits to add" value={credits} onChange={setCredits} />
              <span className="text-slate-300">credits</span>
              <button
                type="button"
                disabled={!Number(credits) || busy === "credits"}
                onClick={async () => (await run("credits", async () => from(await addMarketingCredits(p.id, Number(credits))), `Added ${credits} credits.`)) && setOpenRow(null)}
                className={`${smallPrimary} ml-auto`}
              >
                <Busy on={busy === "credits"}>Add credits</Busy>
              </button>
            </div>
          )}
        </div>
      </div>
      {(error || said) && <div className="p-4 pt-2">{error ? <ErrorNote>{error}</ErrorNote> : <p role="status" className="text-sm font-medium text-emerald-400">{said}</p>}</div>}
    </Panel>
  );
}

export function EndAgreement({ kind, id, name }: { kind: "affiliate" | "promoter"; id: string; name: string }) {
  const { busy, error, run } = useChange();
  return (
    <div className="border-t border-slate-800 p-4 pt-2">
      <button
        type="button"
        disabled={!!busy}
        onClick={() => {
          if (!window.confirm(`End ${name}'s ${kind} agreement? They stop earning on new sales. What they've already earned stays theirs.`)) return;
          run("end", async () => from(await (kind === "affiliate" ? terminateAgreement({ agreementId: id }) : terminatePromoterAgreement(id))));
        }}
        className="min-h-11 text-sm font-semibold text-red-300 hover:text-red-200 disabled:opacity-50"
      >
        {busy ? "Ending it" : "End agreement"}
      </button>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

const COUNT_WORDS: Record<string, string> = {
  leads_as_installer: "jobs and leads",
  leads_as_referrer: "leads they referred",
  customers: "saved customers",
  inventory_racks: "racks in inventory",
  discount_codes: "discount codes",
  affiliate_agreements_as_affiliate: "affiliate agreements",
  affiliate_payouts: "affiliate payouts",
  affiliate_email_invites_sent: "invites they sent",
  communication_logs: "message logs",
  gifts_total: "tote gifts",
};

type Check = { blockers: string[]; warnings: string[]; counts: Record<string, number>; subscription: boolean };

/** Lock and delete */
export function AccountPanel({ person: p }: { person: Person }) {
  const router = useRouter();
  const { busy, error, run } = useChange();
  const [deleting, setDeleting] = useState(false);
  const [check, setCheck] = useState<Check | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [working, setWorking] = useState(false);
  const name = personName(p);

  const open = async () => {
    setDeleting(true);
    setCheck(null);
    setProblem(null);
    setTyped("");
    try {
      const [user, realtor] = await Promise.all([getUserDeletionPreflight(p.id), p.roles.includes("realtor") ? getRealtorDeletionPreflight(p.id) : null]);
      if (!user.success || realtor?.error) return setProblem(user.error ?? realtor?.error ?? FAILED);
      setCheck({
        blockers: [...new Set([...user.blockers, ...(realtor?.blockers ?? [])])],
        warnings: [...new Set([...user.warnings, ...(realtor?.warnings ?? [])])],
        counts: { ...user.counts, ...(realtor ? { gifts_total: realtor.counts.gifts_total } : {}) },
        subscription: user.stripe.has_subscription,
      });
    } catch {
      setProblem(FAILED);
    }
  };

  const remove = async () => {
    setWorking(true);
    setProblem(null);
    const r = await deleteUserCompletely(p.id, typed).catch(() => null);
    if (r?.success) return router.replace("/dashboard/admin/people");
    setWorking(false);
    setProblem(r ? (r.error ?? "The account wasn't deleted.") : "We lost the connection before it finished. Go back to People to see if the account is still there.");
  };

  const removed = check ? Object.entries(COUNT_WORDS).filter(([k]) => (check.counts[k] ?? 0) > 0) : [];

  return (
    <Panel title="Account">
      <div className="divide-y divide-slate-800">
        {p.is_suspended ? (
          <div className="p-4 pt-2">
            <button type="button" disabled={!!busy} onClick={() => run("lock", async () => from(await toggleInstallerSuspension(p.id, false)))} className={smallPrimary}>
              <Busy on={!!busy}>Unlock account</Busy>
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={!!busy}
            onClick={() => {
              if (window.confirm(`Lock ${name} out? They can't use their dashboard until you unlock it.`)) run("lock", async () => from(await toggleInstallerSuspension(p.id, true)));
            }}
            className="block min-h-[3.25rem] w-full px-4 py-2.5 text-left hover:bg-slate-800/60 disabled:opacity-50"
          >
            <span className="block font-bold">{busy ? "Locking" : "Lock account"}</span>
            <span className="block text-sm text-slate-400">Keeps everything, but they can&apos;t use their dashboard</span>
          </button>
        )}
        <button type="button" onClick={open} className="block min-h-[3.25rem] w-full px-4 py-2.5 text-left hover:bg-slate-800/60">
          <span className="block font-bold text-red-300">Delete account</span>
          <span className="block text-sm text-slate-400">You see what goes with it first</span>
        </button>
      </div>
      {error && <div className="p-4 pt-2"><ErrorNote>{error}</ErrorNote></div>}

      {deleting && (
        <FullView title={`Delete ${name}`} onClose={() => !working && setDeleting(false)}>
          {!check && !problem && <p className="text-slate-300">Checking what this account has</p>}
          {check && check.blockers.length > 0 && (
            <div className="rounded-2xl bg-slate-900 p-4">
              <p className="font-bold">This account can&apos;t be deleted yet</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-300">{check.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
            </div>
          )}
          {check && check.blockers.length === 0 && (
            <>
              <div className="rounded-2xl bg-slate-900 p-4">
                <p className="font-bold">This can&apos;t be undone</p>
                <p className="mt-1 text-slate-300">
                  {removed.length ? `Their sign-in, profile and these go for good: ${removed.map(([k, w]) => `${check.counts[k]} ${w}`).join(", ")}.` : "Their sign-in and profile go for good."}
                  {check.subscription && " Their Pro subscription is cancelled today."}
                </p>
                {check.warnings.length > 0 && <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-yellow-400">{check.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
              </div>
              <label className="block">
                <span className="mb-1.5 block font-semibold">Type DELETE to confirm</span>
                <input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" autoComplete="off" className={inputCls} />
              </label>
              <button type="button" disabled={typed !== "DELETE" || working} onClick={remove} className="min-h-14 w-full rounded-xl bg-red-600 text-lg font-extrabold text-white hover:bg-red-500 disabled:opacity-40">
                {working ? "Deleting" : "Delete for good"}
              </button>
            </>
          )}
          <ErrorNote>{problem}</ErrorNote>
          {!working && (
            <button type="button" onClick={() => setDeleting(false)} className={`${smallBtn} w-full`}>
              Keep the account
            </button>
          )}
        </FullView>
      )}
    </Panel>
  );
}
