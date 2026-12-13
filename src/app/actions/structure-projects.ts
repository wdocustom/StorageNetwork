"use server";

import { RUN_CONFLICT_ERROR, settledSpec } from "@/lib/structures/settle";
import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { getDepositAmount } from "@/app/actions/fee-engine";
import { calculateBalanceDue } from "@/utils/mathHelpers";
import { designerAccount } from "@/lib/server/designer-access";
import { parseSpec, type StructureSpec } from "@/lib/structures/spec";
import { buildProgress, markStep, readBuildDone, type BuildDone } from "@/lib/structures/build-progress";
import { progressSteps } from "@/lib/server/structure-guide";
import { ProjectFieldsSchema, canBook, projectHeadline, projectStatus, type ProjectFields, type ProjectStatus } from "@/lib/structures/projects";

// ═══════════════════════════════════════════════════════════════════════════
// Shed and coop designer projects
//
//   • installers with designer access: list, open, save, duplicate and
//     archive their own projects (every call checks the owner)
//   • installers: mark build steps done from the 3D guide, which the
//     customer follows on their project page
//   • admins: turn designer access on or off for an installer
//   • customers, holding a project's link: start a booking, which makes a
//     lead from the project's own price, never one sent from the browser
// ═══════════════════════════════════════════════════════════════════════════

const db = () => getServiceClient();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const NO_ACCESS = "Designer access is off for this account. Ask Storage Network to turn it on.";

export interface ProjectListItem {
  id: string;
  name: string;
  headline: string;
  customerName: string | null;
  price: number | null;
  status: ProjectStatus;
  updatedAt: string;
  /** Steps marked done in the guide, once the build has started */
  progress: { done: number; total: number } | null;
}

export interface Project {
  id: string;
  shareToken: string;
  name: string;
  spec: StructureSpec;
  customerName: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  siteAddress: string | null;
  siteZip: string | null;
  price: number | null;
  customerNote: string | null;
  notes: string | null;
  status: ProjectStatus;
  updatedAt: string;
  /** Steps marked done in the 3D guide: step id → when */
  buildDone: BuildDone;
  /** How far the build is, worked out here: null until a step is marked */
  built: { done: number; total: number } | null;
}

const PROJECT_COLUMNS =
  "id, share_token, name, spec, customer_name, customer_email, customer_phone, site_address, site_zip, price, customer_note, notes, lead_id, shared_at, updated_at, build_done, leads(deposit_paid)";

type Row = {
  id: string;
  share_token: string;
  name: string;
  spec: unknown;
  customer_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  site_address: string | null;
  site_zip: string | null;
  price: number | string | null;
  customer_note: string | null;
  notes: string | null;
  lead_id: string | null;
  shared_at: string | null;
  updated_at: string;
  build_done?: unknown;
  leads: { deposit_paid: boolean | null } | { deposit_paid: boolean | null }[] | null;
};

const num = (v: number | string | null) => (v === null ? null : Number(v));
const paid = (r: Row) => (Array.isArray(r.leads) ? r.leads[0]?.deposit_paid : r.leads?.deposit_paid) === true;
const statusOf = (r: Row) => projectStatus({ sharedAt: r.shared_at, leadId: r.lead_id, depositPaid: paid(r) });

function toProject(r: Row): Project | null {
  const spec = parseSpec(r.spec);
  if (!spec) return null;
  return {
    id: r.id,
    shareToken: r.share_token,
    name: r.name,
    spec,
    customerName: r.customer_name,
    customerEmail: r.customer_email,
    customerPhone: r.customer_phone,
    siteAddress: r.site_address,
    siteZip: r.site_zip,
    price: num(r.price),
    customerNote: r.customer_note,
    notes: r.notes,
    status: statusOf(r),
    updatedAt: r.updated_at,
    buildDone: readBuildDone(r.build_done),
    built: progressOf(spec, r.build_done),
  };
}

/** How far a started build is; the steps are only worked out for projects with a mark */
function progressOf(spec: StructureSpec, raw: unknown): { done: number; total: number } | null {
  const done = readBuildDone(raw);
  if (Object.keys(done).length === 0) return null;
  const p = buildProgress(progressSteps(spec), done);
  return p.done > 0 ? { done: p.done, total: p.total } : null;
}

/** The signed-in installer's projects, newest first */
export async function listStructureProjects(): Promise<{ ok: true; projects: ProjectListItem[] } | Fail> {
  const me = await designerAccount();
  if (!me) return fail(NO_ACCESS);
  const { data, error } = await db()
    .from("structure_projects")
    .select(PROJECT_COLUMNS)
    .eq("installer_id", me.id)
    .is("archived_at", null)
    .order("updated_at", { ascending: false })
    .limit(200);
  if (error) return fail("Couldn't load your projects. Try again.");
  const projects = (data as unknown as Row[]).flatMap((r) => {
    const spec = parseSpec(r.spec);
    if (!spec) return [];
    return [{ id: r.id, name: r.name, headline: projectHeadline(spec), customerName: r.customer_name, price: num(r.price), status: statusOf(r), updatedAt: r.updated_at, progress: progressOf(spec, r.build_done) }];
  });
  return { ok: true, projects };
}

