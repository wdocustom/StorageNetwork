"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { adminFillBlanks, adminFillFromWebsite } from "@/app/actions/admin-tote-businesses";
import { FILLED_FIELDS } from "@/lib/pack-prefilled";
import { smallBtn } from "@/components/admin/ui";
import { inputCls } from "@/components/dashboard/ui";

const INPUT: Record<string, { key: string; hint: string }> = {
  contact_phone: { key: "phone", hint: "Phone" },
  home_zip: { key: "zip", hint: "Home ZIP code" },
  legal_name: { key: "legalName", hint: "Legal name (LLC, Inc)" },
  instagram_url: { key: "instagram", hint: "Instagram @handle" },
  facebook_url: { key: "facebook", hint: "Facebook page link" },
  google_url: { key: "google", hint: "Google profile link" },
  website_url: { key: "website", hint: "Website" },
  tagline: { key: "tagline", hint: "Tagline" },
};

/** Help a business set up: fill in only what's still blank */
export default function FillBlanks({ businessId, blanks, website }: { businessId: string; blanks: string[]; website: string | null }) {
  const router = useRouter();
  const [f, setF] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"site" | "form" | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (which: "site" | "form") => {
    setBusy(which);
    setNote(null);
    const r = await (which === "site" ? adminFillFromWebsite(businessId) : adminFillBlanks(businessId, f)).catch(() => ({ ok: false as const, error: "That didn't go through. Try again." }));
    setBusy(null);
    if (!r.ok) return setNote({ ok: false, text: r.error });
    setNote({ ok: true, text: r.filled.length ? `Filled in: ${r.filled.map((k) => FILLED_FIELDS[k]?.label ?? k).join(", ")}` : "Nothing new to fill in." });
    if (r.filled.length) router.refresh();
  };
  const [typing, setTyping] = useState(false);
  const button = `${smallBtn} w-full`;
  if (!website && blanks.length === 0) return <p className="text-slate-300">Nothing left to fill in for them.</p>;
  return (
    <div>
      <p className="text-slate-400">Only fills in blanks. Anything the owner set stays as it is, and they see what we added.</p>
      {website && (
        <button type="button" onClick={() => run("site")} disabled={!!busy} className={`mt-3 ${button}`}>
          {busy === "site" ? "Reading their website" : "Fill in from their website"}
        </button>
      )}
      {blanks.length > 0 && !typing && (
        <button type="button" onClick={() => setTyping(true)} className={`mt-2 ${button}`}>
          Type in what&apos;s missing
        </button>
      )}
      {blanks.length > 0 && typing && (
        <form
          className="mt-3 grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run("form");
          }}
        >
          {blanks.map((b) => (
            <input
              key={b}
              aria-label={INPUT[b].hint}
              placeholder={INPUT[b].hint}
              value={f[INPUT[b].key] ?? ""}
              onChange={(e) => setF((x) => ({ ...x, [INPUT[b].key]: e.target.value }))}
              className={inputCls}
            />
          ))}
          <button type="submit" disabled={!!busy} className={button}>
            {busy === "form" ? "Saving" : "Save these"}
          </button>
        </form>
      )}
      {note && <p className={`mt-2 text-sm ${note.ok ? "text-emerald-300" : "text-red-400"}`} role="status">{note.text}</p>}
    </div>
  );
}
