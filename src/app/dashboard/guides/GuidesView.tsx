"use client";

// ═══════════════════════════════════════════════════════════════════════════
// Guides and plans: build plans first (a picture, the name, and Open or the
// price), then the install-day checklist, videos and other installers.
// Plans they don't own open their own page before anyone is asked to pay.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Check, ChevronRight, ClipboardList, FolderOpen, Instagram, Loader2, Play, Users } from "lucide-react";
import { createChairBundleCheckout, createChairPlanCheckout } from "@/app/actions/chair-plans";
import type { InstallerDiyResult } from "@/app/actions/installer-diy-plans";
import { createJigPlanCheckout, getJigPlanContent } from "@/app/actions/jig-plans";
import RackDrawing from "@/components/build/RackDrawing";
import { UsdSymbol } from "@/components/currency/CurrencyContext";
import FullView, { useView } from "@/components/dashboard/FullView";
import { useChecks } from "@/components/dashboard/job/useChecks";
import PageHeader from "@/components/dashboard/PageHeader";
import { Busy, Card, ErrorNote, OpenRow, primaryBtn, secondaryBtn } from "@/components/dashboard/ui";
import LadderJigGuide, { JigDiagram, JigPdfCard } from "@/components/plans/LadderJigGuide";
import { LADDER_JIG_PRICE } from "@/lib/ladder-jig";
import { railTops2x4 } from "@/lib/rails2x4";

const VIEWS = ["jig", "chair", "checklist"] as const;
const CHAIR_PHOTO = "/images/chair-plans/low-back-adirondack-preview.png";
const JIG_MARKS = railTops2x4(6);

const VIDEOS = [
  { title: "How to quote a job", detail: "From picking a size to sending the quote", href: "https://youtu.be/LC2uZlzrHx0" },
  { title: "Using the 3D designer", detail: "What customers see, and how their design reaches you", href: "https://youtu.be/a1buHgU4i58" },
  { title: "Marketing your business", detail: "Sharing your link and following up", href: "https://youtu.be/KygzEUkQJ64" },
];

const CHECKLIST = [
  { id: "studs", text: "Find the studs", detail: "Use a magnetic stud finder" },
  { id: "header", text: "Level the header rail", detail: "A laser level helps" },
  { id: "verticals", text: "Secure the verticals", detail: 'Use 3" screws at the studs' },
  { id: "totes", text: "Put in the totes and check the fit", detail: "Each one should slide in and out easily" },
  { id: "cleanup", text: "Clean up", detail: "Wipe down the racks and sweep the area" },
];

const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400";
const row = `flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-800/60 active:bg-slate-800 ${focus}`;
const dollars = (cents: number) => (cents / 100).toFixed(cents % 100 ? 2 : 0);