/** One of the signed-in installer's projects */
export async function getStructureProject(id: string): Promise<{ ok: true; project: Project } | Fail> {
  const me = await designerAccount();
  if (!me) return fail(NO_ACCESS);
  if (!UUID_RE.test(id)) return fail("That project wasn't found.");
  const { data } = await db().from("structure_projects").select(PROJECT_COLUMNS).eq("id", id).eq("installer_id", me.id).is("archived_at", null).maybeSingle();
  const project = data ? toProject(data as unknown as Row) : null;
  return project ? { ok: true, project } : fail("That project wasn't found.");
}

/**
 * Mark a step of one of the installer's own projects done, or not done.
 * The step has to be one of the design's own; the time it was first marked
 * is kept. Returns every step marked, for the guide to show.
 */
export async function setProjectStepDone(id: string, stepId: string, done: boolean): Promise<{ ok: true; buildDone: BuildDone } | Fail> {
  const me = await designerAccount();
  if (!me) return fail(NO_ACCESS);
  if (!UUID_RE.test(id) || typeof stepId !== "string") return fail("That project wasn't found.");
  const { data } = await db().from("structure_projects").select("spec, build_done").eq("id", id).eq("installer_id", me.id).is("archived_at", null).maybeSingle();
  const spec = data ? parseSpec(data.spec) : null;
  if (!data || !spec) return fail("That project wasn't found.");
  if (!progressSteps(spec).some((s) => s.id === stepId)) return fail("That step isn't part of this design any more. Reload the guide.");
  const now = new Date();
  const buildDone = markStep(readBuildDone(data.build_done), stepId, done === true, now);
  const { error } = await db()
    .from("structure_projects")
    .update({ build_done: buildDone, build_updated_at: now.toISOString() })
    .eq("id", id)
    .eq("installer_id", me.id);
  if (error) return fail("Couldn't save that. Check your connection and try again.");
  return { ok: true, buildDone };
}

/** Save a new project (no id) or one of the installer's own */
export async function saveStructureProject(input: { id?: string | null; spec: unknown; fields: ProjectFields }): Promise<{ ok: true; project: Project } | Fail> {
  const me = await designerAccount();
  if (!me) return fail(NO_ACCESS);
  const read = parseSpec(input.spec);
  if (!read) return fail("The design couldn't be read. Reload the page and try again.");
  const spec = settledSpec(read);
  if (!spec) return fail(RUN_CONFLICT_ERROR);
  const parsed = ProjectFieldsSchema.safeParse(input.fields);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the project details.");
  const f = parsed.data;
  const row = {
    name: f.name,
    spec,
    customer_name: f.customerName ?? null,
    customer_email: f.customerEmail ?? null,
    customer_phone: f.customerPhone ?? null,
    site_address: f.siteAddress ?? null,
    site_zip: f.siteZip ?? null,
    price: f.price ?? null,
    customer_note: f.customerNote ?? null,
    notes: f.notes ?? null,
    updated_at: new Date().toISOString(),
  };
  const q = input.id
    ? UUID_RE.test(input.id)
      ? db().from("structure_projects").update(row).eq("id", input.id).eq("installer_id", me.id).is("archived_at", null)
      : null
    : db().from("structure_projects").insert({ ...row, installer_id: me.id });
  if (!q) return fail("That project wasn't found.");
  const { data, error } = await q.select(PROJECT_COLUMNS).maybeSingle();
  if (error) {
    console.error("[StructureProjects] save failed:", error.message);
    return fail("Couldn't save the project. Try again.");
  }
  const project = data ? toProject(data as unknown as Row) : null;
  return project ? { ok: true, project } : fail("That project wasn't found.");
}

/** A copy of one of the installer's projects, without its customer or booking */
export async function duplicateStructureProject(id: string): Promise<{ ok: true; project: Project } | Fail> {
  const got = await getStructureProject(id);
  if (!got.ok) return got;
  const p = got.project;
  return saveStructureProject({ spec: p.spec, fields: { name: `${p.name} (copy)`.slice(0, 120), price: p.price, customerNote: p.customerNote, notes: p.notes } });
}

/** Take a project off the list. The customer's link stops working. */
export async function archiveStructureProject(id: string): Promise<{ ok: true } | Fail> {
  const me = await designerAccount();
  if (!me) return fail(NO_ACCESS);
  if (!UUID_RE.test(id)) return fail("That project wasn't found.");
  const { error } = await db().from("structure_projects").update({ archived_at: new Date().toISOString() }).eq("id", id).eq("installer_id", me.id);
  return error ? fail("Couldn't remove the project. Try again.") : { ok: true };
}

