"use client";

// The packing list on a customer's rental page. A few days before the
// drop-off it shows how it works, in pictures. Once the totes are there they
// scan one, take a photo, check the list, and scan the next. Nothing to write
// on a tote: its QR label says which one it is. Free with the rental, and
// still readable after the totes go back.

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Lock, ScanLine, Search } from "lucide-react";
import { scanRentalTote, type MoveTote, type RentalList } from "@/app/actions/tote-moves";
import { PackingSteps } from "@/components/totes/PackingArt";
import { ToteIcon } from "@/components/totes/ToteArt";
import ToteCamera from "@/components/totes/ToteCamera";
import ToteContents from "@/components/totes/ToteContents";
import { codeFromScan, formatToteCode } from "@/lib/tote-codes";
import { plural } from "@/lib/tote-changes";

const card = "scroll-mt-4 rounded-[var(--r)] bg-white p-5 ring-1 ring-[var(--line)] sm:p-6";
const nameOf = (t: MoveTote) => t.nickname ?? (t.room ? `${t.room} tote` : `Tote ${formatToteCode(t.code)}`);
const countOf = (t: MoveTote) => t.items.reduce((n, i) => n + i.quantity, 0);

export default function PackingList({
  slug,
  token,
  lid,
  list,
  arrived,
  arrives,
  rented,
}: {
  slug: string;
  token: string;
  lid: string;
  list: RentalList | null;
  /** The totes are with them */
  arrived: boolean;
  /** "Wednesday" */
  arrives: string | null;
  rented: number;
}) {
  const [totes, setTotes] = useState<MoveTote[]>(list?.totes ?? []);
  const [open, setOpen] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const [scanning, setScanning] = useState(false);
  const [how, setHow] = useState(false);
  const top = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const linked = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    top.current?.scrollIntoView({ block: "start" });
    heading.current?.focus({ preventScroll: true });
  }, [open]);
  const go = (id: string | null) => {
    moved.current = true;
    setOpen(id);
  };

  const q = find.trim().toLowerCase();
  // The thing itself first; a room, a kind or a tote's name only when nothing's called that
  const hits = useMemo(() => {
    if (!q) return [];
    const every = totes.flatMap((t) => t.items.map((item) => ({ t, item })));
    const named = every.filter(({ item }) => item.name.toLowerCase().includes(q));
    return named.length ? named : every.filter(({ t, item }) => [t.nickname, t.room, item.category].some((x) => x?.toLowerCase().includes(q)));
  }, [totes, q]);

  const scan = async (scanned: string) => {
    // "Scan the next tote", with the phone still pointed at this one
    if (open && codeFromScan(scanned) === totes.find((t) => t.moveToteId === open)?.code) return "That's the tote you have open. Point at the next one.";
    const r = await scanRentalTote(slug, token, scanned);
    if (!r.ok) return r.error;
    setTotes(r.list.totes);
    setFind("");
    setScanning(false);
    go(r.open);
    // After this, the phone's own camera opens their totes too. Best effort:
    // it can't be done from a business's own domain, where Scan a tote still works.
    if (!linked.current) {
      linked.current = true;
      fetch(r.list.accessUrl, { mode: "no-cors", credentials: "include", referrerPolicy: "no-referrer" }).catch(() => {});
    }
    return null;
  };
  const scanButton = (text: string) => (
    <button type="button" onClick={() => setScanning(true)} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-[var(--r-btn)] bg-[var(--deep)] px-5 text-lg font-extrabold text-white hover:brightness-125">
      <ScanLine className="h-6 w-6" aria-hidden /> {text}
    </button>
  );
  const camera = scanning && <ToteCamera onScan={scan} onClose={() => setScanning(false)} />;

  const tote = totes.find((t) => t.moveToteId === open);
  if (tote) {
    return (
      <section ref={top} className={card} aria-labelledby="packing-title">
        <button type="button" onClick={() => go(null)} className="-mt-2 flex min-h-11 items-center gap-1 font-bold underline-offset-4 hover:underline">
          <ChevronLeft className="h-5 w-5" aria-hidden /> All my totes
        </button>
        <div className="mb-4 mt-1 flex items-center gap-3">
          <ToteIcon lid={lid} className="h-11 w-auto shrink-0" />
          <h2 id="packing-title" ref={heading} tabIndex={-1} className="min-w-0 text-2xl font-extrabold leading-tight outline-none">
            {tote.items.length || tote.nickname ? nameOf(tote) : "Got it. This tote is yours."}
            <span className="block text-base font-normal text-[#56657B]">Label {formatToteCode(tote.code)}</span>
          </h2>
        </div>
        <ToteContents
          key={tote.moveToteId}
          tote={tote}
          rental={token}
          lid={lid}
          readOnly={tote.returned}
          next={scanButton("Scan the next tote")}
          onChange={(p) => setTotes((l) => l.map((t) => (t.moveToteId === tote.moveToteId ? { ...t, ...p } : t)))}
        />
        {camera}
      </section>
    );
  }

  if (!totes.length) {
    return (
      <section ref={top} className={card} aria-labelledby="packing-title">
        <h2 id="packing-title" ref={heading} tabIndex={-1} className="text-2xl font-extrabold outline-none">
          Know what&apos;s in every tote
        </h2>
        <p className="mb-4 mt-1 text-lg text-[#3F5068]">
          Your rental comes with a packing list, free. Unpack in the right order, and never open ten totes to find the coffee maker.
        </p>
        {arrived && <div className="mb-4">{scanButton("Scan your first tote")}</div>}
        <PackingSteps lid={lid} />
        {!arrived && (
          <p className="mt-4 text-lg font-extrabold">
            The scan button shows up here when your totes arrive{arrives ? ` ${arrives}` : ""}.
          </p>
        )}
        <p className="mt-3 flex items-start gap-2 text-sm text-[#56657B]">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> Only people with this page&apos;s link can see your list.
        </p>
        {camera}
      </section>
    );
  }

  const packed = totes.filter((t) => t.items.length).length;
  const items = totes.reduce((n, t) => n + countOf(t), 0);
  const back = totes.every((t) => t.returned);
  return (
    <section ref={top} className={card} aria-labelledby="packing-title">
      <h2 id="packing-title" ref={heading} tabIndex={-1} className="text-2xl font-extrabold outline-none">
        Your packing list
      </h2>
      <p className="mt-1 text-[#3F5068]">
        {back ? `${plural(items, "item")} in ${plural(packed, "tote")}. Your totes went back, and your list stays here.` : `${packed} of ${rented} totes listed, ${plural(items, "item")}.`}
      </p>
      {!back && <div className="mt-4">{scanButton("Scan a tote")}</div>}
      {items > 0 && (
        <label className="mt-3 flex items-center gap-2 rounded-[var(--r-in)] border border-[#C9D3E0] px-3.5 focus-within:border-[var(--deep)] focus-within:ring-2 focus-within:ring-[#0E1A2B]/15">
          <Search className="h-5 w-5 shrink-0 text-[#66758A]" aria-hidden />
          <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find anything" aria-label="Find an item" className="min-w-0 flex-1 bg-transparent py-3 text-base outline-none placeholder:text-[#66758A]" />
        </label>
      )}
      {q && !hits.length ? (
        <p className="mt-4 text-[#56657B]">Nothing listed matches &ldquo;{find.trim()}&rdquo;.</p>
      ) : (
        <ul className="mt-3 divide-y divide-[#E6EAF0]">
          {q
            ? hits.slice(0, 60).map(({ t, item }) => <Row key={item.id} lid={lid} title={item.name} sub={[nameOf(t), t.nickname && t.room].filter(Boolean).join(", ")} code={t.code} onClick={() => go(t.moveToteId)} />)
            : totes.map((t) => <Row key={t.moveToteId} lid={lid} title={nameOf(t)} sub={t.items.length ? [t.nickname && t.room, plural(countOf(t), "item")].filter(Boolean).join(", ") : "Nothing listed yet"} code={t.code} onClick={() => go(t.moveToteId)} />)}
        </ul>
      )}
      {!back && (
        <>
          <button type="button" aria-expanded={how} onClick={() => setHow(!how)} className="mt-2 min-h-11 font-bold underline underline-offset-4">
            How it works
          </button>
          {how && (
            <div className="mt-2">
              <PackingSteps lid={lid} />
            </div>
          )}
        </>
      )}
      {camera}
    </section>
  );
}

function Row({ lid, title, sub, code, onClick }: { lid: string; title: string; sub: string; code: string; onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="flex min-h-16 w-full items-center gap-3 py-2 text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--deep)]">
        <ToteIcon lid={lid} className="h-8 w-auto shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold leading-snug">{title}</span>
          <span className="block text-[#56657B]">{sub}</span>
        </span>
        <span className="shrink-0 text-sm font-bold tabular-nums text-[#56657B]">{formatToteCode(code)}</span>
        <ChevronRight className="h-5 w-5 shrink-0 text-[#66758A]" aria-hidden />
      </button>
    </li>
  );
}
