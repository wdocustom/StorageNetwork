"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Plus } from "lucide-react";
import { adminBuildProspectPack, adminLinkLeadPack, adminMarkProspect } from "@/app/actions/admin-lead-packs";
import type { LeadPackSummary } from "@/lib/server/lead-packs";
import type { ProspectView } from "@/lib/server/tote-prospects";
import type { ProspectEvent } from "@/lib/tote-prospects";
import { STEPS, STEP_ABOUT, STEP_LABEL, stepCounts, stepOf, type Step } from "@/lib/outreach-steps";
import { AdminPage, Facts, Panel, Rows, adminDay, smallBtn, smallPrimary } from "@/components/admin/ui";
import FullView, { useView } from "@/components/dashboard/FullView";
import { CopyButton, ErrorNote, inputCls } from "@/components/dashboard/ui";
import MakePack from "./MakePack";

const NEXT_LABEL = { intro: "Copy intro", link: "Copy link message", check_in: "Copy check-in" } as const;
/** What sending each message (or hearing back) records */
const SENT: Record<"intro" | "link" | "check_in", ProspectEvent> = { intro: "intro_sent", link: "link_sent", check_in: "checked_in" };
const times = (n: number) => (n === 1 ? "once" : `${n} times`);

/** The one thing that last happened with them */
function lastly(p: ProspectView): string {
  if (p.pack?.signedUp) return `Signed up as ${p.pack.signedUp}`;
  if (p.sent.declined) return `Said no thanks ${adminDay(p.sent.declined)}`;
  if (p.status === "skipped" || p.status === "failed") return p.reason ?? (p.status === "failed" ? "The pack didn't build" : "Skipped");
  if ((p.pack?.views ?? 0) > 0) return `Opened it ${times(p.pack!.views)}${p.pack!.clicks ? `, tapped through ${times(p.pack!.clicks)}` : ""}`;
  if (p.asked) return p.asked.sent ? `Asked on the site ${adminDay(p.asked.at)}, emailed, not opened` : `Asked on the site ${adminDay(p.asked.at)}, pack on the way`;
  if (p.sent.link) return `Link sent ${adminDay(p.sent.link)}, not opened`;
  if (p.sent.saidYes) return `Said yes ${adminDay(p.sent.saidYes)}, needs the link`;
  if (p.sent.intro) return `Messaged ${adminDay(p.sent.intro)}`;
  return p.status === "ready" ? `${p.pack?.leads ?? 0} leads ready` : "Pack on the way";
}

function LinkForm({ token, slug }: { token: string; slug: string | null }) {
  const router = useRouter();
  const [value, setValue] = useState(slug ?? "");
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="rounded-2xl bg-slate-900 p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const r = await adminLinkLeadPack(token, value).catch(() => ({ ok: false, error: "That didn't save. Try again." }));
        setBusy(false);
        setSaid(r.ok ? { ok: true, text: value.trim() ? "Linked. Their leads are in their account." : "Unlinked." } : { ok: false, text: r.error ?? "That didn't save." });
        if (r.ok) router.refresh();
      }}
    >
      <label className="block font-bold" htmlFor="signed-up-as">
        Signed up another way?
      </label>
      <p className="mb-2 text-sm text-slate-400">Type their booking site address so this pack goes to their account.</p>
      <div className="flex gap-2">
        <input id="signed-up-as" value={value} onChange={(e) => setValue(e.target.value)} placeholder="their-address" autoCapitalize="none" className={inputCls} />
        <button disabled={busy} className={smallBtn}>
          Save
        </button>
      </div>
      {said && (
        <p role="status" className={`mt-2 text-sm ${said.ok ? "text-emerald-400" : "text-red-300"}`}>
          {said.text}
        </p>
      )}
    </form>
  );
}

const packToken = (url: string) => url.split("/").pop() ?? "";

function PackButtons({ url }: { url: string }) {
  return (
    <div className="flex gap-2">
      <a href={url} target="_blank" rel="noreferrer" className={`${smallBtn} flex-1`}>
        <ExternalLink className="h-4 w-4 text-yellow-400" aria-hidden /> Open pack
      </a>
      <CopyButton text={url} label="Copy link" className={`${smallBtn} flex-1`} />
    </div>
  );
}

