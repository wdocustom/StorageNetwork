import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import zipcodes from "@/lib/zipcodes";
import { DEFAULT_SERVICE_MILES, areaZips, clampServiceMiles } from "@/lib/geo/service-area";

// An installer's booking area: every ZIP within the distance they set, plus
// any extras they added by hand from farther out.
//
// profiles.service_zips is what customer pages search. territory_zips holds
// the same ZIPs one per row, and remembers which one is home and which are
// extras.

const PAGE = 1000; // Supabase returns at most this many rows
const CHUNK = 200; // Keeps ZIP lists in a query from making the URL too long

type Row = { zip: string; is_manual: boolean };

async function currentRows(db: SupabaseClient, installerId: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("territory_zips")
      .select("zip, is_manual")
      .eq("installer_id", installerId)
      .order("zip")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as Row[]));
    if ((data?.length ?? 0) < PAGE) return rows;
  }
}

export type SavedArea = { ok: true; zips: string[]; extras: string[] } | { ok: false; error: string };

/**
 * Set where an installer can be booked. The profile changes only after the new
 * rows are in, so a failure part way leaves the old area working.
 */
export async function saveServiceArea(
  db: SupabaseClient,
  installerId: string,
  homeZip: string,
  miles: number = DEFAULT_SERVICE_MILES,
  opts: { keepExtras?: boolean; profile?: Record<string, unknown> } = {}
): Promise<SavedArea> {
  const info = zipcodes.lookup(homeZip);
  if (!info) return { ok: false, error: "ZIP / postal code not found." };
  const radius = clampServiceMiles(miles);
  const area = areaZips(homeZip, radius);
  const inArea = new Set(area);

  try {
    const before = await currentRows(db, installerId);
    const extras = opts.keepExtras ? before.filter((r) => r.is_manual && !inArea.has(r.zip)).map((r) => r.zip) : [];
    const zips = [...area, ...extras];

    const rows = area.map((zip) => ({ zip, installer_id: installerId, is_home_zip: zip === homeZip, is_manual: false }));
    for (let i = 0; i < rows.length; i += PAGE) {
      const { error } = await db.from("territory_zips").upsert(rows.slice(i, i + PAGE), { onConflict: "zip,installer_id" });
      if (error) throw new Error(error.message);
    }

    const { error } = await db
      .from("profiles")
      .update({
        ...opts.profile,
        service_zip: homeZip,
        service_radius_miles: radius,
        service_zips: zips,
        latitude: info.latitude,
        longitude: info.longitude,
      })
      .eq("id", installerId);
    if (error) throw new Error(error.message);

    const keep = new Set(zips);
    const gone = before.filter((r) => !keep.has(r.zip)).map((r) => r.zip);
    for (let i = 0; i < gone.length; i += CHUNK) {
      const { error: removeError } = await db.from("territory_zips").delete().eq("installer_id", installerId).in("zip", gone.slice(i, i + CHUNK));
      // Customers are matched on the profile, so leftovers here do no harm
      if (removeError) console.error("[ServiceArea] old ZIPs not cleared:", removeError.message);
    }
    return { ok: true, zips, extras };
  } catch (e) {
    console.error("[ServiceArea] save failed:", e instanceof Error ? e.message : e);
    return { ok: false, error: "Couldn't save your service area. Please try again." };
  }
}
