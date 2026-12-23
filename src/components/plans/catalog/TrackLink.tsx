"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { trackPlanEvent, type PlanEvent } from "@/lib/plan-events";

/** A link that counts its taps (plan_events), for server-rendered pages. */
export default function TrackLink({ event, detail, onClick, ...link }: ComponentProps<typeof Link> & { event: PlanEvent; detail?: string }) {
  return (
    <Link
      {...link}
      onClick={(e) => {
        trackPlanEvent(event, detail);
        onClick?.(e);
      }}
    />
  );
}
