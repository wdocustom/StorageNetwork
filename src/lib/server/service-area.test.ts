import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

vi.mock("server-only", () => ({}));

import { saveServiceArea } from "./service-area";
import { areaMatches, areaZips } from "@/lib/geo/service-area";
import zipcodes from "@/lib/zipcodes";

// A small stand-in for the two tables. Like Supabase, it returns at most 1000
// rows at a time.
type Row = { zip: string; installer_id: string; is_home_zip: boolean; is_manual: boolean };
let rows: Row[] = [];
let profile: Record<string, unknown> = {};
let failUpsert = false;

const db = {
  from: (table: string) => {
    let op = "select";
    let inZips: string[] | null = null;
    let range = [0, 999];
    let who = "";
    const chain = {
      select: () => chain,
      order: () => chain,
      delete: () => ((op = "delete"), chain),
      range: (a: number, b: number) => ((range = [a, Math.min(b, a + 999)]), chain),
      in: (_: string, z: string[]) => ((inZips = z), chain),
      eq: (_: string, v: string) => ((who = v), chain),
      update: (v: Record<string, unknown>) => ({ eq: async () => (Object.assign(profile, v), { error: null }) }),
      upsert: async (list: Row[]) => {
        if (failUpsert) return { error: { message: "down" } };
        for (const r of list) {
          const at = rows.findIndex((x) => x.zip === r.zip && x.installer_id === r.installer_id);
          if (at >= 0) rows[at] = { ...rows[at], ...r };
          else rows.push({ ...r });
        }
        return { error: null };
      },
      then: (ok: (v: unknown) => unknown) => {
        const mine = rows.filter((r) => r.installer_id === who).sort((a, b) => a.zip.localeCompare(b.zip));
        if (op === "delete") {
          rows = rows.filter((r) => !(r.installer_id === who && inZips!.includes(r.zip)));
          return Promise.resolve({ error: null }).then(ok);
        }
        return Promise.resolve({ data: table === "territory_zips" ? mine.slice(range[0], range[1] + 1) : [], error: null }).then(ok);
      },
    };
    return chain;
  },
} as unknown as SupabaseClient;

const zipsOf = (id: string) => rows.filter((r) => r.installer_id === id).map((r) => r.zip).sort();
const manual = (zip: string, id = "me"): Row => ({ zip, installer_id: id, is_home_zip: false, is_manual: true });

beforeEach(() => {
  rows = [];
  profile = {};
  failUpsert = false;
});

describe("saveServiceArea", () => {
  it("covers every ZIP within the distance, and more when it grows", async () => {
    const at25 = await saveServiceArea(db, "me", "68102", 25);
    const at50 = await saveServiceArea(db, "me", "68102", 50);
    if (!at25.ok || !at50.ok) throw new Error("should save");
    expect(at50.zips.length).toBeGreaterThan(at25.zips.length);
    expect(at50.zips.every((z) => zipcodes.distance("68102", z)! <= 50)).toBe(true);
    expect(profile).toMatchObject({ service_zip: "68102", service_radius_miles: 50, service_zips: at50.zips });
    expect(zipsOf("me")).toEqual([...at50.zips].sort());
  });

  it("drops ZIPs when it shrinks, keeping extras and other installers", async () => {
    await saveServiceArea(db, "other", "68102", 50);
    await saveServiceArea(db, "me", "68102", 50);
    rows.push(manual("50301"));
    const others = zipsOf("other");
    const r = await saveServiceArea(db, "me", "68102", 10, { keepExtras: true });
    if (!r.ok) throw new Error("should save");
    expect(r.extras).toEqual(["50301"]);
    expect(zipsOf("me")).toEqual([...areaZips("68102", 10), "50301"].sort());
    expect(profile.service_zips).toContain("50301");
    expect(zipsOf("other")).toEqual(others);
  });

  it("starts over when home moves", async () => {
    await saveServiceArea(db, "me", "68102", 25);
    rows.push(manual("50301"));
    const r = await saveServiceArea(db, "me", "80915", 25);
    expect(r.ok && r.extras).toEqual([]);
    expect(rows.filter((x) => x.is_home_zip).map((x) => x.zip)).toEqual(["80915"]);
    expect(zipsOf("me")).toEqual([...areaZips("80915", 25)].sort());
  });

  it("handles areas past 1000 ZIPs both ways", async () => {
    const big = await saveServiceArea(db, "me", "08901", 85);
    expect(big.ok && big.zips.length).toBeGreaterThan(2000);
    expect(zipsOf("me").length).toBe(big.ok && big.zips.length);
    await saveServiceArea(db, "me", "08901", 5);
    expect(zipsOf("me")).toEqual([...areaZips("08901", 5)].sort());
  });

  it("leaves the profile alone when the save fails", async () => {
    failUpsert = true;
    expect((await saveServiceArea(db, "me", "68102", 25)).ok).toBe(false);
    expect(profile).toEqual({});
  });
});

describe("areaMatches", () => {
  it("spots areas that don't match the distance", () => {
    const area = areaZips("68102", 25);
    expect(areaMatches("68102", 25, area, [])).toBe(true);
    expect(areaMatches("68102", 25, [...area, "50301"], ["50301"])).toBe(true);
    expect(areaMatches("68102", 25, [...area, "50301"], [])).toBe(false);
    expect(areaMatches("68102", 50, area, [])).toBe(false);
  });
  it("caps the distance and stays in one country", () => {
    expect(areaZips("68102", 500)).toEqual(areaZips("68102", 85));
    expect(areaZips("48226", 25).every((z) => /^\d{5}$/.test(z))).toBe(true);
  });
});
