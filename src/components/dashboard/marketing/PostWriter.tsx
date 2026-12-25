"use client";

// Writes a post: what it's about, where it's going, done. The finished post
// takes the screen's place, with what to do next on that site.

import { useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import type { RecentJob } from "@/lib/server/marketing";
import { MARKETPLACE_CHECKLIST, QUALITY_ANGLE, marketplaceListing, seasonFor, type Installer } from "@/lib/marketing-playbook";
import { PLACES, PRODUCTS, TONES, splitPost, type Place, type Tone } from "@/lib/post-writer";
import { logActivityClient } from "@/lib/activity-client";
import { Busy, Card, CopyButton, ErrorNote, inputCls, primaryBtn, quietBtn, secondaryBtn } from "@/components/dashboard/ui";
import { Choices, CopyText, PickRow } from "./ui";
import { useWriter } from "./useWriter";

/** What the post is about: "season", "quality", "own", "job:{id}" or "product:{id}" */
export type Topic = string;

const FEW = 5;
const PLACE_KEY = "marketing-place";

export default function PostWriter({ installer, zip, jobs, start }: { installer: Installer & { business: string | null }; zip: string | null; jobs: RecentJob[]; start: Topic }) {
  const season = seasonFor();
  const [topic, setTopic] = useState<Topic>(start);
  const [own, setOwn] = useState("");
  const [place, setPlace] = useState<Place>("nextdoor");
  const [tone, setTone] = useState<Tone>("casual");
  const [allPlaces, setAllPlaces] = useState(false);
  const [copied, setCopied] = useState(false);
  const { script, busy, error, write, clear } = useWriter();
  const top = useRef<HTMLDivElement>(null);
  const where = PLACES.find((p) => p.id === place)!;

  // Most installers post in the same place every time
  useEffect(() => {
    const saved = localStorage.getItem(PLACE_KEY);
    if (PLACES.some((p) => p.id === saved)) setPlace(saved as Place);
  }, []);
  useEffect(() => {
    if (script) top.current?.scrollIntoView({ block: "start" });
  }, [script]);

  function go() {
    const [kind, id] = topic.split(":");
    const about =
      kind === "season" ? season.prompt : kind === "quality" ? QUALITY_ANGLE.prompt : kind === "own" ? own.trim() : kind === "product" ? PRODUCTS.find((p) => p.id === id)?.prompt : undefined;
    localStorage.setItem(PLACE_KEY, place);
    setCopied(false);
    write({
      mode: "post",
      platform: place,
      tone,
      city: installer.city,
      state: installer.state,
      zip,
      bookingLink: installer.link,
      businessName: installer.business,
      customTopic: about || undefined,
      // The server loads this job's facts itself; only the id travels
      realJobId: kind === "job" ? id : undefined,
    });
  }

  if (script) {
    const { post, tips } = splitPost(script);
    const used = () => {
      setCopied(true);
      logActivityClient({ action: "social_generate", pagePath: "/dashboard/marketing", detail: { platform: place } });
    };
    return (
      <div ref={top} className="scroll-mt-4 space-y-3">
        <Card title={`Your ${where.label === "Anywhere else" ? "" : `${where.label} `}post`}>
          <p className={`whitespace-pre-line break-words rounded-xl bg-slate-950 p-3.5 leading-relaxed text-white ${busy ? "opacity-50" : ""}`}>{post}</p>
          <div className="mt-3 space-y-2.5">
            {copied && where.open ? (
              <>
                <a href={where.open} target="_blank" rel="noopener noreferrer" className={primaryBtn}>
                  Open {where.label} <ExternalLink className="h-5 w-5" aria-hidden />
                </a>
                <p role="status" className="text-center text-sm font-medium text-emerald-400">
                  Copied. Paste it there and add a photo.
                </p>
              </>
            ) : (
              <CopyButton text={post} label="Copy the post" className={primaryBtn} onCopied={used} />
            )}
            <div className="flex gap-2.5">
              <button
                type="button"
                className={secondaryBtn}
                onClick={async () => {
                  if (!navigator.share) return;
                  try {
                    await navigator.share({ text: post });
                    used();
                  } catch {
                    /* closed the share sheet */
                  }
                }}
                hidden={typeof navigator === "undefined" || !navigator.share}
              >
                Share
              </button>
              <button type="button" onClick={go} disabled={busy} className={secondaryBtn}>
                <Busy on={busy}>Write another</Busy>
              </button>
            </div>
            <ErrorNote>{error}</ErrorNote>
          </div>
        </Card>
        <Card title="When you post it">
          <ul className="list-disc space-y-1.5 pl-5 text-slate-300">
            <li>{where.link}</li>
            {topic.startsWith("job:") && <li>Add a photo of this build. Real photos get the most replies.</li>}
            {tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <CopyButton text={installer.link} label="Copy your booking link" className={`${secondaryBtn} mt-3`} onCopied={() => logActivityClient({ action: "copy_link", pagePath: "/dashboard/marketing" })} />
        </Card>
        <button type="button" onClick={clear} className={`${quietBtn} w-full`}>
          Change what it&apos;s about
        </button>
      </div>
    );
  }

  return (
    <div ref={top} className="scroll-mt-4 space-y-3">
      <section aria-labelledby="about" className="overflow-hidden rounded-2xl bg-slate-900">
        <h2 id="about" className="px-4 pb-1 pt-4 text-lg font-extrabold text-white">
          What&apos;s it about?
        </h2>
        <div role="radiogroup" aria-labelledby="about" className="divide-y divide-slate-800">
          <PickRow on={topic === "season"} title={season.label} detail={season.hook} onClick={() => setTopic("season")} />
          {jobs.slice(0, 2).map((j) => (
            <PickRow key={j.id} on={topic === `job:${j.id}`} title={j.built} detail={["A job you finished", j.where].filter(Boolean).join(" ")} onClick={() => setTopic(`job:${j.id}`)} />
          ))}
          <PickRow on={topic === "quality"} title="Why yours is built to last" detail="Bolted to the studs, not a flat-pack kit" onClick={() => setTopic("quality")} />
          <PickRow on={topic.startsWith("product:")} title="One thing you build" detail="Racks, overhead, shelving, raised beds, chairs" onClick={() => !topic.startsWith("product:") && setTopic("product:tote-racks")} />
          {topic.startsWith("product:") && (
            <div className="px-4 py-3">
              <Choices label="Which one" value={topic.slice(8)} options={PRODUCTS.map((p) => [p.id, p.label] as const)} onChange={(id) => setTopic(`product:${id}`)} />
            </div>
          )}
          <PickRow on={topic === "own"} title="Something else" onClick={() => setTopic("own")} />
          {topic === "own" && (
            <div className="px-4 py-3">
              <textarea
                autoFocus
                rows={3}
                value={own}
                onChange={(e) => setOwn(e.target.value)}
                aria-label="What's the post about?"
                placeholder="I'm at the farmers market this Saturday"
                className={`${inputCls} py-3`}
              />
            </div>
          )}
        </div>
      </section>

      <Card title="Where will you post it?">
        <Choices label="Where" value={place} options={PLACES.filter((p, i) => allPlaces || i < FEW || p.id === place).map((p) => [p.id, p.label] as const)} onChange={setPlace} />
        {!allPlaces && (
          <button type="button" onClick={() => setAllPlaces(true)} className={quietBtn}>
            More places
          </button>
        )}
        <p className="mt-2 text-slate-300">{where.tip}</p>
        {place === "facebook-marketplace" && (
          <div className="mt-3 border-t border-slate-800 pt-3">
            <CopyText title="Or use this listing as it is" text={marketplaceListing(installer)} />
            <ul className="mt-3 list-disc space-y-1 pl-5 text-slate-300">
              {MARKETPLACE_CHECKLIST.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
        )}
        <label className="mt-4 flex items-center gap-3 border-t border-slate-800 pt-4">
          <span className="font-bold text-white">Style</span>
          <select value={tone} onChange={(e) => setTone(e.target.value as Tone)} className={`${inputCls} [color-scheme:dark]`}>
            {TONES.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {tone === "urgent" && <p className="mt-2 text-sm text-amber-200">Only use this one if it&apos;s true.</p>}
      </Card>

      <div className="sticky bottom-0 -mx-4 space-y-2 bg-slate-950 px-4 py-3">
        <ErrorNote>{error}</ErrorNote>
        <button type="button" onClick={go} disabled={busy || (topic === "own" && !own.trim())} className={primaryBtn}>
          {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />} {busy ? "Writing it now" : "Write my post"}
        </button>
      </div>
    </div>
  );
}
