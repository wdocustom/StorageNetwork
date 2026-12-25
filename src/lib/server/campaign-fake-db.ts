import type { SupabaseClient } from "@supabase/supabase-js";

// For the campaign tests (mini-upsell.test.ts, inventory-upsell.test.ts)

/** Just enough of Supabase: tables of rows, filters, and unique (email, campaign). */
export function fakeDb(tables: Record<string, Record<string, unknown>[]>, failing?: string): SupabaseClient {
  let n = 0;
  const from = (table: string) => {
    const rows = (tables[table] ??= []);
    const tests: ((r: Record<string, unknown>) => boolean)[] = [];
    let act: "select" | "delete" | "update" = "select";
    let patch: Record<string, unknown> = {};
    let inserted: Record<string, unknown> | null = null;
    let error: { message: string } | null = table === failing ? { message: "down" } : null;
    const run = () => {
      const hit = rows.filter((r) => tests.every((t) => t(r)));
      if (act === "delete") tables[table] = rows.filter((r) => !hit.includes(r));
      if (act === "update") hit.forEach((r) => Object.assign(r, patch));
      return hit;
    };
    const q = {
      select: () => q,
      order: () => q,
      in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), q),
      eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
      gte: (k: string, v: string) => (tests.push((r) => String(r[k]) >= v), q),
      like: (k: string, v: string) => (tests.push((r) => String(r[k]).startsWith(v.slice(0, -1))), q),
      range: async () => ({ data: error ? null : run(), error }),
      insert: (r: Record<string, unknown>) => {
        if (rows.some((x) => x.email === r.email && x.campaign === r.campaign)) error = { message: "duplicate" };
        else rows.push((inserted = { id: `send-${++n}`, sent_at: new Date().toISOString(), ...r }));
        return q;
      },
      update: (p: Record<string, unknown>) => ((act = "update"), (patch = p), q),
      delete: () => ((act = "delete"), q),
      single: async () => ({ data: inserted, error }),
      maybeSingle: async () => ({ data: run()[0] ?? null, error }),
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: run(), error }).then(ok),
    };
    return q;
  };
  return { from } as unknown as SupabaseClient;
}
