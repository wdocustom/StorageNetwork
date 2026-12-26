import { beforeEach, describe, expect, it, vi } from "vitest";
import { encodeToteSerial } from "@/lib/tote-codes";
import { hashMoveToken, rentalMoveToken } from "@/lib/server/tote-moves";

const CODE = encodeToteSerial(77);
const OWNER = "a".repeat(64);
const OTHER = "b".repeat(64);

const state = vi.hoisted(() => ({
  cookie: undefined as string | undefined,
  session: undefined as string | undefined,
  sessions: [] as { token_hash: string; email: string; used_at: string | null; expires_at: string }[],
  moves: [] as { id: string; email: string; access_token_hash: string; paid_at: string | null }[],
  toteBooking: null as string | null,
  tote: {} as Record<string, unknown>,
  rental: null as Record<string, unknown> | null,
  updates: [] as { patch: Record<string, unknown>; where: Record<string, unknown> }[],
  link: null as { id: string; move_id: string; nickname: string | null; room: string | null } | null,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const v = name === "sn_mover" ? state.session : state.cookie;
      return v ? { value: v } : undefined;
    },
    set: () => {},
  }),
}));
vi.mock("@/lib/server/action-rate-limit", () => ({ enforceActionRateLimit: async () => {}, RateLimitError: class extends Error {} }));
vi.mock("@/lib/supabase-server", () => ({
  getServiceClient: () => ({
    from: (table: string) => {
      const filters: Record<string, unknown> = {};
      const chain: Record<string, unknown> = {};
      const result = () => {
        if (table === "totes") {
          return filters.code === CODE
            ? { id: "t1", code: CODE, status: "out", business_id: "b1", booking_id: state.toteBooking, ...state.tote, tote_businesses: { plan: "network", name: "Joe", city: "dallas", slug: "dallas", logo_url: null, brand_color: "#FFC42E", contact_phone: null } }
            : null;
        }
        if (table === "tote_moves") return state.moves.find((m) => (filters.id ? m.id === filters.id : filters.booking_id ? (m as { booking_id?: string }).booking_id === filters.booking_id : m.access_token_hash === filters.access_token_hash)) ?? null;
        if (table === "tote_customer_sessions") return state.sessions.find((x) => x.token_hash === filters.token_hash) ?? null;
        if (table === "tote_move_totes") return state.link;
        if (table === "tote_business_bookings") return state.rental;
        if (table === "tote_code_history") return null;
        return null;
      };
      Object.assign(chain, {
        select: () => chain,
        neq: () => chain,
        update: (patch: Record<string, unknown>) => (state.updates.push({ patch, where: filters }), chain),
        insert: (row: Record<string, unknown>) => {
          if (table === "tote_move_totes") state.link = { id: "mt-new", nickname: null, room: null, ...row, totes: { code: CODE }, tote_move_items: [] } as unknown as typeof state.link;
          return chain;
        },
        eq: (k: string, v: unknown) => ((filters[k] = v), chain),
        is: () => chain,
        not: () => chain,
        limit: () => chain,
        order: async () => ({ data: table === "tote_move_items" ? [{ id: "i1", name: "Coffee maker", quantity: 1, category: "Kitchen" }] : table === "tote_move_totes" && state.link ? [state.link] : [] }),
        maybeSingle: async () => ({ data: result() }),
      });
      return chain;
    },
  }),
}));

import { getMoveTote, getToteScan, renameRoom, scanRentalTote } from "./tote-moves";

beforeEach(() => {
  state.cookie = undefined;
  state.session = undefined;
  state.updates = [];
  state.toteBooking = null;
  state.tote = {};
  state.sessions = [];
  state.moves = [
    { id: "m-owner", email: "owner@x.com", access_token_hash: hashMoveToken(OWNER), paid_at: "2026-12-01" },
    { id: "m-other", email: "other@x.com", access_token_hash: hashMoveToken(OTHER), paid_at: "2026-12-01" },
  ];
  state.link = { id: "mt1", move_id: "m-owner", nickname: "Kitchen", room: null };
});

describe("what a tote's QR shows", () => {
  it("shows the contents only to the move that holds the tote", async () => {
    state.cookie = OWNER;
    const mine = await getToteScan(CODE);
    expect(mine.kind).toBe("mine");
    expect(mine.kind === "mine" && mine.items.map((i) => i.name)).toEqual(["Coffee maker"]);
  });

  it("is private to everyone else, including other customers' moves", async () => {
    for (const cookie of [undefined, OTHER, "not-a-token"]) {
      state.cookie = cookie;
      const scan = await getToteScan(CODE);
      expect(scan.kind).toBe("private");
      expect(JSON.stringify(scan)).not.toContain("Coffee maker");
    }
  });

  it("is private to an unpaid move holding the same cookie", async () => {
    state.moves[0].paid_at = null;
    state.cookie = OWNER;
    expect((await getToteScan(CODE)).kind).toBe("private");
  });

  it("offers to start when no move holds the tote", async () => {
    state.link = null;
    expect((await getToteScan(CODE)).kind).toBe("open");
  });

  it("rejects codes that fail the check character", async () => {
    const bad = CODE.slice(0, 6) + (CODE[6] === "0" ? "1" : "0");
    expect((await getToteScan(bad)).kind).toBe("invalid");
  });
});

