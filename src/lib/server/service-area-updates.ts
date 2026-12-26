import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { invalidateInstallerCacheForUser } from "@/lib/cache";
import { DEFAULT_SERVICE_MILES, areaMatches } from "@/lib/geo/service-area";
import { postalKey } from "@/lib/geo/postal";
import { saveServiceArea } from "./service-area";

// One-time update (migration 247): areas made before the distance set them get
// matched to it. The old area is kept on the row first.

type Todo = {
  installer_id: string;
  old_zips: string[] | null;
  profiles: { service_zip: string | null; service_radius_miles: number | null; service_zips: string[] | null; active: boolean | null } | null;
};

export async function runServiceAreaUpdates(db: SupabaseClient, limit = 50): Promise<{ changed: number; same: number; failed: number }> {
  const out = { changed: 0, same: 0, failed: 0 };
  const { data, error } = await db
    .from("service_area_updates")
    .select("installer_id, old_zips, profiles ( service_zip, service_radius_miles, service_zips, active )")
    .is("done_at", null)
    .limit(limit);
  if (error) throw new Error(error.message);

  for (const todo of (data ?? []) as unknown as Todo[]) {
    const id = todo.installer_id;
    const p = todo.profiles;
    const row = (v: Record<string, unknown>) => db.from("service_area_updates").update(v).eq("installer_id", id);
    const home = postalKey(p?.service_zip ?? "");
    // Closed since it was queued
    if (!p || !home || p.active === false) {
      await row({ done_at: new Date().toISOString() });
      out.same++;
      continue;
    }

    const miles = p.service_radius_miles ?? DEFAULT_SERVICE_MILES;
    const zips = p.service_zips ?? [];
    const { data: manual, error: manualError } = await db.from("territory_zips").select("zip").eq("installer_id", id).eq("is_manual", true);
    if (manualError) {
      out.failed++;
      continue;
    }
    const extras = (manual ?? []).map((m) => m.zip as string);
    if (areaMatches(home, miles, zips, extras)) {
      await row({ done_at: new Date().toISOString(), new_zip_count: zips.length });
      out.same++;
      continue;
    }

    // Never overwrite the first copy: a retry would save the new area as the old one
    if (!todo.old_zips) {
      const { error: keepError } = await row({ old_zips: zips, old_manual_zips: extras, old_radius_miles: miles });
      if (keepError) {
        console.error("[ServiceAreaUpdates] couldn't keep the old area:", keepError.message);
        out.failed++;
        continue;
      }
    }
    const saved = await saveServiceArea(db, id, home, miles, { keepExtras: true });
    if (!saved.ok) {
      out.failed++;
      continue;
    }
    await row({ done_at: new Date().toISOString(), new_zip_count: saved.zips.length });
    await invalidateInstallerCacheForUser(id);
    out.changed++;
  }
  return out;
}
