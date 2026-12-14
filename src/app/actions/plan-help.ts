"use server";

// ═══════════════════════════════════════════════════════════════════════════
// "TEXT A BUILDER" — build help for DIY plan buyers (src/lib/plan-help.ts)
//
// Buyer side (their purchase token, on a confirmed device):
//   getPlanHelp      the conversation so far
//   sendPlanHelp     ask a question: the AI answers from their plan, or the
//                    question goes to the owner (text + email)
//   askForBuilder    skip the AI and go straight to the owner
// Shed & coop buyers (the design's link, from the 3D build guide):
//   getDesignHelp / sendDesignHelp   "Message a builder": straight to the
//                    owner, no AI (the guide's "Ask about this step" is the
//                    instant answer there)
// Owner side (admins):
//   listPlanHelpThreads / getPlanHelpThread / replyPlanHelp / closePlanHelp
// ═══════════════════════════════════════════════════════════════════════════

import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { isKnownPlanDevice } from "@/lib/server/plan-device";
import { recordPlanActivity } from "@/lib/server/plan-activity";
import { getChatModel, hasChatProvider, generateTextWithFallback, describeAIError } from "@/lib/ai-provider";
import { sendSms } from "@/lib/twilio";
import { OWNER_EMAIL } from "@/lib/demo-constants";
import { encodeTotePlanDesign, isTotePlanProduct, parseTotePlanDesign } from "@/lib/tote-plans";
import { generateDIYPlan } from "@/app/actions/generate-plan";
import { planHelpAdminUrl, sendPlanHelpOwnerEmail, sendPlanHelpReplyEmail } from "@/lib/emails/planHelpTemplates";
import {
  cleanHelpContext,
  cleanHelpText,
  parseAiReply,
  planContextText,
  wantsPerson,
  PLAN_HELP_ALERT_GAP_MIN,
  PLAN_HELP_DAILY_LIMIT,
  PLAN_HELP_SYSTEM,
  type PlanHelpMessage,
  type PlanHelpRole,
  type PlanHelpStatus,
} from "@/lib/plan-help";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const db = () => getServiceClient();

export type PlanHelpView = { ok: true; status: PlanHelpStatus; messages: PlanHelpMessage[] } | { ok: false; error: string };

interface Purchase {
  access_token: string;
  email: string;
  plan_id: string;
  build_config: unknown;
}

interface ThreadRow {
  id: string;
  access_token: string | null;
  email: string;
  status: PlanHelpStatus;
  owner_alerted_at: string | null;
  last_message_at: string;
}

interface MessageRow {
  id: string;
  role: PlanHelpRole;
  body: string;
  context: string | null;
  created_at: string;
}

const toMessage = (m: MessageRow): PlanHelpMessage => ({
  id: m.id,
  role: m.role,
  body: m.body,
  context: m.context,
  createdAt: m.created_at,
});

// ── Buyer access ─────────────────────────────────────────────────────────

/** The purchase behind a token, only on a device this buyer has confirmed. */
async function buyerPurchase(token: unknown): Promise<Purchase | null> {
  if (typeof token !== "string" || !UUID_RE.test(token)) return null;
  const { data } = await db()
    .from("public_plan_purchases")
    .select("access_token, email, plan_id, build_config")
    .eq("access_token", token)
    .maybeSingle();
  const row = data as Purchase | null;
  if (!row || !isTotePlanProduct(row.plan_id)) return null;
  if (!(await isKnownPlanDevice(row.email))) return null;
  return row;
}

async function findThread(token: string): Promise<ThreadRow | null> {
  const { data } = await db()
    .from("plan_help_threads")
    .select("id, access_token, email, status, owner_alerted_at, last_message_at")
    .eq("access_token", token)
    .maybeSingle();
  return (data as ThreadRow | null) ?? null;
}

async function ensureThread(p: Purchase): Promise<ThreadRow | null> {
  const found = await findThread(p.access_token);
  if (found) return found;
  const { data, error } = await db()
    .from("plan_help_threads")
    .insert({ access_token: p.access_token, email: p.email })
    .select("id, access_token, email, status, owner_alerted_at, last_message_at")
    .single();
  if (error) {
    // Two first messages at once: the other insert won.
    return findThread(p.access_token);
  }
  return data as ThreadRow;
}

