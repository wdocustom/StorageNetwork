import "server-only";
import { getServiceClient } from "@/lib/supabase-server";
import type { Audience } from "@/lib/max-audiences";
import { applyChanges, checkChange, FLAG_REASON, type AudienceFields, type PlaybookChange, type PlaybookFlag, type Playbook } from "@/lib/max-playbook";

// The live MAX playbook: the code's defaults plus Grokbot's live changes
// (see src/lib/max-playbook.ts).

const db = () => getServiceClient();

interface Row {
  id: string;
  created_at: string;
  kind: "audience" | "rule";
  audience_key: string | null;
  fields: AudienceFields | null;
  rule_text: string | null;
  note: string | null;
  status: "live" | "blocked" | "undone";
  flags: string[];
}

const toChange = (r: Row): PlaybookChange =>
  r.kind === "rule" ? { kind: "rule", text: r.rule_text ?? "", note: r.note } : { kind: "audience", key: r.audience_key ?? "", fields: r.fields ?? {}, note: r.note };

/** Defaults plus every live change. Falls back to the defaults if the table can't be read. */
export async function livePlaybook(): Promise<Playbook> {
  const { data, error } = await db().from("max_playbook_changes").select("*").eq("status", "live").order("created_at", { ascending: true }).limit(2000);
  if (error) {
    console.error("[max-playbook] load failed:", error.message);
    return applyChanges([]);
  }
  return applyChanges(((data ?? []) as Row[]).map(toChange));
}

export async function liveAudiences(): Promise<Audience[]> {
  return (await livePlaybook()).audiences;
}

export async function liveAudienceMap(): Promise<Map<string, Audience>> {
  return new Map((await liveAudiences()).map((a) => [a.key, a]));
}

export interface ChangeResult {
  index: number;
  id?: string;
  status: "live" | "blocked" | "rejected";
  reasons?: string[];
}

/** Saves Grokbot's changes: live at once unless a guardrail blocks one (kept, never served) */
export async function saveChanges(raw: unknown[], source = "grokbot"): Promise<ChangeResult[]> {
  const current = await liveAudiences();
  const keys = new Set(current.map((a) => a.key));
  const out: ChangeResult[] = [];
  for (const [index, item] of raw.slice(0, 50).entries()) {
    const c = checkChange(item, (k) => keys.has(k));
    if (!c.change) {
      out.push({ index, status: "rejected", reasons: [c.error ?? "Couldn't read this change."] });
      continue;
    }
    const status = c.flags.length ? "blocked" : "live";
    const { data, error } = await db()
      .from("max_playbook_changes")
      .insert({
        kind: c.change.kind,
        audience_key: c.change.kind === "audience" ? c.change.key : null,
        fields: c.change.kind === "audience" ? c.change.fields : null,
        rule_text: c.change.kind === "rule" ? c.change.text : null,
        note: c.change.note,
        status,
        flags: c.flags,
        source,
      })
      .select("id")
      .single();
    if (error || !data) {
      console.error("[max-playbook] save failed:", error?.message);
      out.push({ index, status: "rejected", reasons: ["Couldn't save it. Try again."] });
      continue;
    }
    if (status === "live" && c.change.kind === "audience") keys.add(c.change.key);
    out.push({ index, id: data.id as string, status, ...(c.flags.length ? { reasons: c.flags.map((f) => FLAG_REASON[f as PlaybookFlag]) } : {}) });
  }
  return out;
}

export interface ChangeSummary {
  id: string;
  createdAt: string;
  kind: "audience" | "rule";
  key: string | null;
  fields: AudienceFields | null;
  rule: string | null;
  note: string | null;
  status: "live" | "blocked" | "undone";
  reasons: string[];
}

export async function recentChanges(limit = 50): Promise<ChangeSummary[]> {
  const { data } = await db().from("max_playbook_changes").select("*").order("created_at", { ascending: false }).limit(limit);
  return ((data ?? []) as Row[]).map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    kind: r.kind,
    key: r.audience_key,
    fields: r.fields,
    rule: r.rule_text,
    note: r.note,
    status: r.status,
    reasons: (r.flags ?? []).map((f) => FLAG_REASON[f as PlaybookFlag] ?? f),
  }));
}

/** Stops a live change applying (the defaults or earlier changes show through again) */
export async function undoChange(id: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return false;
  const { data } = await db().from("max_playbook_changes").update({ status: "undone", undone_at: new Date().toISOString() }).eq("id", id).eq("status", "live").select("id");
  return !!data?.length;
}
