// /success-stories — tote rental businesses on Storage Network and how they
// grew, by the numbers.

import type { Metadata } from "next";
import Link from "next/link";
import { legible } from "@/app/fonts/legible";
import { formatCents } from "@/lib/tote-business";
import { cachedPublishedStories, type LoadedStory } from "@/lib/server/success-stories";
import { SiteHeader } from "@/app/moving-guides/Parts";
import { StartCta, monthYear } from "./Parts";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Tote rental success stories, by the numbers | Storage Network",
  description: "How local tote rental businesses grew on Storage Network: where they started, bookings and revenue week by week, and the outreach that got them there.",
  alternates: { canonical: "/success-stories" },
};

export default async function SuccessStoriesHub() {
  const stories = await cachedPublishedStories().catch(() => [] as LoadedStory[]);
  return (
    <div className={`${legible.className} min-h-screen bg-[#F5F7FA] text-[#0E1A2B]`}>
      <header className="bg-[#0E1A2B] text-white">
        <div className="mx-auto max-w-3xl px-4 pb-12 pt-5 sm:pb-16">
          <SiteHeader crumbs={[{ href: "/rentals", label: "Start a rental business" }]} />
          <h1 className="mt-10 text-[36px] font-extrabold leading-[1.1] tracking-tight sm:text-[52px]">Success stories</h1>
          <p className="mt-4 max-w-xl text-xl text-[#C3CEDD]">Real tote rental businesses, where they started and how they grew. The numbers come straight from their accounts.</p>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-10 px-4 py-10 sm:py-14">
        {stories.length === 0 ? (
          <p className="text-lg">The first stories are being written. Check back soon.</p>
        ) : (
          <ul className="space-y-5">
            {stories.map(({ story, business, view }) => {
              const cover = story.images.find((i) => i.stage === "after") ?? story.images[0];
              return (
                <li key={story.id}>
                  <Link href={`/success-stories/${story.slug}`} className="group block overflow-hidden rounded-2xl bg-white ring-1 ring-[#DCE3EC] transition-shadow hover:shadow-lg sm:flex">
                    {cover && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={cover.url} alt="" className="h-48 w-full bg-[#EEF2F6] object-cover sm:h-auto sm:w-56" loading="lazy" />
                    )}
                    <div className="flex-1 p-5">
                      <p className="text-[15px] font-semibold text-[#3F5068]">
                        {business.name}
                        {business.city ? `, ${business.city}${business.state ? `, ${business.state}` : ""}` : ""}
                      </p>
                      <h2 className="mt-1 text-[22px] font-extrabold leading-snug group-hover:underline">{story.headline || `How ${business.name} grew`}</h2>
                      {story.summary && <p className="mt-2 text-[16px] text-[#2A3A50]">{story.summary}</p>}
                      <dl className="mt-4 grid grid-cols-3 gap-3">
                        <div>
                          <dt className="text-[13px] text-[#5A6B82]">Bookings</dt>
                          <dd className="text-[20px] font-extrabold tabular-nums">{view.now.bookings.toLocaleString("en-US")}</dd>
                        </div>
                        <div>
                          <dt className="text-[13px] text-[#5A6B82]">Booked</dt>
                          <dd className="text-[20px] font-extrabold tabular-nums">{formatCents(view.now.bookedCents)}</dd>
                        </div>
                        <div>
                          <dt className="text-[13px] text-[#5A6B82]">Since</dt>
                          <dd className="text-[20px] font-extrabold">{monthYear(view.startedOn)}</dd>
                        </div>
                      </dl>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <StartCta />
      </main>
    </div>
  );
}
