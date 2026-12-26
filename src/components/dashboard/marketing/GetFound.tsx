"use client";

// "Get found locally": the ways to find customers beyond Marketplace. A list
// that says what's next, and a guide for each with text ready to copy for
// this installer's city, business and booking link.

import { useState } from "react";
import Link from "next/link";
import { Check, ChevronRight, Clapperboard, Handshake, MapPin, MapPinned, QrCode, Signpost, Star, Tent, Users, type LucideIcon } from "lucide-react";
import QrLightbox from "@/components/qr/QrLightbox";
import { setGoogleReviewUrl, setPlaybookDone } from "@/app/actions/marketing-playbook";
import {
  EVENT_IDEAS,
  GBP_CATEGORY_HINT,
  GBP_PHOTOS,
  GROUP_RULES,
  PARTNER_TARGETS,
  SHOT_LIST,
  doorHanger,
  googleProfileCopy,
  groupPostAngles,
  isReviewUrl,
  nextdoorPost,
  nextdoorRecommendAsk,
  nextdoorReply,
  partnerPitch,
  referralAsk,
  reviewRequest,
  truckMagnet,
  videoCaption,
  videoHooks,
  yardSign,
  type Installer,
  type PlaybookId,
  type PlaybookProgress,
} from "@/lib/marketing-playbook";
import { Busy, Card, ErrorNote, inputCls, primaryBtn, secondaryBtn } from "@/components/dashboard/ui";
import { CopyField, CopyText, Steps } from "./ui";

const ext = "font-semibold text-yellow-400 underline hover:text-yellow-300";

/** What the home card and the list say about each one */
export const CHANNELS: { id: PlaybookId; icon: LucideIcon; title: string; why: string }[] = [
  { id: "google-profile", icon: MapPinned, title: "Google Business Profile", why: "Show up when someone searches \u201cgarage storage near me\u201d." },
  { id: "reviews", icon: Star, title: "Reviews and referrals", why: "Past customers are your best salespeople. Ask every time." },
  { id: "nextdoor", icon: MapPin, title: "Nextdoor", why: "Neighbors ask each other who to hire. Be the name that comes up." },
  { id: "partners", icon: Handshake, title: "Referral partners", why: "Businesses that already talk to your customers send them to you." },
  { id: "neighborhood", icon: Signpost, title: "Neighborhood after every install", why: "The neighbors saw your truck. Tell them what you built." },
  { id: "short-video", icon: Clapperboard, title: "Short videos", why: "Reels, TikTok, Shorts: a 20-second install sells better than any post." },
  { id: "fb-groups", icon: Users, title: "Local Facebook groups", why: "Community groups, not Marketplace: neighbors talking, not kits for sale." },
  { id: "events", icon: Tent, title: "Local events", why: "Later, when you have a few installs to show." },
];

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="mt-1.5 list-disc space-y-1 pl-5">
      {items.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  );
}