async function threadMessages(threadId: string): Promise<PlanHelpMessage[]> {
  const { data } = await db()
    .from("plan_help_messages")
    .select("id, role, body, context, created_at")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: true })
    .limit(200);
  return ((data as MessageRow[] | null) ?? []).map(toMessage);
}

async function addMessage(threadId: string, role: PlanHelpRole, body: string, context: string | null = null) {
  const now = new Date().toISOString();
  const { error } = await db().from("plan_help_messages").insert({ thread_id: threadId, role, body, context });
  if (error) throw new Error(`plan_help_messages insert: ${error.message}`);
  await db().from("plan_help_threads").update({ last_message_at: now }).eq("id", threadId);
}

async function setStatus(threadId: string, status: PlanHelpStatus) {
  await db().from("plan_help_threads").update({ status }).eq("id", threadId);
}

// ── Owner alert ──────────────────────────────────────────────────────────

/** The owner's phone: PLAN_HELP_ALERT_PHONE, else the owner account's profile phone. */
async function ownerPhone(): Promise<string | null> {
  const env = process.env.PLAN_HELP_ALERT_PHONE?.trim();
  if (env) return env;
  const { data } = await db().from("profiles").select("phone").eq("email", OWNER_EMAIL).maybeSingle();
  const phone = (data as { phone?: string | null } | null)?.phone?.trim();
  return phone || null;
}

/** Text (and email) the owner, at most once per thread per PLAN_HELP_ALERT_GAP_MIN. */
async function alertOwner(thread: ThreadRow, planName: string, question: string, context: string | null) {
  const last = thread.owner_alerted_at ? new Date(thread.owner_alerted_at).getTime() : 0;
  if (Date.now() - last < PLAN_HELP_ALERT_GAP_MIN * 60_000) return;
  await db().from("plan_help_threads").update({ owner_alerted_at: new Date().toISOString() }).eq("id", thread.id);

  const short = question.length > 140 ? `${question.slice(0, 137)}…` : question;
  const phone = await ownerPhone();
  if (phone) {
    const sms = await sendSms(
      phone,
      `Storage Network build help: a plan buyer needs a builder.\n"${short}"${context ? `\n(${context})` : ""}\nAnswer: ${planHelpAdminUrl(thread.id)}`,
    ).catch((e) => ({ success: false, error: String(e) }));
    if (!sms.success) console.error("[PlanHelp] owner text failed:", sms.error);
  } else {
    console.warn("[PlanHelp] no owner phone: set PLAN_HELP_ALERT_PHONE or the owner profile's phone");
  }
  const mail = await sendPlanHelpOwnerEmail({ threadId: thread.id, email: thread.email, planName, question, context }).catch(
    (e) => ({ success: false, error: String(e) }),
  );
  if (!mail.success) console.error("[PlanHelp] owner email failed:", mail.error);
}

// ── Shed & coop designs: "Message a builder" ───────────────────────────

interface DesignRow {
  token: string;
  name: string;
  email: string | null;
  status: string;
}

/** An unlocked (paid) shed or coop design, by its link token. */
async function paidDesign(token: unknown): Promise<DesignRow | null> {
  if (typeof token !== "string" || !UUID_RE.test(token)) return null;
  const { data } = await db().from("structure_designs").select("token, name, email, status").eq("token", token).maybeSingle();
  const row = data as DesignRow | null;
  return row && row.status === "paid" ? row : null;
}

const THREAD_COLS = "id, access_token, email, status, owner_alerted_at, last_message_at";

async function findDesignThread(token: string): Promise<ThreadRow | null> {
  const { data } = await db().from("plan_help_threads").select(THREAD_COLS).eq("design_token", token).maybeSingle();
  return (data as ThreadRow | null) ?? null;
}

async function ensureDesignThread(d: DesignRow): Promise<ThreadRow | null> {
  const found = await findDesignThread(d.token);
  if (found) return found;
  const { data, error } = await db()
    .from("plan_help_threads")
    .insert({ design_token: d.token, email: d.email ?? "", status: "waiting_owner" })
    .select(THREAD_COLS)
    .single();
  if (error) return findDesignThread(d.token);
  return data as ThreadRow;
}

const designAck = (hasEmail: boolean) =>
  `Got it. Your message went to a Storage Network builder, and we'll get back to you right here as soon as we can${
    hasEmail ? ". We'll email you when we do" : ""
  }. Keep building in the meantime.`;

const NO_DESIGN = "This design isn't unlocked, so there's no one to message yet.";

