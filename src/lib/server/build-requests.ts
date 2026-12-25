import "server-only";

import zipcodes from "@/lib/zipcodes";
import { marketingUnsubscribeUrl } from "@/lib/emails/marketingLayout";
import { optedOutEmails } from "@/lib/server/marketing-optouts";
import { getServiceClient } from "@/lib/supabase-server";
import { postalKey } from "@/lib/geo/postal";
import { projectHeadline } from "@/lib/structures/projects";
import type { StructureSpec } from "@/lib/structures/spec";
import { parseSpec } from "@/lib/structures/spec";
import { settledSpec } from "@/lib/structures/settle";
import {
  BUILDER_INVITE_CAP,
  BUILDER_INVITE_WINDOW_DAYS,
  HOMEOWNER_DAILY_CAP,
  INVITE_REMINDER_AFTER_DAYS,
  INVITE_REMINDER_UNTIL_DAYS,
  type BuilderCard,
  type BuildTarget,
} from "@/lib/structures/build-requests";

// ═══════════════════════════════════════════════════════════════════════════
// Getting a shed or coop design built (server)
//
//   findBuilders      Storage Network builders whose service area covers a
//                     ZIP and who have the shed and coop designer
//   createBuildRequest
//     network         the design lands in that builder's projects with the
//                     homeowner's details; both get an email
//     invite          someone the homeowner knows gets the design and an
//                     invitation to join (an address that's already an
//                     installer's account goes to them as a network request)
//   loadBuildInvite / claimBuildInvite
//                     the invited builder's page, and joining from it: the
//                     design lands in their new projects, the homeowner hears
//   sendInviteReminders
//                     one follow-up a few days on (daily job)
//
// Every insert goes through the service client; tables have RLS on and no
// policies. Emails never block the request: a failure is logged.
// ═══════════════════════════════════════════════════════════════════════════

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DESIGNER_OPEN = "(active,trialing,past_due)";
const BUILDER_COLUMNS = "id, business_name, first_name, last_name, service_zip, structure_zip, logo_url, avatar_url, completed_jobs, email, designer_access, designer_subscription_status";

type Db = ReturnType<typeof getServiceClient>;
type BuilderRow = {
  id: string;
  business_name: string | null;
  first_name: string | null;
  last_name: string | null;
  service_zip: string | null;
  /** Shed and coop builders (not in the tote rack network): their home ZIP */
  structure_zip: string | null;
  logo_url: string | null;
  avatar_url: string | null;
  completed_jobs: number | null;
  email: string | null;
  designer_access: boolean | null;
  designer_subscription_status: string | null;
};

export const builderName = (b: Pick<BuilderRow, "business_name" | "first_name" | "last_name">) =>
  b.business_name?.trim() || [b.first_name, b.last_name].filter(Boolean).join(" ").trim() || "A Storage Network builder";

const hasDesigner = (b: Pick<BuilderRow, "designer_access" | "designer_subscription_status">) =>
  b.designer_access === true || ["active", "trialing", "past_due"].includes(b.designer_subscription_status ?? "");

function placeOf(zip: string | null): string | null {
  const z = zip ? zipcodes.lookup(zip) : null;
  return z ? `${z.city}, ${z.state}` : null;
}

function toCard(b: BuilderRow): BuilderCard {
  return { id: b.id, name: builderName(b), place: placeOf(b.service_zip || b.structure_zip), logoUrl: b.logo_url || b.avatar_url || null, completedJobs: b.completed_jobs ?? 0 };
}

/** Builders who cover this ZIP and have the designer, most jobs first */
export async function findBuilders(zipInput: string, db: Db = getServiceClient()): Promise<BuilderCard[] | null> {
  const zip = postalKey(zipInput);
  if (!zip) return null;
  const base = () =>
    db
      .from("profiles")
      .select(BUILDER_COLUMNS)
      .neq("active", false)
      .neq("is_suspended", true)
      .or(`designer_access.eq.true,designer_subscription_status.in.${DESIGNER_OPEN}`)
      .order("completed_jobs", { ascending: false, nullsFirst: false })
      .limit(6);
  // Installers whose territory has the ZIP, and shed and coop builders who build there
  const [{ data: covering, error }, { data: builders }] = await Promise.all([base().contains("service_zips", [zip]), base().contains("structure_zips", [zip])]);
  if (error) console.error("[BuildRequests] search failed:", error.message);
  let rows = [...((covering ?? []) as BuilderRow[]), ...((builders ?? []) as BuilderRow[])];
  if (!rows.length) {
    const { data: home } = await base().or(`service_zip.eq.${zip},structure_zip.eq.${zip}`);
    rows = (home ?? []) as BuilderRow[];
  }
  const seen = new Set<string>();
  return rows
    .filter((r) => !seen.has(r.id) && !!seen.add(r.id))
    .sort((a, b) => (b.completed_jobs ?? 0) - (a.completed_jobs ?? 0))
    .slice(0, 6)
    .map(toCard);
}

