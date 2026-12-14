import { beforeEach, describe, expect, it, vi } from "vitest";

// A query builder that records what each call asked for and answers from `answer`
type Q = { table: string; op: string; row?: Record<string, unknown>; filters: [string, string, unknown][]; select?: string };
const log: Q[] = [];
let answer: (q: Q, end: string) => unknown;

function builder(table: string) {
  const q: Q = { table, op: "select", filters: [] };
  log.push(q);
  const chain: Record<string, unknown> = {};
  const filter = (kind: string) => (col: string, val?: unknown) => (q.filters.push([kind, col, val]), chain);
  for (const f of ["eq", "neq", "is", "ilike", "gte", "lte", "in", "contains", "or", "order", "limit"]) chain[f] = filter(f);
  chain.select = (cols?: string) => ((q.select = cols), chain);
  chain.insert = (row: Record<string, unknown>) => ((q.op = "insert"), (q.row = row), chain);
  chain.update = (row: Record<string, unknown>) => ((q.op = "update"), (q.row = row), chain);
  chain.maybeSingle = async () => answer(q, "maybeSingle");
  chain.single = async () => answer(q, "single");
  chain.then = (done: (r: unknown) => unknown, fail?: (e: unknown) => unknown) => Promise.resolve(answer(q, "then")).then(done, fail);
  return chain;
}
const db = {
  from: (t: string) => builder(t),
  auth: { admin: { getUserById: async () => ({ data: { user: { email: "auth@example.com" } } }) } },
};

const emails: { fn: string; to: string; data: Record<string, unknown> }[] = [];
const record = (fn: string) => async (to: string, data: Record<string, unknown>) => (emails.push({ fn, to, data }), { success: true });

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-server", () => ({ getServiceClient: () => db }));
vi.mock("@/lib/url-helper", () => ({ getAppUrl: () => "https://storage-network.app" }));
vi.mock("@/lib/emails/structureTemplates", () => ({
  sendBuildRequestToInstaller: record("toInstaller"),
  sendBuildRequestConfirmation: record("confirmation"),
  sendBuildInviteEmail: record("invite"),
  sendBuilderJoinedEmail: record("joined"),
}));

const { createBuildRequest, claimBuildInvite, findBuilders, sendInviteReminders } = await import("@/lib/server/build-requests");
const { PRESETS } = await import("@/lib/structures/presets");

const INSTALLER = "11111111-1111-4111-8111-111111111111";
const TOKEN = "22222222-2222-4222-8222-222222222222";
const spec = PRESETS["coop-4x8"];
const homeowner = { name: "Ann Lee", email: "ann@example.com", phone: null, zip: "78701" };
const builderRow = {
  id: INSTALLER,
  business_name: "Hill Country Sheds",
  first_name: "Bo",
  last_name: null,
  service_zip: "78701",
  logo_url: null,
  avatar_url: null,
  completed_jobs: 7,
  email: "bo@example.com",
  designer_access: false,
  designer_subscription_status: "active",
};

let counts: { homeowner: number; invited: number };
let profileByEmail: Record<string, unknown> | null;
let inviteRow: Record<string, unknown> | null;
let claimWins: boolean;

beforeEach(() => {
  log.length = 0;
  emails.length = 0;
  counts = { homeowner: 0, invited: 0 };
  profileByEmail = null;
  claimWins = true;
  inviteRow = { id: "r1", token: TOKEN, kind: "invite", name: "Backyard coop", spec, homeowner_name: "Ann Lee", homeowner_email: "ann@example.com", homeowner_phone: null, homeowner_zip: "78701", message: "Spring?", builder_name: "Sam", builder_email: "sam@example.com", status: "sent" };
  answer = (q, end) => {
    const has = (kind: string, col: string) => q.filters.some(([k, c]) => k === kind && c === col);
    if (q.table === "structure_build_requests" && q.op === "select" && end === "then") {
      if (has("ilike", "homeowner_email")) return { count: counts.homeowner };
      if (has("ilike", "builder_email")) return { count: counts.invited };
      if (has("is", "reminded_at")) return { data: [inviteRow], error: null };
      return { data: [] };
    }
    if (q.table === "structure_build_requests" && q.op === "select") return { data: inviteRow };
    if (q.table === "structure_build_requests" && q.op === "insert") return { data: { token: TOKEN }, error: null };
    if (q.table === "structure_build_requests" && q.op === "update") return { data: claimWins ? [{ id: "r1" }] : [], error: null };
    if (q.table === "structure_projects" && q.op === "insert") return { data: { id: "p1" }, error: null };
    if (q.table === "profiles" && end === "then") return { data: has("contains", "service_zips") ? [builderRow] : [], error: null };
    if (q.table === "profiles") {
      if (has("eq", "id")) return { data: q.select?.includes("business_name") && !q.select.includes("designer") ? { business_name: "Sam's Carpentry" } : builderRow };
      if (has("ilike", "email")) return { data: profileByEmail };
    }
    return { data: null, error: null };
  };
});