export async function getDesignHelp(token: string): Promise<PlanHelpView> {
  const d = await paidDesign(token);
  if (!d) return { ok: false, error: NO_DESIGN };
  const thread = await findDesignThread(d.token);
  if (!thread) return { ok: true, status: "ai", messages: [] };
  return { ok: true, status: thread.status, messages: await threadMessages(thread.id) };
}

export async function sendDesignHelp(token: string, rawText: string, rawContext?: string | null): Promise<PlanHelpView> {
  const text = cleanHelpText(rawText);
  const context = cleanHelpContext(rawContext);
  if (!text) return { ok: false, error: "Type your message first." };
  try {
    await enforceActionRateLimit({ action: "design-help-send", limit: 10, window: "10 m", identify: "ip" });
  } catch (e) {
    if (e instanceof RateLimitError) return { ok: false, error: e.message };
    throw e;
  }
  const d = await paidDesign(token);
  if (!d) return { ok: false, error: NO_DESIGN };
  const thread = await ensureDesignThread(d);
  if (!thread) return { ok: false, error: "We couldn't send that. Please try again." };

  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { count } = await db()
    .from("plan_help_messages")
    .select("id", { count: "exact", head: true })
    .eq("thread_id", thread.id)
    .eq("role", "buyer")
    .gte("created_at", since);
  if ((count ?? 0) >= PLAN_HELP_DAILY_LIMIT) {
    return { ok: false, error: `That's a lot of messages for one day. Email ${OWNER_EMAIL} and we'll help directly.` };
  }

  await addMessage(thread.id, "buyer", text, context);
  // One acknowledgement per wait, not one per message.
  if (thread.status !== "waiting_owner" || (await threadMessages(thread.id)).length === 1) {
    await addMessage(thread.id, "ai", designAck(!!d.email?.includes("@")));
  }
  await setStatus(thread.id, "waiting_owner");
  await alertOwner(thread, d.name, text, context);

  const fresh = await findDesignThread(d.token);
  return { ok: true, status: fresh?.status ?? "waiting_owner", messages: await threadMessages(thread.id) };
}

const HANDOFF_REPLY =
  "Got it. I've texted a builder, and they'll answer right here. You'll also get an email when they do, so you can keep building in the meantime.";

// ── Buyer actions ────────────────────────────────────────────────────────

export async function getPlanHelp(token: string): Promise<PlanHelpView> {
  const p = await buyerPurchase(token);
  if (!p) return { ok: false, error: "Open your build plan from your link to ask a builder." };
  const thread = await findThread(p.access_token);
  if (!thread) return { ok: true, status: "ai", messages: [] };
  return { ok: true, status: thread.status, messages: await threadMessages(thread.id) };
}

export async function sendPlanHelp(token: string, rawText: string, rawContext?: string | null): Promise<PlanHelpView> {
  const text = cleanHelpText(rawText);
  const context = cleanHelpContext(rawContext);
  if (!text) return { ok: false, error: "Type your question first." };
  try {
    await enforceActionRateLimit({ action: "plan-help-send", limit: 10, window: "10 m", identify: "ip" });
  } catch (e) {
    if (e instanceof RateLimitError) return { ok: false, error: e.message };
    throw e;
  }
  const p = await buyerPurchase(token);
  if (!p) return { ok: false, error: "Open your build plan from your link to ask a builder." };
  const thread = await ensureThread(p);
  if (!thread) return { ok: false, error: "We couldn't start your conversation. Please try again." };

  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { count } = await db()
    .from("plan_help_messages")
    .select("id", { count: "exact", head: true })
    .eq("thread_id", thread.id)
    .eq("role", "buyer")
    .gte("created_at", since);
  if ((count ?? 0) >= PLAN_HELP_DAILY_LIMIT) {
    return { ok: false, error: `That's a lot of questions for one day. Email ${OWNER_EMAIL} and we'll help directly.` };
  }

  await addMessage(thread.id, "buyer", text, context);
  await recordPlanActivity(p, "help_message", { detail: context ?? undefined });

  const design = parseTotePlanDesign(p.build_config);
  const plan = design ? await generateDIYPlan(design).catch(() => null) : null;
  const planName = plan?.name ?? "DIY tote rack plan";

  // Already with the owner: keep it with him rather than letting the AI jump in.
  const withOwner = thread.status === "waiting_owner";
  let handoff = withOwner || wantsPerson(text) || !plan || !hasChatProvider();
  let answer = "";

  if (!handoff && plan) {
    try {
      const history = (await threadMessages(thread.id)).slice(-12);
      const res = await generateTextWithFallback({
        model: getChatModel(),
        system: `${PLAN_HELP_SYSTEM}\n\n=== THE CUSTOMER'S PLAN ===\n${planContextText(plan)}`,
        messages: history.map((m) => ({
          role: m.role === "buyer" ? ("user" as const) : ("assistant" as const),
          content: m.role === "buyer" && m.context ? `[Customer is at: ${m.context}]\n${m.body}` : m.body,
        })),
        maxOutputTokens: 400,
        temperature: 0.2,
      });
      const parsed = parseAiReply(res.text ?? "");
      answer = parsed.text;
      handoff = parsed.handoff || !answer;
    } catch (e) {
      console.error("[PlanHelp] AI failed:", describeAIError(e));
      handoff = true;
    }
  }

  if (handoff) {
    if (!withOwner) await addMessage(thread.id, "ai", answer ? `${answer}\n\n${HANDOFF_REPLY}` : HANDOFF_REPLY);
    await setStatus(thread.id, "waiting_owner");
    await recordPlanActivity(p, "help_handoff", { detail: context ?? undefined });
    await alertOwner(thread, planName, text, context);
  } else {
    await addMessage(thread.id, "ai", answer);
    if (thread.status === "closed") await setStatus(thread.id, "ai");
  }

  const fresh = await findThread(p.access_token);
  return { ok: true, status: fresh?.status ?? "ai", messages: await threadMessages(thread.id) };
}