export type CreateResult = { ok: true; to: "network" | "invite"; builderName: string } | { ok: false; error: string };

interface CreateInput {
  spec: StructureSpec;
  /** The unlocked design it came from, if any */
  design: { id: string; token: string } | null;
  homeowner: { name: string; email: string; phone: string | null; zip: string | null };
  to: BuildTarget;
  message: string | null;
}

/** An exact, case-blind match for ilike: LIKE's wildcards in an email are literal */
const exactly = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);

const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();

async function loadBuilder(db: Db, q: { id: string } | { email: string }): Promise<BuilderRow | null> {
  let query = db.from("profiles").select(BUILDER_COLUMNS).neq("active", false).neq("is_suspended", true);
  query = "id" in q ? query.eq("id", q.id) : query.ilike("email", exactly(q.email));
  const { data } = await query.limit(1).maybeSingle();
  // An installer's account: they have a home ZIP (a service ZIP, or a shed and coop builder's)
  const row = data as BuilderRow | null;
  return row && (row.service_zip || row.structure_zip) ? row : null;
}

/** A project in the builder's designer with the homeowner's details */
async function projectFor(db: Db, installerId: string, input: { spec: StructureSpec; name: string; homeowner: CreateInput["homeowner"]; message: string | null }): Promise<string | null> {
  const note = ["Sent by the homeowner from Storage Network.", input.message ? `Their note: ${input.message}` : null].filter(Boolean).join("\n");
  const { data, error } = await db
    .from("structure_projects")
    .insert({
      installer_id: installerId,
      name: input.name,
      spec: input.spec,
      customer_name: input.homeowner.name,
      customer_email: input.homeowner.email,
      customer_phone: input.homeowner.phone,
      site_zip: input.homeowner.zip,
      notes: note,
    })
    .select("id")
    .single();
  if (error || !data) {
    console.error("[BuildRequests] project insert failed:", error?.message);
    return null;
  }
  return data.id as string;
}