/** Note that the installer copied or sent the customer's link */
export async function markStructureProjectSent(id: string): Promise<{ ok: true } | Fail> {
  const me = await designerAccount();
  if (!me) return fail(NO_ACCESS);
  if (!UUID_RE.test(id)) return fail("That project wasn't found.");
  await db().from("structure_projects").update({ shared_at: new Date().toISOString() }).eq("id", id).eq("installer_id", me.id).is("shared_at", null);
  return { ok: true };
}

// ── Admin ────────────────────────────────────────────────────────────────

export async function setDesignerAccess(installerId: string, enabled: boolean): Promise<{ ok: true; enabled: boolean } | Fail> {
  const user = await getAuthenticatedUser().catch(() => null);
  if (!user) return fail("Sign in first.");
  const { data: me } = await db().from("profiles").select("is_admin").eq("id", user.id).maybeSingle();
  if (me?.is_admin !== true) return fail("Admin access required.");
  if (!UUID_RE.test(installerId)) return fail("That account wasn't found.");
  const { error } = await db().from("profiles").update({ designer_access: enabled }).eq("id", installerId);
  return error ? fail(error.message) : { ok: true, enabled };
}

/** Which of these accounts have designer access (for the admin list) */
export async function getDesignerAccessIds(): Promise<{ ok: true; ids: string[] } | Fail> {
  const user = await getAuthenticatedUser().catch(() => null);
  if (!user) return fail("Sign in first.");
  const { data: me } = await db().from("profiles").select("is_admin").eq("id", user.id).maybeSingle();
  if (me?.is_admin !== true) return fail("Admin access required.");
  const { data, error } = await db().from("profiles").select("id").eq("designer_access", true);
  if (error) return fail(error.message);
  return { ok: true, ids: (data ?? []).map((r) => r.id as string) };
}

// ── Customer ─────────────────────────────────────────────────────────────

/**
 * The customer, from the project's link, starts a booking: a lead for the
 * installer at the project's price, with the installer's deposit. A second
 * try before paying reuses the same lead. Payment and scheduling then run
 * through the booking modal like every other service.
 */
export async function startStructureBooking(
  token: string,
  customer: { name: string; email: string; phone: string },
): Promise<{ ok: true; leadId: string; totalPrice: number; depositAmount: number } | Fail> {
  if (!UUID_RE.test(token)) return fail("This link isn't valid.");
  const name = customer.name?.trim() ?? "";
  const email = customer.email?.trim().toLowerCase() ?? "";
  const phone = customer.phone?.trim() ?? "";
  if (!name || !email || !phone) return fail("Add your name, email and phone.");
  if (name.length > 120 || email.length > 200 || phone.length > 40 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Check your name, email and phone.");

  const { data } = await db().from("structure_projects").select(PROJECT_COLUMNS + ", installer_id").eq("share_token", token).is("archived_at", null).maybeSingle();
  const row = data as unknown as (Row & { installer_id: string }) | null;
  const project = row ? toProject(row) : null;
  if (!row || !project) return fail("This project is no longer available. Contact your installer.");
  if (!canBook(project) || project.price === null) return fail("Your installer hasn't set a price yet. Contact them to book.");
  if (paid(row)) return fail("This project is already booked.");

  const totalPrice = project.price;
  const depositAmount = await getDepositAmount(totalPrice, row.installer_id);
  const headline = projectHeadline(project.spec);
  const lead = {
    installer_id: row.installer_id,
    is_network_lead: true,
    customer_name: name,
    customer_email: email,
    customer_phone: phone,
    quote_data: [
      { cols: 0, rows: 0, toteType: "custom_service", hasTotes: false, hasWheels: false, hasTop: false, price: totalPrice, totalW: 0, totalH: 0, desc: `${project.name}: ${headline}` },
    ],
    estimated_price: totalPrice,
    deposit_amount: depositAmount,
    deposit_paid: false,
    balance_due: calculateBalanceDue(totalPrice, depositAmount),
    source: "partner_link",
    status: "pending_payment",
    notes: `Shed and coop designer project: ${project.name} (${headline}) — $${totalPrice}`,
  };

  let leadId = row.lead_id;
  if (leadId) {
    const { error } = await db().from("leads").update(lead).eq("id", leadId).eq("deposit_paid", false);
    if (error) leadId = null;
  }
  if (!leadId) {
    const { data: made, error } = await db().from("leads").insert(lead).select("id").single();
    if (error || !made) {
      console.error("[StructureProjects] lead insert failed:", error?.message);
      return fail("Couldn't start the booking. Try again.");
    }
    leadId = made.id as string;
    await db().from("structure_projects").update({ lead_id: leadId }).eq("id", row.id);
  }
  return { ok: true, leadId, totalPrice, depositAmount };
}