describe("finding builders", () => {
  it("finds open, unsuspended builders with the designer who cover the ZIP", async () => {
    const found = await findBuilders("78701");
    expect(found).toEqual([{ id: INSTALLER, name: "Hill Country Sheds", place: "Austin, TX", logoUrl: null, completedJobs: 7 }]);
    const q = log.find((x) => x.table === "profiles")!;
    expect(q.filters).toEqual(
      expect.arrayContaining([
        ["neq", "active", false],
        ["neq", "is_suspended", true],
        ["or", "designer_access.eq.true,designer_subscription_status.in.(active,trialing,past_due)", undefined],
        ["contains", "service_zips", ["78701"]],
      ]),
    );
  });
  it("finds shed and coop builders by the ZIPs they build in, once each", async () => {
    const shedOnly = { ...builderRow, id: "b2", service_zip: null, structure_zip: "78702", completed_jobs: 9, business_name: "Coops by Dana" };
    const prev = answer;
    answer = (q, end) => {
      const has = (k: string, c: string) => q.filters.some(([kind, col]) => kind === k && col === c);
      if (q.table === "profiles" && end === "then") return { data: has("contains", "structure_zips") ? [shedOnly, builderRow] : [builderRow], error: null };
      return prev(q, end);
    };
    const found = await findBuilders("78701");
    expect(found?.map((b) => b.id)).toEqual(["b2", INSTALLER]);
    expect(found?.[0].place).toBe("Austin, TX");
    expect(log.some((x) => x.table === "profiles" && x.filters.some(([k, c, v]) => k === "contains" && c === "structure_zips" && JSON.stringify(v) === '["78701"]'))).toBe(true);
  });
  it("refuses a ZIP it can't read", async () => {
    expect(await findBuilders("hello")).toBeNull();
  });
});

describe("sending to a network builder", () => {
  it("lands in their projects with the homeowner's details, and both get an email", async () => {
    const r = await createBuildRequest({ spec, design: null, homeowner, to: { kind: "network", installerId: INSTALLER }, message: "This spring" });
    expect(r).toEqual({ ok: true, to: "network", builderName: "Hill Country Sheds" });
    const project = log.find((x) => x.table === "structure_projects" && x.op === "insert")!.row!;
    expect(project).toMatchObject({ installer_id: INSTALLER, customer_name: "Ann Lee", customer_email: "ann@example.com", site_zip: "78701", spec });
    expect(project.notes).toContain("This spring");
    const request = log.find((x) => x.table === "structure_build_requests" && x.op === "insert")!.row!;
    expect(request).toMatchObject({ kind: "network", installer_id: INSTALLER, project_id: "p1", homeowner_email: "ann@example.com" });
    expect(emails.map((e) => [e.fn, e.to])).toEqual([
      ["toInstaller", "bo@example.com"],
      ["confirmation", "ann@example.com"],
    ]);
    expect(emails[0].data).toMatchObject({ projectId: "p1", hasDesigner: true, paid: false, kind: "coop" });
  });
  it("won't send to a builder without the designer", async () => {
    builderRow.designer_subscription_status = "canceled";
    const r = await createBuildRequest({ spec, design: null, homeowner, to: { kind: "network", installerId: INSTALLER }, message: null });
    builderRow.designer_subscription_status = "active";
    expect(r.ok).toBe(false);
    expect(log.some((x) => x.op === "insert")).toBe(false);
  });
  it("caps how many one homeowner sends in a day", async () => {
    counts.homeowner = 8;
    const r = await createBuildRequest({ spec, design: null, homeowner, to: { kind: "network", installerId: INSTALLER }, message: null });
    expect(r.ok).toBe(false);
    expect(emails).toHaveLength(0);
  });
});