export async function createBuildRequest(input: CreateInput, db: Db = getServiceClient()): Promise<CreateResult> {
  const name = (input.spec.name?.trim() || projectHeadline(input.spec)).slice(0, 120);
  const kind = input.spec.kind === "coop" ? "coop" : "shed";

  const { count: sentToday } = await db
    .from("structure_build_requests")
    .select("id", { count: "exact", head: true })
    .ilike("homeowner_email", exactly(input.homeowner.email))
    .gte("created_at", daysAgo(1));
  if ((sentToday ?? 0) >= HOMEOWNER_DAILY_CAP) return { ok: false, error: "You've sent this design to a lot of builders today. Try again tomorrow." };

  // Who it goes to. An invite to someone who already has an installer account goes to them directly.
  let builder: BuilderRow | null = null;
  if (input.to.kind === "network") {
    builder = await loadBuilder(db, { id: input.to.installerId });
    if (!builder || !hasDesigner(builder)) return { ok: false, error: "That builder isn't taking designs right now. Pick another or send it to someone you know." };
  } else {
    builder = await loadBuilder(db, { email: input.to.email });
    if (!builder) {
      const { count: invited } = await db
        .from("structure_build_requests")
        .select("id", { count: "exact", head: true })
        .ilike("builder_email", exactly(input.to.email))
        .gte("created_at", daysAgo(BUILDER_INVITE_WINDOW_DAYS));
      if ((invited ?? 0) >= BUILDER_INVITE_CAP) return { ok: false, error: "That person has had a few invitations from Storage Network lately. Send it to someone else, or share your design's link with them yourself." };
    }
  }

  const base = {
    name,
    spec: input.spec,
    design_id: input.design?.id ?? null,
    homeowner_name: input.homeowner.name,
    homeowner_email: input.homeowner.email,
    homeowner_phone: input.homeowner.phone,
    homeowner_zip: input.homeowner.zip,
    message: input.message,
  };
  const designUrl = input.design ? `${(await import("@/lib/url-helper")).getAppUrl()}/designs/${input.design.token}` : null;
  const emails = await import("@/lib/emails/structureTemplates");

  if (builder) {
    const projectId = await projectFor(db, builder.id, { spec: input.spec, name, homeowner: input.homeowner, message: input.message });
    if (!projectId) return { ok: false, error: "Couldn't send your design. Try again." };
    const invitedEmail = input.to.kind === "invite" ? input.to.email : null;
    const { error } = await db.from("structure_build_requests").insert({ ...base, kind: "network", installer_id: builder.id, project_id: projectId, builder_email: invitedEmail });
    if (error) console.error("[BuildRequests] request insert failed:", error.message);
    const who = builderName(builder);
    const to = builder.email ?? (await db.auth.admin.getUserById(builder.id)).data?.user?.email ?? null;
    await Promise.allSettled([
      to
        ? emails.sendBuildRequestToInstaller(to, {
            installerName: who,
            kind,
            designName: name,
            headline: projectHeadline(input.spec),
            homeownerName: input.homeowner.name,
            homeownerEmail: input.homeowner.email,
            homeownerPhone: input.homeowner.phone,
            zip: input.homeowner.zip,
            message: input.message,
            projectId,
            paid: !!input.design,
            hasDesigner: hasDesigner(builder),
          })
        : Promise.resolve(),
      emails.sendBuildRequestConfirmation(input.homeowner.email, { homeownerName: input.homeowner.name, kind, designName: name, to: "network", builderName: who, designUrl }),
    ]).then(logFailures);
    return { ok: true, to: "network", builderName: who };
  }

  if (input.to.kind !== "invite") return { ok: false, error: "That builder isn't taking designs right now." };
  const optedOut = await optedOutEmails(db, [input.to.email]).catch(() => null);
  if (!optedOut) return { ok: false, error: "Couldn't send your design. Try again." };
  if (optedOut.size) return { ok: false, error: "That builder asked not to get emails like this. Send them your design yourself instead." };
  const { data: row, error } = await db
    .from("structure_build_requests")
    .insert({ ...base, kind: "invite", builder_name: input.to.name, builder_email: input.to.email })
    .select("id, token")
    .single();
  if (error || !row) {
    console.error("[BuildRequests] invite insert failed:", error?.message);
    return { ok: false, error: "Couldn't send your design. Try again." };
  }
  const who = input.to.name || input.to.email;
  await Promise.allSettled([
    emails.sendBuildInviteEmail(input.to.email, {
      builderName: input.to.name,
      homeownerName: input.homeowner.name,
      homeownerEmail: input.homeowner.email,
      kind,
      designName: name,
      headline: projectHeadline(input.spec),
      message: input.message,
      token: row.token as string,
      unsubscribeUrl: marketingUnsubscribeUrl(row.id as string, "invite"),
    }),
    emails.sendBuildRequestConfirmation(input.homeowner.email, { homeownerName: input.homeowner.name, kind, designName: name, to: "invite", builderName: who, designUrl }),
  ]).then(logFailures);
  return { ok: true, to: "invite", builderName: who };
}

function logFailures(results: PromiseSettledResult<unknown>[]) {
  for (const r of results) if (r.status === "rejected") console.error("[BuildRequests] email failed:", r.reason);
}

// ── The invited builder ────────────────────────────────────────────────────

export interface BuildInvite {
  token: string;
  name: string;
  spec: StructureSpec;
  homeownerName: string;
  message: string | null;
  builderName: string | null;
  builderEmail: string | null;
  zip: string | null;
  joined: boolean;
}

export async function loadBuildInvite(token: string, opts: { markViewed?: boolean } = {}, db: Db = getServiceClient()): Promise<BuildInvite | null> {
  if (!UUID_RE.test(token)) return null;
  const { data } = await db
    .from("structure_build_requests")
    .select("id, token, kind, name, spec, homeowner_name, homeowner_zip, message, builder_name, builder_email, status")
    .eq("token", token)
    .eq("kind", "invite")
    .maybeSingle();
  if (!data) return null;
  const read = parseSpec(data.spec);
  const spec = read ? settledSpec(read) : null;
  if (!spec) return null;
  if (opts.markViewed && data.status === "sent") {
    await db.from("structure_build_requests").update({ status: "viewed", viewed_at: new Date().toISOString() }).eq("id", data.id).eq("status", "sent");
  }
  return {
    token: data.token as string,
    name: data.name as string,
    spec,
    homeownerName: data.homeowner_name as string,
    message: (data.message as string | null) ?? null,
    builderName: (data.builder_name as string | null) ?? null,
    builderEmail: (data.builder_email as string | null) ?? null,
    zip: (data.homeowner_zip as string | null) ?? null,
    joined: data.status === "joined",
  };
}

/**
 * The invited builder has an installer account now (they just joined, or
 * signed in): the design goes into their projects, once, and the homeowner
 * hears about it. True when this call claimed it.
 */
