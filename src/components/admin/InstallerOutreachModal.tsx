"use client";

import { useMemo, useRef, useState } from "react";
import { generateOutreachDraft, sendOutreachEmails, type OutreachSendResult } from "@/app/actions/admin-installer-outreach";
import { applyMergeTags, outreachTextToHtml, unknownMergeTags, OUTREACH_MERGE_TAGS } from "@/lib/installer-outreach";
import { findPeople, personName, type Person } from "@/lib/admin-people";
import FullView from "@/components/dashboard/FullView";
import { Busy, ErrorNote, inputCls, primaryBtn } from "@/components/dashboard/ui";
import { smallBtn } from "@/components/admin/ui";

// ═══════════════════════════════════════════════════════════════════════════
// Email people from the admin area: one person, or everyone a search found.
// Drafts are typed or written by Gemini, and use {{merge_tags}} so one draft
// reads personally to everyone. Sends in chunks of 10, so progress shows and
// no single request runs long.
// ═══════════════════════════════════════════════════════════════════════════

const SEND_CHUNK = 10;
const BLANKS: Record<string, string> = { first_name: "Their first name", business_name: "Their business", city: "Their city" };
const check = "h-5 w-5 shrink-0 accent-yellow-400";

export default function InstallerOutreachModal({ people, initialRecipientIds, onClose }: { people: Person[]; initialRecipientIds: string[]; onClose: () => void }) {
  const [recipientIds, setRecipientIds] = useState<string[]>(initialRecipientIds);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [instructions, setInstructions] = useState("");
  const [includeDashboardButton, setIncludeDashboardButton] = useState(true);
  const [grantPro, setGrantPro] = useState(false);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState("");

  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [previewId, setPreviewId] = useState<string | null>(null);

  const [generating, setGenerating] = useState(false);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [results, setResults] = useState<OutreachSendResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const subjectRef = useRef<HTMLInputElement>(null);
  const lastFocused = useRef<"subject" | "body">("body");

  const userById = useMemo(() => new Map(people.map((u) => [u.id, u])), [people]);
  const recipients = recipientIds.map((id) => userById.get(id)).filter((u): u is Person => !!u);
  const selected = new Set(recipientIds);
  const isMulti = recipients.length > 1;
  const pickerUsers = useMemo(() => findPeople(people, pickerSearch, "all", "any").filter((u) => u.email).slice(0, 30), [people, pickerSearch]);

  const previewRecipient = (previewId && userById.get(previewId)) || recipients[0] || null;
  const badTags = unknownMergeTags(`${subject}\n${body}`);
  const dirty = !!(subject.trim() || body.trim());

  function requestClose() {
    if (sending) return;
    if (dirty && !results && !window.confirm("Close without sending? This email isn't saved.")) return;
    onClose();
  }

  function toggleRecipient(id: string) {
    setRecipientIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setResults(null);
  }

  function insertTag(tag: string) {
    const token = `{{${tag}}}`;
    const target = lastFocused.current === "subject" ? subjectRef.current : bodyRef.current;
    const value = lastFocused.current === "subject" ? subject : body;
    const setValue = lastFocused.current === "subject" ? setSubject : setBody;
    const start = target?.selectionStart ?? value.length;
    const end = target?.selectionEnd ?? value.length;
    setValue(value.slice(0, start) + token + value.slice(end));
    requestAnimationFrame(() => {
      target?.focus();
      target?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  async function handleGenerate() {
    setGenerating(true);
    setError(null);
    const res = await generateOutreachDraft({
      instructions,
      recipientIds,
      currentSubject: subject,
      currentBody: body,
    }).catch(() => ({ success: false as const, error: "The draft didn't finish. Try again." }));
    if (res.success) {
      if (res.subject) setSubject(res.subject);
      setBody(res.body);
      setMode("edit");
    } else {
      setError(res.error);
    }
    setGenerating(false);
  }

  async function handleSend() {
    if (recipients.length === 0) return setError("Add someone to send it to.");
    if (!subject.trim() || !body.trim()) return setError("Add a subject and a message first.");
    if (badTags.length) return setError(`We can't fill in ${badTags.map((t) => `{{${t}}}`).join(", ")}. Use the buttons under the message.`);
    const confirmMsg = `Send this email to ${recipients.length} ${recipients.length === 1 ? "person" : "people"}${
      grantPro ? " and give them free Pro" : ""
    }?`;
    if (!window.confirm(confirmMsg)) return;

    setSending(true);
    setError(null);
    setResults(null);
    const ids = recipients.map((u) => u.id);
    const all: OutreachSendResult[] = [];
    setProgress({ done: 0, total: ids.length });

    for (let i = 0; i < ids.length; i += SEND_CHUNK) {
      const chunk = ids.slice(i, i + SEND_CHUNK);
      const res = await sendOutreachEmails({
        recipientIds: chunk,
        subject,
        body,
        includeDashboardButton,
        grantComplimentaryPro: grantPro,
      }).catch(() => ({ success: false as const, error: "We lost the connection. Check their page to see if it went out before sending again." }));
      if (res.success) {
        all.push(...res.results);
      } else {
        all.push(...chunk.map((installerId) => ({ installerId, ok: false, error: res.error })));
      }
      setProgress({ done: Math.min(i + SEND_CHUNK, ids.length), total: ids.length });
    }

    setResults(all);
    setSending(false);
    setProgress(null);
  }

  const sentCount = results?.filter((r) => r.ok).length ?? 0;
  const failures = results?.filter((r) => !r.ok || r.error) ?? [];

  if (results)
    return (
      <FullView title="Email" onClose={onClose}>
        <div className="rounded-2xl bg-slate-900 p-4">
          <p role="status" className="text-lg font-extrabold">{sentCount === results.length ? `Sent to ${sentCount} ${sentCount === 1 ? "person" : "people"}` : `Sent ${sentCount} of ${results.length}`}</p>
          {failures.map((f) => (
            <p key={f.installerId} className="mt-2 text-sm text-yellow-400">
              {userById.get(f.installerId) ? personName(userById.get(f.installerId)!) : "Someone"}: {f.error}
            </p>
          ))}
        </div>
        <button type="button" onClick={onClose} className={primaryBtn}>Done</button>
      </FullView>
    );

  return (
    <FullView title="Email" subtitle={isMulti ? `To ${recipients.length} people` : recipients[0] ? `To ${personName(recipients[0])}` : undefined} onClose={requestClose}>
      <section className="rounded-2xl bg-slate-900 p-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-bold">
            {recipients.length === 0 ? "Nobody added yet" : recipients.length <= 4 ? recipients.map((r) => personName(r)).join(", ") : `${recipients.slice(0, 3).map((r) => personName(r)).join(", ")} and ${recipients.length - 3} more`}
          </h3>
          <button type="button" aria-expanded={pickerOpen} onClick={() => setPickerOpen((v) => !v)} disabled={sending} className={`${smallBtn} shrink-0`}>
            {pickerOpen ? "Done" : "Change"}
          </button>
        </div>
        {pickerOpen && (
          <div className="mt-3">
            <input type="search" aria-label="Find someone" value={pickerSearch} onChange={(e) => setPickerSearch(e.target.value)} placeholder="Name, business, email or city" className={inputCls} />
            <div className="mt-2 max-h-72 divide-y divide-slate-800 overflow-y-auto">
              {pickerUsers.map((u) => (
                <label key={u.id} className="flex min-h-12 cursor-pointer items-center gap-3 py-2">
                  <input type="checkbox" checked={selected.has(u.id)} onChange={() => toggleRecipient(u.id)} className={check} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{personName(u)}</span>
                    <span className="block truncate text-sm text-slate-400">{u.email}</span>
                  </span>
                </label>
              ))}
              {pickerUsers.length === 0 && <p className="py-4 text-slate-400">Nobody matches that.</p>}
            </div>
            {recipients.length > 0 && <button type="button" onClick={() => setRecipientIds([])} className="min-h-11 text-sm font-semibold text-yellow-400">Take everyone off</button>}
          </div>
        )}
      </section>

      <section className="rounded-2xl bg-slate-900 p-4">
        <label className="block">
          <span className="mb-1.5 block font-bold">{body.trim() ? "What should change?" : "What should it say?"}</span>
          <textarea
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            rows={2}
            placeholder={body.trim() ? "Shorter, and mention the 3D designer" : "Ask what stopped them from getting started"}
            className={`${inputCls} py-3`}
          />
        </label>
        <button type="button" onClick={handleGenerate} disabled={generating || sending} className={`${smallBtn} mt-2 w-full`}>
          <Busy on={generating}>{body.trim() ? "Rewrite it for me" : "Write it for me"}</Busy>
        </button>
      </section>

      <section className="rounded-2xl bg-slate-900 p-4">
        <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-slate-950 p-1">
          {(["edit", "preview"] as const).map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={`min-h-11 rounded-lg font-bold ${mode === m ? "bg-slate-800 text-white" : "text-slate-400"}`}>
              {m === "edit" ? "Write" : "Preview"}
            </button>
          ))}
        </div>
        {mode === "edit" ? (
          <>
            <input ref={subjectRef} value={subject} onChange={(e) => setSubject(e.target.value)} onFocus={() => (lastFocused.current = "subject")} aria-label="Subject" placeholder="Subject" className={inputCls} />
            <textarea
              ref={bodyRef}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onFocus={() => (lastFocused.current = "body")}
              rows={10}
              aria-label="Message"
              placeholder={"Hi {{first_name}},"}
              className={`${inputCls} mt-2 py-3 leading-relaxed`}
            />
            <div className="mt-2 flex flex-wrap gap-2">
              {OUTREACH_MERGE_TAGS.map((t) => (
                // onMouseDown keeps the caret in the field
                <button key={t.tag} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertTag(t.tag)} className="min-h-11 rounded-xl bg-slate-800 px-3 text-sm font-semibold hover:bg-slate-700">
                  {BLANKS[t.tag] ?? t.label}
                </button>
              ))}
            </div>
            {badTags.length > 0 && <p className="mt-2 text-sm font-medium text-red-300">We can&apos;t fill in {badTags.map((t) => `{{${t}}}`).join(", ")}</p>}
          </>
        ) : previewRecipient ? (
          <>
            {isMulti && (
              <select aria-label="See it as" value={previewRecipient.id} onChange={(e) => setPreviewId(e.target.value)} className={`${inputCls} mb-3`}>
                {recipients.map((u) => (
                  <option key={u.id} value={u.id}>
                    As {personName(u)}
                  </option>
                ))}
              </select>
            )}
            <div className="rounded-xl bg-black p-4">
              <p className="mb-4 font-bold text-yellow-400">{applyMergeTags(subject, previewRecipient) || "No subject yet"}</p>
              <div dangerouslySetInnerHTML={{ __html: outreachTextToHtml(applyMergeTags(body, previewRecipient)) }} />
              {includeDashboardButton && (
                <div className="my-4 text-center">
                  <span className="inline-block rounded-lg bg-yellow-400 px-6 py-2.5 font-bold text-black">Open my dashboard</span>
                </div>
              )}
            </div>
          </>
        ) : (
          <p className="py-4 text-slate-400">Add someone to see it as they will.</p>
        )}
      </section>

      <section className="divide-y divide-slate-800 rounded-2xl bg-slate-900 px-4">
        <label className="flex min-h-14 cursor-pointer items-center gap-3 py-2.5">
          <input type="checkbox" checked={includeDashboardButton} onChange={(e) => setIncludeDashboardButton(e.target.checked)} className={check} />
          <span className="font-semibold">Add an &ldquo;Open my dashboard&rdquo; button</span>
        </label>
        <label className="flex min-h-14 cursor-pointer items-center gap-3 py-2.5">
          <input type="checkbox" checked={grantPro} onChange={(e) => setGrantPro(e.target.checked)} className={check} />
          <span>
            <span className="block font-semibold">Give {isMulti ? "each of them" : "them"} free Pro</span>
            <span className="block text-sm text-slate-400">No end date. Anyone already paying is skipped.</span>
          </span>
        </label>
      </section>

      <ErrorNote>{error}</ErrorNote>
      <button type="button" onClick={handleSend} disabled={sending || generating || recipients.length === 0} className={primaryBtn}>
        {sending ? `Sending ${progress?.done ?? 0} of ${progress?.total ?? recipients.length}` : isMulti ? `Send to ${recipients.length} people` : "Send"}
      </button>
      <p className="text-center text-sm text-slate-400">Replies go to your email.</p>
    </FullView>
  );
}