export function GetFoundList({ progress, onOpen }: { progress: PlaybookProgress; onOpen: (id: PlaybookId) => void }) {
  const next = CHANNELS.find((c) => !progress.done.includes(c.id));
  return (
    <>
      <p className="text-slate-300">Start at the top. Each one has the steps, and the words ready to copy.</p>
      <ul className="divide-y divide-slate-800 overflow-hidden rounded-2xl bg-slate-900">
        {CHANNELS.map((c) => {
          const done = progress.done.includes(c.id);
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onOpen(c.id)}
                className="flex min-h-[4.5rem] w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-800/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400"
              >
                {done ? <Check className="h-5 w-5 shrink-0 text-emerald-400" aria-label="Done" /> : <c.icon className={`h-5 w-5 shrink-0 ${c === next ? "text-yellow-400" : "text-slate-500"}`} aria-hidden />}
                <span className="min-w-0 flex-1">
                  <span className={`block font-bold ${done ? "text-slate-400" : "text-white"}`}>{c.title}</span>
                  <span className="block text-sm text-slate-400">{c.why}</span>
                </span>
                {c === next && <span className="shrink-0 rounded-lg bg-yellow-400 px-2.5 py-1 text-sm font-bold text-slate-950">Next</span>}
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function ChannelGuide({
  id,
  installer: i,
  progress,
  setProgress,
  hasPartners,
  hasDiscountCodes,
  onWrite,
  onDone,
}: {
  id: PlaybookId;
  installer: Installer;
  progress: PlaybookProgress;
  setProgress: (p: PlaybookProgress) => void;
  hasPartners: boolean;
  hasDiscountCodes: boolean;
  onWrite: () => void;
  /** Marked done: back to the list */
  onDone: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewUrl, setReviewUrl] = useState(progress.googleReviewUrl ?? "");
  const [urlNote, setUrlNote] = useState<string | null>(null);
  const [qr, setQr] = useState(false);
  const done = progress.done.includes(id);
  const google = progress.googleReviewUrl;

  async function toggle() {
    setSaving(true);
    setError(null);
    const res = await setPlaybookDone(id, !done).catch(() => ({ ok: false as const, error: "Couldn't save that. Please try again." }));
    setSaving(false);
    if (!res.ok) return setError(res.error);
    setProgress(res.progress);
    if (!done) onDone();
  }
  async function saveUrl() {
    const v = reviewUrl.trim();
    if (v && !isReviewUrl(v)) return setUrlNote("That doesn't look like a Google review link. Use the one from \u201cAsk for reviews\u201d.");
    setUrlNote("Saving…");
    const res = await setGoogleReviewUrl(v).catch(() => ({ ok: false as const, error: "Couldn't save that. Please try again." }));
    if (res.ok) setProgress(res.progress);
    setUrlNote(res.ok ? (v ? "Saved. Your review text uses it now." : "Removed.") : res.error);
  }

  const guides: Record<PlaybookId, React.ReactNode> = {
    "google-profile": (
        <>
          <Steps
            steps={[
              {
                title: "Start your profile",
                body: (
                  <>
                    Open{" "}
                    <a href="https://business.google.com/create" target="_blank" rel="noopener noreferrer" className={ext}>
                      Google Business Profile
                    </a>{" "}
                    and use your business name exactly as customers see it:
                    <CopyField value={googleProfileCopy(i)[0].text} label="business name" />
                  </>
                ),
              },
              { title: "Pick your category", body: GBP_CATEGORY_HINT },
              {
                title: "Choose \u201cNo\u201d for a location customers visit",
                body: "You go to them, so you're a service-area business. Google keeps your home address off your profile and only uses it to verify you.",
              },
              {
                title: "Add the areas you serve",
                body: (
                  <>
                    From your service area{i.areas.length > 20 ? " (Google takes 20)" : ""}:
                    <CopyField value={googleProfileCopy(i)[1].text} label="service areas" />
                  </>
                ),
              },
              {
                title: "Website and description",
                body: (
                  <>
                    <CopyField value={i.link} label="website" />
                    <CopyText title="Description" text={googleProfileCopy(i)[3].text} />
                  </>
                ),
              },
              { title: "Verify", body: "Google confirms you're real, usually with a short video or a code. It can take a few days." },
              {
                title: "Add photos",
                body: <Bullets items={GBP_PHOTOS} />,
              },
              {
                title: "Post once a week",
                body: (
                  <>
                    <button type="button" onClick={onWrite} className={ext}>Write a post</button>, pick Google, and feature a job you finished. Add its photo and put your link on the post&apos;s Book button.
                  </>
                ),
              },
              {
                title: "Save your review link here",
                body: (
                  <>
                    In your profile tap <strong>Ask for reviews</strong>, copy the link and paste it below. Your review text, in the Reviews guide, uses it.
                    <span className="mt-2 flex gap-2">
                      <input
                        value={reviewUrl}
                        onChange={(e) => setReviewUrl(e.target.value)}
                        placeholder="https://g.page/r/..."
                        inputMode="url"
                        aria-label="Google review link"
                        className={inputCls}
                      />
                      <button type="button" onClick={saveUrl} className={`${secondaryBtn} !w-auto shrink-0`}>
                        Save
                      </button>
                    </span>
                    {urlNote && <span className="mt-1.5 block text-sm text-slate-400">{urlNote}</span>}
                  </>
                ),
              },
            ]}
          />
        </>
      ),
    "reviews": (
        <>
          <Steps
            steps={[
              {
                title: "Text a review request the day you finish",
                body: (
                  <>
                    {google ? "It links to your Google reviews." : "Save your Google review link in the Google guide first so this text has it."}
                    <CopyText title="Review request" text={reviewRequest(i, google)} />
                  </>
                ),
              },
              {
                title: "A week later, ask for a referral",
                body: <CopyText title="Referral ask" text={referralAsk(i)} />,
              },
              {
                title: "Give them a reason to share",
                body: hasPartners ? (
                  <>
                    Make your happiest customers{" "}
                    <Link href="/dashboard/referral-partners" className={ext}>
                      referral partners
                    </Link>
                    : their own link gives friends a discount and pays them a cut.
                  </>
                ) : hasDiscountCodes ? (
                  <>
                    Give them one of your{" "}
                    <Link href="/dashboard/profile?view=prices" className={ext}>
                      discount codes
                    </Link>{" "}
                    to pass along to neighbors.
                  </>
                ) : (
                  <>
                    Set up a{" "}
                    <Link href="/dashboard/referral-partners" className={ext}>
                      referral partner
                    </Link>{" "}
                    link for them: friends get a discount, they get a cut.
                  </>
                ),
              },
            ]}
          />
        </>
      ),
    "nextdoor": (
        <Steps
          steps={[
            {
              title: "Claim a free business page",
              body: (
                <>
                  Go to{" "}
                  <a href="https://business.nextdoor.com" target="_blank" rel="noopener noreferrer" className={ext}>
                    Nextdoor for business
                  </a>
                  , add your service area and a photo of a finished rack.
                </>
              ),
            },
            { title: "Post like a neighbor", body: <CopyText title="Neighbor post" text={nextdoorPost(i)} /> },
            { title: "Reply when someone asks for a recommendation", body: <CopyText title="Reply template" text={nextdoorReply(i)} /> },
            { title: "Ask happy customers to recommend you", body: <CopyText title="Recommendation ask" text={nextdoorRecommendAsk(i)} /> },
          ]}
        />
      ),
    "partners": (
        <>
          <Steps
            steps={[
              {
                title: "Pick 3 businesses from this list",
                body: (
                  <ul className="mt-1 space-y-2">
                    {PARTNER_TARGETS.map((p) => (
                      <li key={p.who} className="rounded-xl bg-slate-950 px-3.5 py-2.5">
                        <span className="block font-bold text-white">{p.who}</span>
                        <span className="text-slate-400">{p.why}</span>
                      </li>
                    ))}
                  </ul>
                ),
              },
              { title: "Reach out with this", body: <CopyText title="Partner pitch" text={partnerPitch(i)} /> },
              {
                title: "Give each one their own link",
                body: "Add them as a referral partner: their clients get a discount, and they earn a cut of every job from their link.",
              },
            ]}
          />
          <Link href="/dashboard/referral-partners" className={`${secondaryBtn} mt-5`}>
            Open referral partners
          </Link>
        </>
      ),
    "neighborhood": (
        <>
          <Steps
            steps={[
              { title: "Yard sign on install day (ask first)", body: <CopyText title="Yard sign" text={yardSign(i)} /> },
              { title: "Door hangers or postcards on the 10 to 20 nearest houses", body: <CopyText title="Door hanger" text={doorHanger(i)} /> },
              { title: "A magnet on the truck or trailer", body: <CopyText title="Truck magnet" text={truckMagnet(i)} /> },
              {
                title: "Put your QR code on all of it",
                body: (
                  <>
                    It opens your booking link, where they design theirs and see the price.
                    <button type="button" onClick={() => setQr(true)} className={`${secondaryBtn} mt-2`}>
                      <QrCode className="h-5 w-5 text-yellow-400" aria-hidden /> Get your QR code
                    </button>
                  </>
                ),
              },
            ]}
          />
          <p className="mt-4 text-slate-400">Any local print shop or online printer can make these from the text above.</p>
        </>
      ),
    "short-video": (
        <Steps
          steps={[
            { title: "Film every install", body: <Bullets items={SHOT_LIST} /> },
            {
              title: "Open with a hook",
              body: (
                <>
                  {videoHooks(i).map((h, k) => (
                    <CopyField key={h} value={h} label={`hook ${k + 1}`} />
                  ))}
                </>
              ),
            },
            { title: "Caption and hashtags", body: <CopyText title="Caption" text={videoCaption(i)} /> },
            {
              title: "Post it everywhere",
              body: "The same video works on Instagram Reels, TikTok, YouTube Shorts and your Facebook page. For a full script, write a post and pick TikTok or Reels.",
            },
          ]}
        />
      ),
    "fb-groups": (
        <Steps
          steps={[
            { title: "Follow the group rules", body: <Bullets items={GROUP_RULES} /> },
            {
              title: "Post an angle that starts a conversation",
              body: (
                <>
                  {groupPostAngles(i).map((g) => (
                    <CopyText key={g.label} title={g.label} text={g.text} />
                  ))}
                </>
              ),
            },
            {
              title: "Move it to Messenger",
              body: "When someone comments or messages, reply with your booking link in Messenger. It's clickable there.",
            },
          ]}
        />
      ),
    "events": <Bullets items={EVENT_IDEAS} />,
  };

  return (
    <>
      <Card>
        <p className="mb-5 text-slate-300">{CHANNELS.find((c) => c.id === id)?.why}</p>
        <div className="text-slate-300">{guides[id]}</div>
      </Card>
      <ErrorNote>{error}</ErrorNote>
      <button type="button" onClick={toggle} disabled={saving} className={done ? secondaryBtn : primaryBtn}>
        <Busy on={saving}>{done ? "Mark as not done" : "Mark as done"}</Busy>
      </button>
      {qr && (
        <QrLightbox value={i.link} title="Your booking link" caption={i.name} filename={`${i.name.replace(/[^\w -]+/g, "").trim() || "booking"} QR`} onClose={() => setQr(false)}>
          <p className="text-center text-sm text-slate-500">Print it on your yard sign, door hangers and truck magnet.</p>
        </QrLightbox>
      )}
    </>
  );
}