export async function askForBuilder(token: string, rawContext?: string | null): Promise<PlanHelpView> {
  const p = await buyerPurchase(token);
  if (!p) return { ok: false, error: "Open your build plan from your link to ask a builder." };
  const thread = await ensureThread(p);
  if (!thread) return { ok: false, error: "We couldn't start your conversation. Please try again." };
  if (thread.status !== "waiting_owner") {
    const msgs = await threadMessages(thread.id);
    const lastQuestion = [...msgs].reverse().find((m) => m.role === "buyer");
    await addMessage(thread.id, "ai", HANDOFF_REPLY);
    await setStatus(thread.id, "waiting_owner");
    await recordPlanActivity(p, "help_handoff", { detail: "asked for a builder" });
    const design = parseTotePlanDesign(p.build_config);
    const plan = design ? await generateDIYPlan(design).catch(() => null) : null;
    await alertOwner(
      thread,
      plan?.name ?? "DIY tote rack plan",
      lastQuestion?.body ?? "(asked for a builder before typing a question)",
      cleanHelpContext(rawContext) ?? lastQuestion?.context ?? null,
    );
  }
  const fresh = await findThread(p.access_token);
  return { ok: true, status: fresh?.status ?? "waiting_owner", messages: await threadMessages(thread.id) };
}

// ── Owner actions ────────────────────────────────────────────────────────

async function requireAdmin(): Promise<boolean> {
  const user = await getAuthenticatedUser();
  if (!user) return false;
  const { data } = await db().from("profiles").select("is_admin").eq("id", user.id).maybeSingle();
  return (data as { is_admin?: boolean } | null)?.is_admin === true;
}

export interface PlanHelpThreadSummary {
  id: string;
  /** "plan" = tote rack plan buyer, "design" = shed or coop design */
  kind: "plan" | "design";
  email: string;
  status: PlanHelpStatus;
  lastMessageAt: string;
  lastBody: string;
  lastRole: PlanHelpRole | null;
}

export async function listPlanHelpThreads(): Promise<{ ok: true; threads: PlanHelpThreadSummary[] } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Admins only." };
  const { data } = await db()
    .from("plan_help_threads")
    .select("id, email, status, last_message_at, design_token")
    .order("last_message_at", { ascending: false })
    .limit(100);
  const rows =
    (data as { id: string; email: string; status: PlanHelpStatus; last_message_at: string; design_token: string | null }[] | null) ?? [];
  const threads: PlanHelpThreadSummary[] = [];
  for (const r of rows) {
    const { data: last } = await db()
      .from("plan_help_messages")
      .select("role, body")
      .eq("thread_id", r.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const l = last as { role: PlanHelpRole; body: string } | null;
    threads.push({ id: r.id, kind: r.design_token ? "design" : "plan", email: r.email || "(no email)", status: r.status, lastMessageAt: r.last_message_at, lastBody: l?.body ?? "", lastRole: l?.role ?? null });
  }
  // Waiting on the owner first, then newest.
  threads.sort((a, b) => Number(b.status === "waiting_owner") - Number(a.status === "waiting_owner"));
  return { ok: true, threads };
}

