import { describe, expect, it } from "vitest";
import { readMerch } from "./tote-merch";

describe("readMerch", () => {
  it("nothing to show without items", () => {
    expect(readMerch(null)).toBeNull();
    expect(readMerch({ title: "Drip", items: [] })).toBeNull();
  });
  it("keeps good items, drops bad ones and unsafe links", () => {
    const m = readMerch({
      title: "Boss Drip",
      items: [{ name: "Hoodie", price_cents: 5000 }, { name: "", price_cents: 100 }, { name: "Free", price_cents: 0 }],
      order_email: "orders@example.com",
      order_url: "javascript:alert(1)",
      photo_url: "http://example.com/a.jpg",
    });
    expect(m?.items).toEqual([{ name: "Hoodie", price_cents: 5000 }]);
    expect(m?.order_email).toBe("orders@example.com");
    expect(m?.order_url).toBeNull();
    expect(m?.photo_url).toBeNull();
  });
  it("shows only photos from our own storage (the image policy blocks others)", () => {
    const items = [{ name: "Hoodie", price_cents: 5000 }];
    expect(readMerch({ items, photo_url: "https://calltoteboss.com/a.jpg" })?.photo_url).toBeNull();
    expect(readMerch({ items, photo_url: "https://abc.supabase.co/storage/v1/object/public/x/a.jpg" })?.photo_url).toBe("https://abc.supabase.co/storage/v1/object/public/x/a.jpg");
  });
});
