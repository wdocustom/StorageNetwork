"use server";

import { citySlugForZip } from "@/lib/server/tote-rental-cities";

/** The directory's ZIP search: where to send them. */
export async function findToteCity(zip: string): Promise<{ ok: true; slug: string } | { ok: false; error: string }> {
  const z = (zip ?? "").trim();
  if (!/^\d{5}$/.test(z)) return { ok: false, error: "Enter a 5-digit ZIP code." };
  const slug = citySlugForZip(z);
  return slug ? { ok: true, slug } : { ok: false, error: "We couldn't find that ZIP code." };
}