function ProspectDetail({ p, onClose }: { p: ProspectView; onClose: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mark = async (event: ProspectEvent) => {
    setBusy(event);
    setError(null);
    const ok = await adminMarkProspect(p.id, event).catch(() => false);
    setBusy(null);
    if (ok) router.refresh();
    else setError("That didn't save. Try again.");
  };
  const build = async () => {
    setBusy("build");
    setError(null);
    const r = await adminBuildProspectPack(p.id).catch(() => ({ ok: false, error: "The pack didn't build. Try again in a minute." }));
    setBusy(null);
    if (!r.ok) setError(r.error ?? "The pack didn't build.");
    router.refresh();
  };
  const step = stepOf(p);
  const canBuild = !p.pack && ["queued", "failed", "skipped"].includes(p.status);

  return (
    <FullView title={p.name} subtitle={lastly(p)} onClose={onClose}>
      {p.next && (
        <section className="rounded-2xl bg-slate-900 p-4">
          <h3 className="text-lg font-extrabold">Next message</h3>
          <p className="mt-2 whitespace-pre-wrap rounded-xl bg-slate-950 p-3.5 text-slate-200">{p.next.dm}</p>
          <div className="mt-3 flex gap-2">
            <CopyButton text={p.next.dm} label="Copy message" className={`${smallPrimary} flex-1`} />
            <button type="button" disabled={!!busy} onClick={() => mark(SENT[p.next!.step])} className={`${smallBtn} flex-1`}>
              {busy === SENT[p.next.step] ? "Saving" : "I sent it"}
            </button>
          </div>
          <p className="mt-2 text-sm text-slate-400">Grokbot sends this on its next run unless you mark it sent.</p>
        </section>
      )}
      {(step === "offered" || step === "yes" || step === "opened") && !p.asked && (
        <section className="rounded-2xl bg-slate-900 p-4">
          <h3 className="mb-3 font-bold">Did they answer you?</h3>
          <div className="flex gap-2">
            {step === "offered" && (
              <button type="button" disabled={!!busy} onClick={() => mark("said_yes")} className={`${smallBtn} flex-1`}>
                {busy === "said_yes" ? "Saving" : "They said yes"}
              </button>
            )}
            <button
              type="button"
              disabled={!!busy}
              onClick={() => window.confirm(`Mark ${p.name} as not interested? Grokbot won't message them again.`) && mark("declined")}
              className={`${smallBtn} flex-1`}
            >
              {busy === "declined" ? "Saving" : "Not interested"}
            </button>
          </div>
        </section>
      )}
      {canBuild && (
        <section className="rounded-2xl bg-slate-900 p-4">
          {p.reason && <p className="mb-3 text-yellow-400">{p.reason}</p>}
          <button type="button" disabled={!!busy} onClick={build} className={`${smallPrimary} w-full`}>
            {busy === "build" ? "Building it, about 30 seconds" : p.status === "skipped" ? "Build a pack anyway" : p.status === "failed" ? "Try again" : "Build the pack now"}
          </button>
        </section>
      )}
      <ErrorNote>{error}</ErrorNote>
      {p.pack && <PackButtons url={p.pack.url} />}
      <Panel>
        <Facts
          rows={[
            ["Area", p.area],
            ["Profile", p.profileUrl ? <a className="text-yellow-400 hover:underline" href={p.profileUrl} target="_blank" rel="noreferrer">{p.instagram ? `@${p.instagram}` : "Open"}</a> : p.instagram ? `@${p.instagram}` : null],
            ["Website", p.website ? <a className="text-yellow-400 hover:underline" href={p.website} target="_blank" rel="noreferrer">{p.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}</a> : null],
            ["Email", p.asked ? <a className="text-yellow-400 hover:underline" href={`mailto:${p.asked.email}`}>{p.asked.email}</a> : null],
            ["Asked on the site", adminDay(p.asked?.at ?? null)],
            ["Found", adminDay(p.createdAt)],
            ["Leads in the pack", p.pack?.leads],
            ["Offered", adminDay(p.sent.intro)],
            ["Said yes", adminDay(p.sent.saidYes)],
            ["Link sent", adminDay(p.sent.link)],
            ["Opened", p.pack?.views ? times(p.pack.views) : null],
            ["Tapped through", p.pack?.clicks ? times(p.pack.clicks) : null],
            ["Checked in", adminDay(p.sent.checkIn)],
            ["Said no", adminDay(p.sent.declined)],
            ["Signed up as", p.pack?.signedUp],
          ]}
        />
      </Panel>
      {p.pack && <LinkForm token={packToken(p.pack.url)} slug={p.pack.signedUp} />}
    </FullView>
  );
}

function PackDetail({ p, onClose }: { p: LeadPackSummary; onClose: () => void }) {
  return (
    <FullView title={p.business} subtitle={p.area ?? undefined} onClose={onClose}>
      <PackButtons url={p.url} />
      <Panel>
        <Facts
          rows={[
            ["Leads", p.leads],
            ["Made", adminDay(p.created_at)],
            ["Opened", p.views ? `${times(p.views)}, first ${adminDay(p.first_viewed_at)}` : "Not yet"],
            ["Tapped through", p.clicks ? times(p.clicks) : null],
            ["Link works until", adminDay(p.expires_at)],
            ["Signed up as", p.signed_up?.slug],
          ]}
        />
      </Panel>
      <LinkForm token={p.token} slug={p.signed_up?.slug ?? null} />
    </FullView>
  );
}

export default function OutreachClient({ prospects, packs, firstStep }: { prospects: ProspectView[]; packs: LeadPackSummary[]; firstStep: Step | null }) {
  const counts = useMemo(() => stepCounts(prospects), [prospects]);
  // Opens on whoever is furthest along and still open
  const [step, setStep] = useState<Step>(firstStep ?? (["yes", "opened", "offered", "new"] as const).find((s) => counts[s] > 0) ?? "new");
  const [shown, setShown] = useState(30);
  const mine = useMemo(() => {
    const theirs = new Set(prospects.map((p) => p.pack?.url));
    return packs.filter((p) => !theirs.has(p.url));
  }, [packs, prospects]);
  const views = useMemo(() => ["make", ...prospects.map((p) => p.id), ...mine.map((p) => p.token)], [prospects, mine]);
  const { view, open, close } = useView(views);
  const list = prospects.filter((p) => stepOf(p) === step);
  const prospect = prospects.find((p) => p.id === view);
  const pack = mine.find((p) => p.token === view);

  const pick = (s: Step) => {
    setStep(s);
    setShown(30);
    window.history.replaceState(window.history.state, "", `?step=${s}`);
  };

  return (
    <AdminPage
      title="Outreach"
      subtitle={`${prospects.length} rental businesses found`}
      actions={
        <button type="button" onClick={() => open("make")} className={smallBtn}>
          <Plus className="h-4 w-4 text-yellow-400" aria-hidden /> Make a pack
        </button>
      }
    >
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Where they are">
        {STEPS.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={step === s}
            onClick={() => pick(s)}
            className={`rounded-xl px-3 py-2.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400 ${step === s ? "bg-yellow-400 text-slate-950" : "bg-slate-900 text-white hover:bg-slate-800"}`}
          >
            <span className="block text-xl font-extrabold tabular-nums">{counts[s]}</span>
            <span className={`block text-sm font-medium ${step === s ? "" : "text-slate-300"}`}>{STEP_LABEL[s]}</span>
          </button>
        ))}
      </div>

      <Panel title={STEP_LABEL[step]}>
        <p className="px-4 pb-3 text-sm text-slate-400">{list.length ? STEP_ABOUT[step] : prospects.length ? "Nobody here right now." : "Nobody yet. The first ones Grokbot finds show up here."}</p>
        {list.length > 0 && (
          <Rows>
            {list.slice(0, shown).map((p) => (
              <div key={p.id} className="flex items-center gap-2 pr-4 hover:bg-slate-800/60">
                <button type="button" onClick={() => open(p.id)} className="min-h-16 min-w-0 flex-1 px-4 py-2.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400">
                  <span className="block font-bold">{p.name}</span>
                  <span className="block text-sm text-slate-400">{p.area}</span>
                  <span className={`block text-sm ${step === "opened" || step === "yes" || step === "joined" ? "text-emerald-400" : "text-slate-400"}`}>{lastly(p)}</span>
                </button>
                {p.next && <CopyButton text={p.next.dm} label={NEXT_LABEL[p.next.step]} className={`${smallBtn} shrink-0`} />}
              </div>
            ))}
          </Rows>
        )}
        {list.length > shown && (
          <button type="button" onClick={() => setShown((n) => n + 30)} className="min-h-12 w-full border-t border-slate-800 font-bold text-yellow-400 hover:bg-slate-800/60">
            Show {Math.min(30, list.length - shown)} more
          </button>
        )}
      </Panel>

      {mine.length > 0 && (
        <Panel title="Packs you made">
          <Rows>
            {mine.map((p) => (
              <button key={p.token} type="button" onClick={() => open(p.token)} className="min-h-16 w-full px-4 py-2.5 text-left hover:bg-slate-800/60">
                <span className="block font-bold">{p.business}</span>
                <span className="block text-sm text-slate-400">{[p.area, `${p.leads} leads`].filter(Boolean).join(", ")}</span>
                <span className={`block text-sm ${p.signed_up || p.views ? "text-emerald-400" : "text-slate-400"}`}>{p.signed_up ? `Signed up as ${p.signed_up.slug}` : p.views ? `Opened it ${times(p.views)}` : `Made ${adminDay(p.created_at)}, not opened`}</span>
              </button>
            ))}
          </Rows>
        </Panel>
      )}

      {view === "make" && <MakePack onClose={close} />}
      {prospect && <ProspectDetail key={prospect.id} p={prospect} onClose={close} />}
      {pack && <PackDetail key={pack.token} p={pack} onClose={close} />}
    </AdminPage>
  );
}
