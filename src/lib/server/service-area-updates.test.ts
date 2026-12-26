import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/cache", () => ({ invalidateInstallerCacheForUser: vi.fn(async () => {}) }));
let saveOk = true;
const save = vi.fn(async (..._a: unknown[]) => (saveOk ? { ok: true, zips: ["a", "b"], extras: [] } : { ok: false, error: "down" }));
vi.mock("./service-area", () => ({ saveServiceArea: (...a: unknown[]) => save(...a) }));

import { runServiceAreaUpdates } from "./service-area-updates";
import { areaZips } from "@/lib/geo/service-area";

let todo: Record<string, unknown>[] = [];
const wrote: Record<string, unknown>[] = [];
const db = {
  from: (table: string) => {
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "is", "eq", "limit"]) chain[m] = () => chain;
    chain.update = (v: Record<string, unknown>) => (wrote.push(v), chain);
    chain.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: table === "territory_zips" ? [{ zip: "50301" }] : todo, error: null }).then(ok);
    return chain;
  },
} as unknown as SupabaseClient;
const job = (zips: string[], o: Record<string, unknown> = {}) => ({ installer_id: "me", old_zips: null, profiles: { service_zip: "68102", service_radius_miles: 25, service_zips: zips, active: true }, ...o });

beforeEach(() => {
  saveOk = true;
  wrote.length = 0;
  save.mockClear();
});

describe("runServiceAreaUpdates", () => {
  it("keeps the old area before changing it", async () => {
    todo = [job(["68102", "50301"])];
    expect(await runServiceAreaUpdates(db)).toEqual({ changed: 1, same: 0, failed: 0 });
    expect(wrote[0]).toEqual({ old_zips: ["68102", "50301"], old_manual_zips: ["50301"], old_radius_miles: 25 });
    expect(save).toHaveBeenCalledWith(db, "me", "68102", 25, { keepExtras: true });
    expect(wrote[1]).toMatchObject({ new_zip_count: 2, done_at: expect.any(String) });
  });
  it("tries again later after a failure, without replacing the kept copy", async () => {
    saveOk = false;
    todo = [job(["68102"], { old_zips: ["68102"] })];
    expect((await runServiceAreaUpdates(db)).failed).toBe(1);
    expect(wrote).toEqual([]);
  });
  it("leaves matching areas and closed accounts alone", async () => {
    todo = [job([...areaZips("68102", 25), "50301"]), job(["68102"], { profiles: { service_zip: "68102", active: false } })];
    expect(await runServiceAreaUpdates(db)).toEqual({ changed: 0, same: 2, failed: 0 });
    expect(save).not.toHaveBeenCalled();
  });
});
