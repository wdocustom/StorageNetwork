"use client";

// "Get found locally": the channels that work beyond Facebook Marketplace,
// each a tile that opens step by step (a bottom sheet on phones) with text
// ready to copy for this installer's city, business and booking link, and a
// Done toggle saved on their profile.

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  ChevronRight,
  Clapperboard,
  ExternalLink,
  Handshake,
  Loader2,
  MapPin,
  MapPinned,
  QrCode,
  Signpost,
  Star,
  Tent,
  Users,
} from "lucide-react";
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
import { card, CardHead, CopyField, CopyText, input, Pill, primaryBtn, secondaryBtn, Sheet, Steps } from "./ui";

const ext = "inline-flex items-center gap-1 font-semibold text-yellow-400 underline";

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="mt-1 space-y-1">
      {items.map((t) => (
        <li key={t} className="flex gap-2">
          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-yellow-400" />
          <span>{t}</span>
        </li>
      ))}
    </ul>
  );
}

interface Channel {
  id: PlaybookId;
  icon: React.ReactNode;
  title: string;
  why: string;
  optional?: boolean;
  body: React.ReactNode;
}

export default function Playbook({
  installer,
  initial,
  hasPartners,
  hasDiscountCodes,
}: {
  installer: Installer;
  initial: PlaybookProgress;
  hasPartners: boolean;
  hasDiscountCodes: boolean;
}) {
  const [progress, setProgress] = useState(initial);
  const [open, setOpen] = useState<PlaybookId | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewUrl, setReviewUrl] = useState(initial.googleReviewUrl ?? "");
  const [urlNote, setUrlNote] = useState<string | null>(null);
  const [qr, setQr] = useState(false);
  const i = installer;

  const isDone = (id: PlaybookId) => progress.done.includes(id);
  const toggle = async (id: PlaybookId) => {
    const on = !isDone(id);
    const before = progress;
    setProgress({ ...progress, done: on ? [...progress.done, id] : progress.done.filter((d) => d !== id) });
    setSaving(true);
    setError(null);
    const res = await setPlaybookDone(id, on).catch(() => ({ ok: false as const, error: "Couldn't save that. Try again." }));
    setSaving(false);
    if (res.ok) setProgress(res.progress);
    else {
      setProgress(before);
      setError(res.error);
    }
  };
  const saveUrl = async () => {
    const v = reviewUrl.trim();
    if (v && !isReviewUrl(v)) {
      setUrlNote("That doesn't look like a Google review link. Use the link from \u201cAsk for reviews\u201d.");
      return;
    }
    setUrlNote("Saving…");
    const res = await setGoogleReviewUrl(v).catch(() => ({ ok: false as const, error: "Couldn't save that. Try again." }));
    if (res.ok) {
      setProgress(res.progress);
      setUrlNote(v ? "Saved. Your review text below uses it." : "Removed.");
    } else setUrlNote(res.error);
  };

  const google = progress.googleReviewUrl;
  const channels: Channel[] = [
    {
      id: "google-profile",
      icon: <MapPinned className="h-5 w-5" />,
      title: "Google Business Profile",
      why: "Show up when someone searches \u201cgarage storage near me\u201d.",
      body: (
        <>
          <Steps
            steps={[
              {
                title: "Start your profile",
                body: (
                  <>
                    Open{" "}
                    <a href="https://business.google.com/create" target="_blank" rel="noopener noreferrer" className={ext}>
                      Google Business Profile <ExternalLink className="h-3 w-3" />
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
                    Pick <strong>Google</strong> in the AI Script Generator above and feature a job you finished. Attach its photo and put your link on the post&apos;s Book button.
                  </>
                ),
              },
              {
                title: "Save your review link here",
                body: (
                  <>
                    In your profile tap <strong>Ask for reviews</strong>, copy the link and paste it below. Your review text (next card) uses it.
                    <span className="mt-2 flex gap-2">
                      <input
                        value={reviewUrl}
                        onChange={(e) => setReviewUrl(e.target.value)}
                        placeholder="https://g.page/r/..."
                        inputMode="url"
                        aria-label="Google review link"
                        className={input}
                      />
                      <button type="button" onClick={saveUrl} className={`${secondaryBtn} shrink-0`}>
                        Save
                      </button>
                    </span>
                    {urlNote && <span className="mt-1 block text-xs text-slate-400">{urlNote}</span>}
                  </>
                ),
              },
            ]}
            done={isDone("google-profile")}
          />
        </>
      ),
    },
    {
      id: "reviews",
      icon: <Star className="h-5 w-5" />,
      title: "Reviews and referrals",
      why: "Past customers are your best salespeople. Ask every time.",
      body: (
        <>
          <Steps
            steps={[
              {
                title: "Text a review request the day you finish",
                body: (
                  <>
                    {google ? "It links to your Google reviews." : "Save your Google review link in the Google card first so this text has it."}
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
                    <Link href="/dashboard/profile" className={ext}>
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
            done={isDone("reviews")}
          />
        </>
      ),
    },
    {
      id: "nextdoor",
      icon: <MapPin className="h-5 w-5" />,
      title: "Nextdoor",
      why: "Neighbors ask each other who to hire. Be the name that comes up.",
      body: (
        <Steps
          steps={[
            {
              title: "Claim a free business page",
              body: (
                <>
                  Go to{" "}
                  <a href="https://business.nextdoor.com" target="_blank" rel="noopener noreferrer" className={ext}>
                    Nextdoor for business <ExternalLink className="h-3 w-3" />
                  </a>
                  , add your service area and a photo of a finished rack.
                </>
              ),
            },
            { title: "Post like a neighbor", body: <CopyText title="Neighbor post" text={nextdoorPost(i)} /> },
            { title: "Reply when someone asks for a recommendation", body: <CopyText title="Reply template" text={nextdoorReply(i)} /> },
            { title: "Ask happy customers to recommend you", body: <CopyText title="Recommendation ask" text={nextdoorRecommendAsk(i)} /> },
          ]}
          done={isDone("nextdoor")}
        />
      ),
    },
    {
      id: "partners",
      icon: <Handshake className="h-5 w-5" />,
      title: "Referral partners",
      why: "Businesses that already talk to your customers send them to you.",
      body: (
        <>
          <Steps
            steps={[
              {
                title: "Pick 3 businesses from this list",
                body: (
                  <ul className="mt-1 space-y-2">
                    {PARTNER_TARGETS.map((p) => (
                      <li key={p.who} className="rounded-lg bg-slate-950/60 px-3 py-2">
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
            done={isDone("partners")}
          />
          <Link href="/dashboard/referral-partners" className={`${primaryBtn} mt-4 w-full`}>
            Open referral partners <ArrowRight className="h-4 w-4" />
          </Link>
        </>
      ),
    },
    {
      id: "neighborhood",
      icon: <Signpost className="h-5 w-5" />,
      title: "Neighborhood after every install",
      why: "The neighbors saw your truck. Tell them what you built.",
      body: (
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
                    <button type="button" onClick={() => setQr(true)} className={`${secondaryBtn} mt-2 w-full`}>
                      <QrCode className="h-4 w-4" /> Get my QR code
                    </button>
                  </>
                ),
              },
            ]}
            done={isDone("neighborhood")}
          />
          <p className="mt-3 text-xs text-slate-500">Any local print shop or online printer can make these from the text above.</p>
        </>
      ),
    },
    {
      id: "short-video",
      icon: <Clapperboard className="h-5 w-5" />,
      title: "Short videos",
      why: "Reels, TikTok, Shorts: a 20-second install sells better than any post.",
      body: (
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
              body: "The same video works on Instagram Reels, TikTok, YouTube Shorts and your Facebook page. Pick TikTok in the generator above for a full script.",
            },
          ]}
          done={isDone("short-video")}
        />
      ),
    },
    {
      id: "fb-groups",
      icon: <Users className="h-5 w-5" />,
      title: "Local Facebook groups",
      why: "Community groups, not Marketplace: neighbors talking, not kits for sale.",
      body: (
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
              body: "When someone comments or messages, reply with your configurator link in Messenger. It's clickable there. Pick FB Group in the generator above for more posts.",
            },
          ]}
          done={isDone("fb-groups")}
        />
      ),
    },
    {
      id: "events",
      icon: <Tent className="h-5 w-5" />,
      title: "Local events",
      why: "Later, when you have a few installs to show.",
      optional: true,
      body: <Bullets items={EVENT_IDEAS} />,
    },
  ];

  const doneCount = channels.filter((c) => isDone(c.id)).length;
  const current = channels.find((c) => c.id === open) ?? null;

  return (
    <section className={card} aria-label="Get found locally">
      <CardHead
        icon={<MapPinned className="h-5 w-5" />}
        title="Get found locally"
        desc="Ways to find customers beyond Marketplace. Each one takes a few minutes; tap to see the steps."
        pill={<Pill tone={doneCount ? "emerald" : "slate"}>{doneCount}/{channels.length} done</Pill>}
      />
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {channels.map((c) => {
          const done = isDone(c.id);
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => setOpen(c.id)}
                className="flex min-h-[64px] w-full items-center gap-3 rounded-2xl bg-slate-900/70 p-3 text-left ring-1 ring-slate-800 transition hover:ring-slate-600"
              >
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${done ? "bg-emerald-400/10 text-emerald-400" : "bg-yellow-400/10 text-yellow-400"}`}>
                  {done ? <Check className="h-5 w-5" /> : c.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5 font-extrabold text-white">
                    {c.title}
                    {done && <Pill tone="emerald">Done</Pill>}
                    {c.optional && !done && <Pill tone="slate">Later</Pill>}
                  </span>
                  <span className="mt-0.5 block text-xs leading-snug text-slate-400">{c.why}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
              </button>
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-sm text-rose-300">
          {error}
        </p>
      )}

      {current && (
        <Sheet
          title={current.title}
          onClose={() => setOpen(null)}
          footer={
            <button
              type="button"
              onClick={() => toggle(current.id)}
              disabled={saving}
              aria-pressed={isDone(current.id)}
              className={isDone(current.id) ? `${secondaryBtn} w-full border-emerald-500/40 text-emerald-300` : `${primaryBtn} w-full`}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {isDone(current.id) ? "Done (tap to undo)" : "Mark as done"}
            </button>
          }
        >
          <p className="mb-4 text-sm text-slate-400">{current.why}</p>
          <div className="text-sm text-slate-300">{current.body}</div>
          {error && (
            <p role="alert" className="mt-3 text-sm text-rose-300">
              {error}
            </p>
          )}
        </Sheet>
      )}

      {qr && (
        <QrLightbox value={i.link} title="Your booking link" caption={i.name} filename={`${i.name.replace(/[^\w -]+/g, "").trim() || "booking"} QR`} onClose={() => setQr(false)}>
          <p className="text-center text-sm text-slate-500">Print it on your yard sign, door hangers and truck magnet.</p>
        </QrLightbox>
      )}
    </section>
  );
}