export async function claimBuildInvite(token: string, installerId: string, db: Db = getServiceClient()): Promise<boolean> {
  if (!UUID_RE.test(token)) return false;
  const { data: req } = await db
    .from("structure_build_requests")
    .select("id, name, spec, homeowner_name, homeowner_email, homeowner_phone, homeowner_zip, message, status")
    .eq("token", token)
    .eq("kind", "invite")
    .maybeSingle();
  if (!req || req.status === "joined") return false;
  const read = parseSpec(req.spec);
  const spec = read ? settledSpec(read) : null;
  if (!spec) return false;
  // Claim first, so two tabs can't make two projects
  const { data: won } = await db
    .from("structure_build_requests")
    .update({ status: "joined", joined_at: new Date().toISOString(), joined_installer_id: installerId })
    .eq("id", req.id)
    .neq("status", "joined")
    .select("id");
  if (!won?.length) return false;
  const homeowner = {
    name: req.homeowner_name as string,
    email: req.homeowner_email as string,
    phone: (req.homeowner_phone as string | null) ?? null,
    zip: (req.homeowner_zip as string | null) ?? null,
  };
  const projectId = await projectFor(db, installerId, { spec, name: req.name as string, homeowner, message: (req.message as string | null) ?? null });
  if (projectId) await db.from("structure_build_requests").update({ project_id: projectId }).eq("id", req.id);

  const { data: me } = await db.from("profiles").select("business_name, first_name, last_name").eq("id", installerId).maybeSingle();
  const { sendBuilderJoinedEmail } = await import("@/lib/emails/structureTemplates");
  await sendBuilderJoinedEmail(homeowner.email, {
    homeownerName: homeowner.name,
    kind: spec.kind === "coop" ? "coop" : "shed",
    designName: req.name as string,
    builderName: me ? builderName(me as BuilderRow) : "Your builder",
  }).catch((err) => console.error("[BuildRequests] joined email failed:", err));
  return true;
}

/** Designs homeowners sent this installer (by search, or the invite they joined from) */
export async function designsSentTo(installerId: string, db: Db = getServiceClient()): Promise<number> {
  const { data } = await db.from("structure_build_requests").select("id").or(`installer_id.eq.${installerId},joined_installer_id.eq.${installerId}`);
  return data?.length ?? 0;
}

// ── The one reminder ───────────────────────────────────────────────────────

export async function sendInviteReminders(db: Db = getServiceClient()): Promise<{ sent: number; errors: string[] }> {
  const { data: due, error } = await db
    .from("structure_build_requests")
    .select("id, token, name, spec, homeowner_name, homeowner_email, message, builder_name, builder_email")
    .eq("kind", "invite")
    .in("status", ["sent", "viewed"])
    .is("reminded_at", null)
    .lte("created_at", daysAgo(INVITE_REMINDER_AFTER_DAYS))
    .gte("created_at", daysAgo(INVITE_REMINDER_UNTIL_DAYS))
    .limit(200);
  if (error) return { sent: 0, errors: [error.message] };
  const { sendBuildInviteEmail } = await import("@/lib/emails/structureTemplates");
  let sent = 0;
  const errors: string[] = [];
  let optedOut: Set<string>;
  try {
    optedOut = await optedOutEmails(db, (due ?? []).map((r) => r.builder_email as string | null));
  } catch (err) {
    return { sent: 0, errors: [String(err)] };
  }
  for (const r of due ?? []) {
    if (optedOut.has(String(r.builder_email ?? "").trim().toLowerCase())) continue;
    // Claim it before sending, so a re-run never sends twice
    const { data: won } = await db.from("structure_build_requests").update({ reminded_at: new Date().toISOString() }).eq("id", r.id).is("reminded_at", null).select("id");
    if (!won?.length || !r.builder_email) continue;
    // They might have joined some other way since
    const { data: already } = await db.from("profiles").select("id").ilike("email", exactly(r.builder_email as string)).limit(1).maybeSingle();
    if (already) continue;
    const spec = parseSpec(r.spec);
    const res = await sendBuildInviteEmail(r.builder_email as string, {
      builderName: (r.builder_name as string | null) ?? null,
      homeownerName: r.homeowner_name as string,
      homeownerEmail: r.homeowner_email as string,
      kind: spec?.kind === "coop" ? "coop" : "shed",
      designName: r.name as string,
      headline: spec ? projectHeadline(spec) : "",
      message: (r.message as string | null) ?? null,
      token: r.token as string,
      unsubscribeUrl: marketingUnsubscribeUrl(r.id as string, "invite"),
      reminder: true,
    }).catch((err: unknown) => ({ success: false, error: String(err) }));
    if (res.success) sent++;
    else errors.push(`${r.id}: ${res.error ?? "send failed"}`);
  }
  return { sent, errors };
}
