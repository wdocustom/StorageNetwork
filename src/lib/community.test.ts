import { describe, expect, it } from "vitest";
import { byActivity, linkParts, threaded, type PostSummary } from "./community";

describe("community", () => {
  it("lists pinned posts, then the ones with something new", () => {
    const p = (id: string, postedAt: string, lastReplyAt: string | null, pinned = false) => ({ id, postedAt, lastReplyAt, pinned }) as PostSummary;
    const list = [p("old", "2026-01-01", null), p("answered", "2026-01-02", "2026-05-01"), p("new", "2026-04-01", null), p("pin", "2025-01-01", null, true)];
    expect(list.sort(byActivity).map((x) => x.id)).toEqual(["pin", "answered", "new", "old"]);
  });
  it("puts every answer under the reply that started it", () => {
    const r = (id: string, parentId: string | null) => ({ id, parentId });
    expect(threaded([r("a", null), r("b", null), r("a1", "a"), r("a2", "a1"), r("lost", "gone")])).toEqual([r("a", null), r("a1", "a"), r("a2", "a"), r("b", null), r("lost", null)]);
  });
  it("finds links without the full stop after them", () => {
    expect(linkParts("See https://example.com/a?b=1. Then call")).toEqual([
      { text: "See " },
      { text: "https://example.com/a?b=1", href: "https://example.com/a?b=1" },
      { text: ". Then call" },
    ]);
    expect(linkParts("javascript:alert(1)")).toEqual([{ text: "javascript:alert(1)" }]);
  });
});
