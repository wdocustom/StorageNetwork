import Link from "next/link";
import { legible } from "@/app/fonts/legible";
import type { LoadedStory } from "@/lib/server/success-stories";
import { IMAGE_STAGES, STAGE_LABEL, paragraphs, socialLink } from "@/lib/success-stories";
import { SiteHeader } from "@/app/moving-guides/Parts";
import { NumbersTable, Outreach, StartCta, WeeklyChart, monthYear } from "./Parts";

// One success story, laid out. Data comes from the page (or a preview).

export default function StoryArticle({ story, business, view }: LoadedStory) {
  const place = [business.city, business.state].filter(Boolean).join(", ");
  const social = socialLink(story.social_url);
  const body = paragraphs(story.body);
  const before = paragraphs(story.before_note);

  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`}>
      {story.status !== "published" && (
        <div className="bg-[#FFC42E] px-4 py-2 text-center text-[14px] font-semibold text-[#0E1A2B]">Draft preview. Only admins can see this page.</div>
      )}
      <header className="bg-[#0E1A2B] text-white">
        <div className="mx-auto max-w-3xl px-4 pb-12 pt-5 sm:pb-16">
          <SiteHeader crumbs={[{ href: "/rentals", label: "Start a rental business" }, { href: "/success-stories", label: "Success stories" }]} />
          <div className="mt-10 flex items-center gap-4">
            {business.logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={business.logoUrl} alt="" className="h-14 w-14 rounded-full bg-white object-cover ring-2 ring-white/20" />
            )}
            <div>
              <p className="text-[18px] font-bold">{business.name}</p>
              <p className="text-[15px] text-[#C3CEDD]">
                {place ? `${place}. ` : ""}On Storage Network since {monthYear(view.startedOn)}.
              </p>
            </div>
          </div>
          <h1 className="mt-6 text-[34px] font-extrabold leading-[1.1] tracking-tight sm:text-[48px]">{story.headline || `How ${business.name} grew`}</h1>
          {story.summary && <p className="mt-4 max-w-2xl text-[19px] leading-relaxed text-[#C3CEDD]">{story.summary}</p>}
          <div className="mt-6 flex flex-wrap gap-3">
            {social && (
              <a href={social.href} target="_blank" rel="noopener noreferrer" className="rounded-xl bg-white/10 px-4 py-2.5 text-[15px] font-bold ring-1 ring-white/20 hover:bg-white/20">
                See {business.name} on {social.platform}
              </a>
            )}
            {business.bookingUrl && (
              <a href={business.bookingUrl} className="rounded-xl bg-[#FFC42E] px-4 py-2.5 text-[15px] font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C]">
                Book totes with {business.name}
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-12 px-4 py-10 sm:py-14">
        <section>
          <h2 className="mb-4 text-[26px] font-extrabold">By the numbers</h2>
          <NumbersTable view={view} />
        </section>

        {(before.length > 0 || story.images.some((i) => i.stage === "before")) && (
          <section>
            <h2 className="mb-4 text-[26px] font-extrabold">Where they started</h2>
            {before.map((p, i) => (
              <p key={i} className="mb-4 text-[18px] leading-relaxed text-[#2A3A50]">
                {p}
              </p>
            ))}
            <Images images={story.images.filter((i) => i.stage === "before")} />
          </section>
        )}

        {view.weeks.length >= 2 && (
          <section>
            <h2 className="mb-4 text-[26px] font-extrabold">Week by week</h2>
            <WeeklyChart weeks={view.weeks} />
          </section>
        )}

        <section>
          <h2 className="mb-4 text-[26px] font-extrabold">How they grew</h2>
          {body.map((p, i) => (
            <p key={i} className="mb-4 text-[18px] leading-relaxed text-[#2A3A50]">
              {p}
            </p>
          ))}
          <Outreach view={view} />
          {IMAGE_STAGES.filter((st) => st !== "before").map((st) => {
            const imgs = story.images.filter((i) => i.stage === st);
            return imgs.length ? (
              <div key={st} className="mt-8">
                <h3 className="mb-3 text-[18px] font-extrabold">{STAGE_LABEL[st]}</h3>
                <Images images={imgs} />
              </div>
            ) : null;
          })}
        </section>

        {story.quote && (
          <figure className="border-l-4 border-[#FFC42E] pl-5">
            <blockquote className="text-[22px] font-semibold leading-snug">&ldquo;{story.quote}&rdquo;</blockquote>
            {story.quote_by && <figcaption className="mt-3 text-[16px] text-[#3F5068]">{story.quote_by}</figcaption>}
          </figure>
        )}

        <StartCta />
        <p className="text-[14px] text-[#5A6B82]">
          Numbers come straight from {business.name}&apos;s Storage Network account and update automatically. Customers and partners are never named.{" "}
          <Link href="/success-stories" className="underline underline-offset-2">
            More success stories
          </Link>
        </p>
      </main>
    </div>
  );
}

function Images({ images }: { images: { url: string; caption: string }[] }) {
  if (!images.length) return null;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {images.map((img) => (
        <figure key={img.url} className="overflow-hidden rounded-2xl bg-white ring-1 ring-[#DCE3EC]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={img.url} alt={img.caption || "Screenshot"} className="max-h-[520px] w-full object-contain bg-[#EEF2F6]" loading="lazy" />
          {img.caption && <figcaption className="px-4 py-3 text-[15px] text-[#3F5068]">{img.caption}</figcaption>}
        </figure>
      ))}
    </div>
  );
}
