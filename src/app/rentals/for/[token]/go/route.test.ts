import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/server/lead-packs", () => ({ countLeadPackClick: async () => {} }));
const { GET } = await import("./route");

const go = async (query: string) => {
  const r = await GET(new NextRequest(`https://storage-network.app/rentals/for/tok_1/go${query}`), { params: Promise.resolve({ token: "tok_1" }) });
  return r.headers.get("location")!.replace("https://storage-network.app", "");
};

describe("lead pack plan buttons", () => {
  it("carries the pack and the picked plan into signup", async () => {
    for (const plan of ["own_brand", "network", "max"]) expect(await go(`?to=join&plan=${plan}`)).toBe(`/rentals/join?pack=tok_1&plan=${plan}`);
    expect(await go("?to=join&plan=nonsense")).toBe("/rentals/join?pack=tok_1&plan=own_brand");
  });
  it("sends older links to the pack's own plans, never away from it", async () => {
    for (const q of ["?to=plans", "?to=max", ""]) expect(await go(q)).toBe("/rentals/for/tok_1#plans");
  });
});
