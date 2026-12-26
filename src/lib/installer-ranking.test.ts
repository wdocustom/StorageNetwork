import { describe, expect, it } from "vitest";
import { rankInstallers } from "./installer-ranking";

const at = (id: string, service_zip: string | null, o: { is_pro?: boolean; completed_jobs?: number; current_month_leads?: number } = {}) => ({ id, service_zip, is_pro: true, completed_jobs: 0, current_month_leads: 0, ...o });
const order = (...rows: ReturnType<typeof at>[]) => rankInstallers(rows, "68102").map((r) => r.id);

describe("rankInstallers", () => {
  it("picks someone next door over a busier installer an hour away", () => {
    // Lincoln is about 50 miles from downtown Omaha
    expect(order(at("lincoln", "68508", { completed_jobs: 90 }), at("omaha", "68104"))).toEqual(["omaha", "lincoln"]);
  });
  it("goes by jobs, then fewest leads, when they're about as close", () => {
    expect(order(at("new", "68102"), at("busy", "68106", { completed_jobs: 5 }))).toEqual(["busy", "new"]);
    expect(order(at("full", "68102", { current_month_leads: 9 }), at("quiet", "68106"))).toEqual(["quiet", "full"]);
  });
  it("goes to the closest when all else is equal", () => {
    expect(order(at("a", "68106"), at("b", "68102"))).toEqual(["b", "a"]);
  });
  it("keeps Pro first, and puts an unknown location last", () => {
    expect(order(at("basic", "68102", { is_pro: false }), at("pro", "68508"))).toEqual(["pro", "basic"]);
    expect(order(at("nowhere", null, { completed_jobs: 50 }), at("other", "bad"), at("far", "68508"))).toEqual(["far", "nowhere", "other"]);
  });
});