export default function GuidesView({ diy, jigOwned, chairOwned, unconfirmed }: { diy: InstallerDiyResult; jigOwned: boolean; chairOwned: boolean; unconfirmed: boolean }) {
  const { view, open, close } = useView(VIEWS);
  const { checks, toggle, clear } = useChecks("install-day");
  const ticked = CHECKLIST.filter((c) => checks[c.id]).length;

  // Links from before each plan had its own page
  useEffect(() => {
    if (window.location.hash === "#chair-plans") window.location.replace("/dashboard/guides?view=chair");
  }, []);

  const included = diy.ok && !!diy.includedWith;
  return (
    <div className="min-h-screen bg-slate-950">
      <PageHeader title="Guides and plans" back="/dashboard/more" />
      <main className="mx-auto max-w-2xl space-y-3 p-4">
        <section aria-labelledby="plans" className="overflow-hidden rounded-2xl bg-slate-900">
          <h2 id="plans" className="px-4 pb-2 pt-4 text-lg font-extrabold text-white">
            Build plans
          </h2>
          {!diy.ok && (
            <div className="px-4 pb-3">
              <ErrorNote>{diy.error}</ErrorNote>
            </div>
          )}
          <ul className="divide-y divide-slate-800">
            {diy.ok &&
              diy.products.map((p) => (
                <li key={p.id}>
                  {/* A full load: the designer is its own app */}
                  <a href={p.designHref} className={row}>
                    <PlanRow
                      art={<RackDrawing cols={p.id === "mini" ? 3 : 4} rows={p.id === "mini" ? 3 : 2} width={p.id === "mini" ? 24 : 86.5} height={p.id === "mini" ? 24 : 42} totes wheels={false} top toteType="HDX" />}
                      title={p.name}
                      detail={p.id === "mini" ? "Any size, for 6.5 qt totes" : "Any size, with a PDF and 3D guide"}
                      owned={p.owned || included}
                      cta="Design"
                      price={p.price}
                    />
                  </a>
                </li>
              ))}
            <li>
              <button type="button" onClick={() => open("jig")} className={row}>
                <PlanRow art={<JigDiagram marks={JIG_MARKS} showLabels={false} />} title="Ladder jig" detail="Build ladder frames faster, all the same" owned={jigOwned} price={LADDER_JIG_PRICE} />
              </button>
            </li>
            <li>
              {chairOwned ? (
                <Link href="/dashboard/chair-plans" className={row}>
                  <ChairRow owned />
                </Link>
              ) : (
                <button type="button" onClick={() => open("chair")} className={row}>
                  <ChairRow />
                </button>
              )}
            </li>
            {diy.ok && diy.libraryHref && (
              <li>
                <a href={diy.libraryHref} className={row}>
                  <FolderOpen className="h-5 w-5 shrink-0 text-yellow-400" aria-hidden />
                  <span className="min-w-0 flex-1 font-bold text-white">Rack plans you&apos;ve made</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />
                </a>
              </li>
            )}
          </ul>
          {diy.ok && diy.products.some((p) => !p.owned && !included) && (
            <p className="border-t border-slate-800 px-4 py-3 text-sm text-slate-400">
              Buy rack plans with <span className="break-all text-slate-300">{diy.email}</span> so they show up here.
            </p>
          )}
        </section>

        <div className="overflow-hidden rounded-2xl bg-slate-900">
          <OpenRow
            icon={ClipboardList}
            title="Install-day checklist"
            detail={ticked === CHECKLIST.length ? "All done" : ticked > 0 ? `${ticked} of ${CHECKLIST.length} done` : `${CHECKLIST.length} steps to tick off on site`}
            tone={ticked === CHECKLIST.length ? "done" : undefined}
            onClick={() => open("checklist")}
          />
        </div>

        <Links title="Videos" items={VIDEOS.map((v) => ({ ...v, icon: Play }))} />
        <Links
          title="See how others do it"
          items={[
            { title: "Installer community", detail: "Ask questions and see what's working", href: "/community", icon: Users },
            { title: "Builds on Instagram", detail: "Tag @storagenetwork.app when you post yours", href: "https://www.instagram.com/storagenetwork.app/", icon: Instagram },
          ]}
        />
      </main>

      {view === "jig" && (
        <FullView title="Ladder jig" onClose={close}>
          {jigOwned ? <JigPlans /> : <JigOffer unconfirmed={unconfirmed} />}
        </FullView>
      )}
      {view === "chair" && (
        <FullView title="Low Boy Adirondack chair" onClose={close}>
          <ChairOffer />
        </FullView>
      )}
      {view === "checklist" && (
        <FullView title="Install-day checklist" subtitle={`${ticked} of ${CHECKLIST.length} done`} onClose={close}>
          <ul className="divide-y divide-slate-800 overflow-hidden rounded-2xl bg-slate-900">
            {CHECKLIST.map((c) => {
              const done = !!checks[c.id];
              return (
                <li key={c.id}>
                  <button type="button" role="checkbox" aria-checked={done} onClick={() => toggle(c.id)} className={row}>
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 ${done ? "border-emerald-500 bg-emerald-500 text-slate-950" : "border-slate-600"}`} aria-hidden>
                      {done && <Check className="h-5 w-5" strokeWidth={3} />}
                    </span>
                    <span className="min-w-0">
                      <span className={`block font-bold ${done ? "text-slate-400 line-through" : "text-white"}`}>{c.text}</span>
                      <span className="block text-sm text-slate-400">{c.detail}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {ticked > 0 && (
            <button type="button" onClick={clear} className={secondaryBtn}>
              Clear for the next job
            </button>
          )}
        </FullView>
      )}
    </div>
  );
}

function PlanRow({ art, title, detail, owned, price, cta = "Open" }: { art: React.ReactNode; title: string; detail: string; owned: boolean; price: number; cta?: string }) {
  return (
    <>
      <span className="flex h-14 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-950 p-1 [&_svg]:max-h-12 [&_svg]:w-full" aria-hidden>
        {art}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-bold text-white">{title}</span>
        <span className="block text-sm text-slate-400">{detail}</span>
      </span>
      <span className={`shrink-0 font-extrabold ${owned ? "text-yellow-400" : "text-white"}`}>
        {owned ? (
          cta
        ) : (
          <>
            <UsdSymbol />
            {dollars(price)}
          </>
        )}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />
    </>
  );
}

function ChairRow({ owned = false }: { owned?: boolean }) {
  return <PlanRow art={<Image src={CHAIR_PHOTO} alt="" width={128} height={94} className="h-full w-full rounded-lg object-cover" />} title="Adirondack chair" detail="A chair to sell with your racks" owned={owned} price={1800} />;
}

function Links({ title, items }: { title: string; items: { title: string; detail: string; href: string; icon: typeof Play }[] }) {
  return (
    <section aria-label={title} className="overflow-hidden rounded-2xl bg-slate-900">
      <h2 className="px-4 pb-1 pt-4 text-lg font-extrabold text-white">{title}</h2>
      <ul className="divide-y divide-slate-800">
        {items.map(({ title: name, detail, href, icon: Icon }) => (
          <li key={href}>
            <a href={href} {...(href.startsWith("http") && { target: "_blank", rel: "noopener noreferrer" })} className={row}>
              <Icon className="h-5 w-5 shrink-0 text-yellow-400" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-white">{name}</span>
                <span className="block text-sm text-slate-400">{detail}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── Plans they own ──────────────────────────────────────────────────────

function JigPlans() {
  const [result, setResult] = useState<Awaited<ReturnType<typeof getJigPlanContent>> | null>(null);
  useEffect(() => {
    getJigPlanContent().then(setResult, () => setResult({ ok: false, error: "Couldn't load the plans. Check your connection and refresh." }));
  }, []);
  if (!result) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-yellow-400" aria-label="Loading the plans" />
      </div>
    );
  }
  if (!result.ok) return <ErrorNote>{result.error}</ErrorNote>;
  return (
    <>
      <JigPdfCard content={result.content} edition="installer" />
      <LadderJigGuide content={result.content} />
    </>
  );
}

// ── Plans they don't own yet ────────────────────────────────────────────

function useCheckout() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function pay(id: string, start: () => Promise<{ success: boolean; url?: string; error?: string }>) {
    setBusy(id);
    setError(null);
    try {
      const r = await start();
      if (r.success && r.url) return window.location.assign(r.url); // stays busy until the page changes
      setError(r.error || "Couldn't open checkout. Please try again.");
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    }
    setBusy(null);
  }
  return { busy, error, pay };
}

function Points({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2">
      {items.map((t) => (
        <li key={t} className="flex gap-2.5 text-slate-200">
          <Check className="mt-1 h-4 w-4 shrink-0 text-emerald-400" aria-hidden />
          {t}
        </li>
      ))}
    </ul>
  );
}

function JigOffer({ unconfirmed }: { unconfirmed: boolean }) {
  const { busy, error, pay } = useCheckout();
  return (
    <>
      {unconfirmed && <ErrorNote>We couldn&apos;t confirm your payment yet. If you paid, refresh in a minute before trying again.</ErrorNote>}
      <div className="rounded-2xl bg-slate-900 p-4">
        <JigDiagram marks={JIG_MARKS} showLabels={false} />
        <p className="mt-4 text-lg font-bold leading-snug text-white">Stop measuring every ladder. Drop the pieces in, line up the marks and fasten.</p>
        <div className="mt-4">
          <Points items={["Every rail at the same height, on every ladder", "Shopping list, cut list and numbered steps", "A PDF to print or keep on your phone"]} />
        </div>
        <p className="mt-4 text-sm text-slate-400">You&apos;ll need one sheet of OSB, three 2x4s and screws to build it.</p>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <button type="button" disabled={!!busy} onClick={() => pay("jig", createJigPlanCheckout)} className={primaryBtn}>
        <Busy on={!!busy}>
          <span>
            Buy the plans, <UsdSymbol />
            {dollars(LADDER_JIG_PRICE)}
          </span>
        </Busy>
      </button>
      <p className="text-center text-sm text-slate-400">Pay once. They open here right after.</p>
    </>
  );
}

function ChairOffer() {
  const { busy, error, pay } = useCheckout();
  return (
    <>
      <Image src={CHAIR_PHOTO} alt="A finished Low Boy Adirondack chair" width={800} height={589} className="aspect-[5/4] w-full rounded-2xl bg-slate-900 object-cover object-left" />
      <Card>
        <p className="text-lg font-bold leading-snug text-white">A low outdoor chair built from standard lumber, easy to offer after a rack install.</p>
        <div className="mt-4">
          <Points items={["3D build guide and printable plans", "Cut list, with every cut drawn point to point", "What to charge, and how to offer it"]} />
        </div>
      </Card>
      <ErrorNote>{error}</ErrorNote>
      <button type="button" disabled={!!busy} onClick={() => pay("plans", createChairPlanCheckout)} className={primaryBtn}>
        <Busy on={busy === "plans"}>
          <span>
            Buy the plans, <UsdSymbol />18
          </span>
        </Busy>
      </button>
      <Card title="Building several?">
        <p className="mb-3 text-slate-300">
          The 1/2&quot; MDF template set ships to you, so you can trace every piece. With the plans it&apos;s <UsdSymbol />60, <UsdSymbol />30 less than buying them apart.
        </p>
        <button type="button" disabled={!!busy} onClick={() => pay("bundle", createChairBundleCheckout)} className={secondaryBtn}>
          <Busy on={busy === "bundle"}>
            <span>
              Buy plans and template, <UsdSymbol />60
            </span>
          </Busy>
        </button>
        <p className="mt-2 text-sm text-slate-400">
          Added later, the template is <UsdSymbol />72.
        </p>
      </Card>
    </>
  );
}