describe("signing back in by email", () => {
  const SESSION = "c".repeat(64);
  const future = new Date(Date.now() + 86_400_000).toISOString();

  it("a signed-in email sees its own moves on any device", async () => {
    state.session = SESSION;
    state.sessions = [{ token_hash: hashMoveToken(SESSION), email: "owner@x.com", used_at: "2026-12-02", expires_at: future }];
    expect((await getToteScan(CODE)).kind).toBe("mine");
  });

  it("but not someone else's", async () => {
    state.session = SESSION;
    state.sessions = [{ token_hash: hashMoveToken(SESSION), email: "other@x.com", used_at: "2026-12-02", expires_at: future }];
    expect((await getToteScan(CODE)).kind).toBe("private");
  });

  it("an unused or expired sign-in link grants nothing", async () => {
    state.session = SESSION;
    state.sessions = [{ token_hash: hashMoveToken(SESSION), email: "owner@x.com", used_at: null, expires_at: future }];
    expect((await getToteScan(CODE)).kind).toBe("private");
    state.sessions = [{ token_hash: hashMoveToken(SESSION), email: "owner@x.com", used_at: "2026-12-01", expires_at: "2026-01-01T00:00:00Z" }];
    expect((await getToteScan(CODE)).kind).toBe("private");
  });
});

describe("scanning a tote from the rental page", () => {
  const RENTAL = "00000003-0000-4000-8000-000000000000";
  const LABEL = `https://storage-network.app/q/${CODE}`;
  beforeEach(() => {
    state.link = null;
    state.rental = { id: "bk1", business_id: "b1", customer_email: "owner@x.com", access_token: RENTAL, status: "delivered", payment_status: "paid", delivery_date: "2026-12-01", pickup_date: "2027-01-01", tote_businesses: { slug: "joe" } };
    state.moves = [{ id: "m-rental", email: "owner@x.com", access_token_hash: hashMoveToken(rentalMoveToken(RENTAL)), paid_at: "2026-12-01", booking_id: "bk1" } as (typeof state.moves)[number]];
  });

  it("puts the tote in their list from the label's link, and opens it again after", async () => {
    const r = await scanRentalTote("joe", RENTAL, LABEL);
    expect(r).toMatchObject({ ok: true, open: "mt-new", list: { totes: [{ code: CODE }] } });
    state.link = { ...state.link!, id: "kept" };
    expect(await scanRentalTote("joe", RENTAL, CODE)).toMatchObject({ ok: true, open: "kept" });
  });

  it("refuses totes that aren't theirs", async () => {
    state.toteBooking = "someone-elses";
    expect((await scanRentalTote("joe", RENTAL, LABEL)).ok).toBe(false);
    state.toteBooking = null;
    state.tote = { business_id: "another" };
    expect((await scanRentalTote("joe", RENTAL, LABEL)).ok).toBe(false);
    state.tote = { status: "retired" };
    expect((await scanRentalTote("joe", RENTAL, LABEL)).ok).toBe(false);
    expect(state.link).toBeNull();
  });

  it("refuses a tote in someone else's list, without saying what's in it", async () => {
    state.link = { id: "x", move_id: "m-other", nickname: "Secret", room: null };
    const r = await scanRentalTote("joe", RENTAL, LABEL);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("Secret");
  });

  it("only works on their own rental, once it's open, with a real label", async () => {
    expect((await scanRentalTote("other-shop", RENTAL, LABEL)).ok).toBe(false);
    expect((await scanRentalTote("joe", RENTAL, "https://example.com/menu")).ok).toBe(false);
    state.rental!.status = "returned";
    expect((await scanRentalTote("joe", RENTAL, LABEL)).ok).toBe(false);
  });
});

describe("a phone holding an older list", () => {
  const listed = async (booking: Record<string, unknown>) => {
    state.link = null;
    state.cookie = OWNER;
    Object.assign(state.moves[0], { business_id: "b1", booking_id: "bk1", tote_business_bookings: { status: "delivered" } }, booking);
    const scan = await getToteScan(CODE);
    return scan.kind === "open" && scan.hasMove;
  };
  it("adds a scanned tote only to a rental it belongs to", async () => {
    expect(await listed({})).toBe(true);
    expect(await listed({ tote_business_bookings: { status: "returned" } })).toBe(false);
    expect(await listed({ business_id: "another" })).toBe(false);
    state.toteBooking = "someone-elses";
    expect(await listed({})).toBe(false);
  });
});

describe("several people, one list", () => {
  beforeEach(() => {
    state.link = { id: "mt1", move_id: "m-owner", nickname: null, room: "Bedroom", totes: { code: CODE }, tote_move_items: [] } as unknown as typeof state.link;
  });

  it("renames a room on every tote in the list, from any phone that has it", async () => {
    state.cookie = OWNER;
    expect(await renameRoom("mt1", "Bedroom", "  Emma's   room ")).toEqual({ ok: true });
    expect(state.updates).toEqual([{ patch: { room: "Emma's room" }, where: { move_id: "m-owner", room: "Bedroom" } }]);
  });

  it("won't merge two rooms under one name, or save a blank one", async () => {
    state.cookie = OWNER;
    expect((await renameRoom("mt1", "Office", "bedroom")).ok).toBe(false);
    expect((await renameRoom("mt1", "Bedroom", "  ")).ok).toBe(false);
    expect(state.updates).toEqual([]);
  });

  it("shows and renames nothing for anyone else", async () => {
    for (const cookie of [undefined, OTHER]) {
      state.cookie = cookie;
      expect((await renameRoom("mt1", "Bedroom", "Mine")).ok).toBe(false);
      expect(await getMoveTote("mt1")).toBeNull();
    }
    expect(state.updates).toEqual([]);
    state.cookie = OWNER;
    expect(await getMoveTote("mt1")).toMatchObject({ tote: { code: CODE }, rooms: [{ name: "Bedroom", count: 1 }] });
  });
});