export interface PlanHelpThreadDetail {
  id: string;
  email: string;
  status: PlanHelpStatus;
  planName: string;
  buildHref: string;
  messages: PlanHelpMessage[];
}

export async function getPlanHelpThread(id: string): Promise<{ ok: true; thread: PlanHelpThreadDetail } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Admins only." };
  if (!UUID_RE.test(id)) return { ok: false, error: "Not found." };
  const { data } = await db().from("plan_help_threads").select("id, access_token, design_token, email, status").eq("id", id).maybeSingle();
  const t = data as { id: string; access_token: string | null; design_token: string | null; email: string; status: PlanHelpStatus } | null;
  if (!t) return { ok: false, error: "Not found." };
  if (t.design_token) {
    const { data: d } = await db().from("structure_designs").select("name").eq("token", t.design_token).maybeSingle();
    return {
      ok: true,
      thread: {
        id: t.id,
        email: t.email || "(no email on the order)",
        status: t.status,
        planName: `Shed/coop: ${(d as { name?: string } | null)?.name ?? "design"}`,
        buildHref: `/designs/${t.design_token}/build`,
        messages: await threadMessages(t.id),
      },
    };
  }
  const { data: purchase } = await db().from("public_plan_purchases").select("build_config").eq("access_token", t.access_token).maybeSingle();
  const design = parseTotePlanDesign((purchase as { build_config?: unknown } | null)?.build_config);
  const plan = design ? await generateDIYPlan(design).catch(() => null) : null;
  return {
    ok: true,
    thread: {
      id: t.id,
      email: t.email,
      status: t.status,
      planName: plan?.name ?? "DIY tote rack plan",
      // The admin opens the same design in Pro/admin access (never the buyer's token).
      buildHref: design ? `/plans/build?access=pro&design=${encodeTotePlanDesign(design)}` : "/plans",
      messages: await threadMessages(t.id),
    },
  };
}

export async function replyPlanHelp(id: string, rawText: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Admins only." };
  const text = cleanHelpText(rawText);
  if (!text) return { ok: false, error: "Type a reply first." };
  if (!UUID_RE.test(id)) return { ok: false, error: "Not found." };
  const { data } = await db().from("plan_help_threads").select("id, access_token, design_token, email").eq("id", id).maybeSingle();
  const t = data as { id: string; access_token: string | null; design_token: string | null; email: string } | null;
  if (!t) return { ok: false, error: "Not found." };
  await addMessage(t.id, "owner", text);
  await setStatus(t.id, "owner_replied");
  if (t.design_token) {
    if (t.email.includes("@")) {
      const { data: d } = await db().from("structure_designs").select("name").eq("token", t.design_token).maybeSingle();
      const mail = await sendPlanHelpReplyEmail({
        to: t.email,
        designToken: t.design_token,
        planName: (d as { name?: string } | null)?.name ?? "Your shed or coop design",
        reply: text,
      }).catch((e) => ({ success: false, error: String(e) }));
      if (!mail.success) console.error("[PlanHelp] reply email failed:", mail.error);
    }
    return { ok: true };
  }
  if (!t.access_token) return { ok: true };
  const { data: purchase } = await db().from("public_plan_purchases").select("build_config").eq("access_token", t.access_token).maybeSingle();
  const design = parseTotePlanDesign((purchase as { build_config?: unknown } | null)?.build_config);
  const plan = design ? await generateDIYPlan(design).catch(() => null) : null;
  const mail = await sendPlanHelpReplyEmail({
    to: t.email,
    accessToken: t.access_token,
    planName: plan?.name ?? "Your DIY tote rack plan",
    reply: text,
  }).catch((e) => ({ success: false, error: String(e) }));
  if (!mail.success) console.error("[PlanHelp] reply email failed:", mail.error);
  return { ok: true };
}

export async function closePlanHelp(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await requireAdmin())) return { ok: false, error: "Admins only." };
  if (!UUID_RE.test(id)) return { ok: false, error: "Not found." };
  await setStatus(id, "closed");
  return { ok: true };
}
