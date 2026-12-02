import { beforeEach, describe, expect, it, vi } from "vitest";
import { encodeToteSerial } from "@/lib/tote-codes";
import { hashMoveToken } from "@/lib/server/tote-moves";

const CODE = encodeToteSerial(77);
const OWNER = "a".repeat(64);
const OTHER = "b".repeat(64);

const state = vi.hoisted(() => ({
  cookie: undefined as string | undefined,
  session: undefined as string | undefined,
  sessions: [] as { token_hash: string; email: string; used_at: string | null; expires_at: string }[],
  moves: [] as { id: string; email: string; access_token_hash: string; paid_at: string | null }[],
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
            ? { id: "t1", code: CODE, status: "out", tote_businesses: { plan: "network", name: "Joe", city: "dallas", slug: "dallas", logo_url: null, brand_color: "#FFC42E", contact_phone: null, totes_addon_status: "active" } }
            : null;
        }
        if (table === "tote_moves") return state.moves.find((m) => (filters.id ? m.id === filters.id : m.access_token_hash === filters.access_token_hash)) ?? null;
        if (table === "tote_customer_sessions") return state.sessions.find((x) => x.token_hash === filters.token_hash) ?? null;
        if (table === "tote_move_totes") return state.link;
        if (table === "tote_code_history") return null;
        return null;
      };
      Object.assign(chain, {
        select: () => chain,
        eq: (k: string, v: unknown) => ((filters[k] = v), chain),
        is: () => chain,
        not: () => chain,
        limit: () => chain,
        order: async () => ({ data: table === "tote_move_items" ? [{ id: "i1", name: "Coffee maker", quantity: 1, category: "Kitchen" }] : [] }),
        maybeSingle: async () => ({ data: result() }),
      });
      return chain;
    },
  }),
}));

import { getToteScan } from "./tote-moves";

beforeEach(() => {
  state.cookie = undefined;
  state.session = undefined;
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