describe("inviting someone they know", () => {
  it("invites them to join, with a link to the design, and tells the homeowner", async () => {
    const r = await createBuildRequest({ spec, design: { id: "d1", token: "tok" }, homeowner, to: { kind: "invite", name: "Sam", email: "sam@example.com" }, message: null });
    expect(r).toEqual({ ok: true, to: "invite", builderName: "Sam" });
    const request = log.find((x) => x.table === "structure_build_requests" && x.op === "insert")!.row!;
    expect(request).toMatchObject({ kind: "invite", builder_email: "sam@example.com", design_id: "d1" });
    expect(log.some((x) => x.table === "structure_projects")).toBe(false);
    expect(emails.map((e) => [e.fn, e.to])).toEqual([
      ["invite", "sam@example.com"],
      ["confirmation", "ann@example.com"],
    ]);
    expect(emails[0].data).toMatchObject({ token: TOKEN, homeownerEmail: "ann@example.com" });
    expect(emails[1].data).toMatchObject({ to: "invite", designUrl: "https://storage-network.app/designs/tok" });
  });
  it("an address that's already an installer's account goes to them directly", async () => {
    profileByEmail = builderRow;
    const r = await createBuildRequest({ spec, design: null, homeowner, to: { kind: "invite", name: null, email: "bo@example.com" }, message: null });
    expect(r).toMatchObject({ ok: true, to: "network" });
    expect(emails[0].fn).toBe("toInstaller");
  });
  it("matches the address exactly, wildcards and all", async () => {
    await createBuildRequest({ spec, design: null, homeowner, to: { kind: "invite", name: null, email: "a_b%@example.com" }, message: null });
    const q = log.find((x) => x.table === "profiles" && x.filters.some(([k]) => k === "ilike"))!;
    expect(q.filters).toContainEqual(["ilike", "email", "a\\_b\\%@example.com"]);
  });
  it("doesn't flood one person with invitations", async () => {
    counts.invited = 3;
    const r = await createBuildRequest({ spec, design: null, homeowner, to: { kind: "invite", name: null, email: "sam@example.com" }, message: null });
    expect(r.ok).toBe(false);
    expect(emails).toHaveLength(0);
  });
});

describe("the invited builder joins", () => {
  it("claims it once: the design goes into their projects and the homeowner hears", async () => {
    expect(await claimBuildInvite(TOKEN, INSTALLER)).toBe(true);
    const project = log.find((x) => x.table === "structure_projects" && x.op === "insert")!.row!;
    expect(project).toMatchObject({ installer_id: INSTALLER, customer_email: "ann@example.com", name: "Backyard coop" });
    expect(emails).toEqual([{ fn: "joined", to: "ann@example.com", data: expect.objectContaining({ builderName: "Sam's Carpentry", kind: "coop" }) }]);
  });
  it("a second claim (another tab, or someone else with the link) gets nothing", async () => {
    claimWins = false;
    expect(await claimBuildInvite(TOKEN, INSTALLER)).toBe(false);
    expect(log.some((x) => x.table === "structure_projects")).toBe(false);
    inviteRow!.status = "joined";
    expect(await claimBuildInvite(TOKEN, INSTALLER)).toBe(false);
    expect(emails).toHaveLength(0);
  });
  it("ignores a junk token", async () => {
    expect(await claimBuildInvite("nope", INSTALLER)).toBe(false);
    expect(log).toHaveLength(0);
  });
});

describe("the one reminder", () => {
  it("claims each before sending, and skips someone who joined another way", async () => {
    expect(await sendInviteReminders(db as never)).toEqual({ sent: 1, errors: [] });
    expect(emails[0]).toMatchObject({ fn: "invite", to: "sam@example.com", data: expect.objectContaining({ reminder: true }) });
    emails.length = 0;
    profileByEmail = { id: "x" };
    expect(await sendInviteReminders(db as never)).toEqual({ sent: 0, errors: [] });
    emails.length = 0;
    profileByEmail = null;
    claimWins = false;
    expect(await sendInviteReminders(db as never)).toEqual({ sent: 0, errors: [] });
  });
});
