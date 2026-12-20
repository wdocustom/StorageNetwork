"use client";

// "This month": the season's hook and a one-tap post for this week. The
// post comes from the AI Script Generator below, with the season as its
// angle (the same angle its Spring Cleaning / Holiday Prep chips use).

import { CalendarDays, PenLine } from "lucide-react";
import { seasonFor, type Season } from "@/lib/marketing-playbook";
import { card, CardHead, Pill, primaryBtn } from "./ui";

export default function SeasonCard({ onGenerate, now }: { onGenerate: (season: Season) => void; now?: Date }) {
  const season = seasonFor(now);
  const month = (now ?? new Date()).toLocaleDateString("en-US", { month: "long" });
  return (
    <section className={card}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <CardHead
            icon={<CalendarDays className="h-5 w-5" />}
            title={`This month: ${season.label}`}
            desc={`${season.hook}. People are thinking about it in ${month}; post while they are.`}
            pill={<Pill tone="yellow">{month}</Pill>}
          />
        </div>
        <button type="button" onClick={() => onGenerate(season)} className={`${primaryBtn} w-full sm:w-auto`}>
          <PenLine className="h-4 w-4" /> Generate this week&apos;s post
        </button>
      </div>
    </section>
  );
}
