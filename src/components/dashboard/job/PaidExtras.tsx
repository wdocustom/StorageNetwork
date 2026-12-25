"use client";

// What's left once a job is paid: the customer's review, and the QR labels
// for the racks they bought.

import { useCallback, useEffect, useState } from "react";
import InstallerReviewReply from "@/components/dashboard/InstallerReviewReply";
import { createRacksForJob, emailRackLink, ensureRacksForJob, type InventoryRack } from "@/app/actions/tote-inventory";
import { generateReviewToken, requestReview } from "@/app/actions/reviews";
import type { QuoteUnit } from "@/lib/buildEngine.types";
import { isInventoryRackUnit } from "@/utils/rackInventory";
import { Busy, Card, CopyButton, ErrorNote, primaryBtn, quietBtn, secondaryBtn, shareLink } from "@/components/dashboard/ui";

interface PaidJob {
  leadId: string;
  customerName: string;
  customerEmail: string | null;
}

export function ReviewCard({ leadId, customerName, customerEmail, token, submitted }: PaidJob & { token: string | null; submitted: boolean }) {
  const first = customerName.split(" ")[0] || "your customer";
  const [asked, setAsked] = useState(!!token);
  const [busy, setBusy] = useState<"email" | "link" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (submitted) {
    return (
      <Card title={`${first}'s review`}>
        <InstallerReviewReply leadId={leadId} />
      </Card>
    );
  }

  async function run(kind: "email" | "link", work: () => Promise<string | null>) {
    setBusy(kind);
    setError(null);
    setMessage(null);
    try {
      const said = await work();
      if (said) {
        setAsked(true);
        setMessage(said);
      }
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Couldn't reach the server. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  const email = () =>
    run("email", async () => {
      const r = await requestReview({ leadId });
      if (!r.success) throw new Error(r.error || "The email didn't send. Please try again.");
      return `Emailed to ${customerEmail}.`;
    });
  const link = () =>
    run("link", async () => {
      const t = token ?? (await generateReviewToken(leadId));
      if (!t) throw new Error("Couldn't make the review link. Please try again.");
      const how = await shareLink(`${window.location.origin}/review/${t}`, "Leave a review");
      return how === "cancelled" ? null : how === "copied" ? "Review link copied." : "Review link sent.";
    });

  return (
    <Card title={asked ? `Waiting on ${first}'s review` : `Ask ${first} for a review`}>
      <p className="mb-3 text-slate-300">{asked ? "They have the link. A quick reminder often does it." : "Reviews show on your booking page and help win the next job."}</p>
      <div className="space-y-2.5">
        {customerEmail && (
          <button type="button" onClick={email} disabled={!!busy} className={asked ? secondaryBtn : primaryBtn}>
            <Busy on={busy === "email"}>{asked ? "Email a reminder" : "Email them a review link"}</Busy>
          </button>
        )}
        <button type="button" onClick={link} disabled={!!busy} className={customerEmail || asked ? secondaryBtn : primaryBtn}>
          <Busy on={busy === "link"}>Text or share the review link</Busy>
        </button>
      </div>
      {message && <p role="status" className="mt-3 text-sm font-medium text-emerald-400">{message}</p>}
      {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}
    </Card>
  );
}

export function RackLabels({ leadId, customerName, customerEmail, installerId, units }: PaidJob & { installerId: string | null; units: QuoteUnit[] }) {
  const first = customerName.split(" ")[0] || "your customer";
  const rackUnits = units.filter(isInventoryRackUnit);
  const [racks, setRacks] = useState<InventoryRack[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [sent, setSent] = useState<Record<string, boolean>>({});

  // Every paid job with a rack gets its labels made here, without a button
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setFailed(false);
    try {
      setRacks(await ensureRacksForJob(leadId));
    } catch (err) {
      console.error("[JobTicket] Racks load failed:", err);
      setFailed(true);
      setError("Couldn't load the labels. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [leadId]);
  useEffect(() => {
    load();
  }, [load]);

  if (racks.length === 0 && rackUnits.length === 0) return null;

  async function create() {
    if (!installerId) return;
    setBusy("create");
    setError(null);
    try {
      const r = await createRacksForJob({
        leadId,
        installerId,
        customerName,
        customerEmail: customerEmail || "",
        shelfConfigs: (rackUnits as (QuoteUnit & Record<string, unknown>)[]).map((q) => ({
          cols: (q.cols ?? q.width ?? 4) as number,
          rows: (q.rows ?? q.height ?? 3) as number,
          hasWheels: (q.hasWheels ?? q.wheels ?? false) as boolean,
          topType: (q.topType ?? q.top ?? "none") as string,
          layout: (q.layout ?? "standard") as string,
        })),
      });
      if (r.error) setError(r.racks.length > 0 ? `Only ${r.racks.length} of ${rackUnits.length} were made. Reload to make the rest.` : "Couldn't make the labels. Please try again.");
      if (r.racks.length > 0) setRacks(r.racks);
    } catch {
      setError("Couldn't reach the server. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function email(rackId: string) {
    setBusy(rackId);
    setError(null);
    try {
      const r = await emailRackLink({ rackId, customerEmail: customerEmail!, customerName });
      if (r.success) setSent((s) => ({ ...s, [rackId]: true }));
      else setError(r.error || "The email didn't send. Please try again.");
    } catch {
      setError("Couldn't reach the server. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card title="QR labels for their racks">
      <p className="mb-2 text-slate-300">{first} scans the label to see what&apos;s in every tote.</p>
      {error && <div className="mb-3"><ErrorNote>{error}</ErrorNote></div>}
      {loading ? (
        <p className="py-3 text-slate-400">Getting the labels ready…</p>
      ) : failed ? (
        // The job may well have racks already: offer a retry, never a second set
        <button type="button" onClick={load} className={secondaryBtn}>
          Try again
        </button>
      ) : racks.length === 0 ? (
        <button type="button" onClick={create} disabled={!!busy} className={secondaryBtn}>
          <Busy on={busy === "create"}>Make the labels</Busy>
        </button>
      ) : (
        <ul className="divide-y divide-slate-800">
          {racks.map((rack) => {
            const url = `${typeof window === "undefined" ? "" : window.location.origin}/rack/${rack.access_token}`;
            return (
              <li key={rack.id} className="py-2">
                <p className="font-bold text-white">
                  {rack.label} <span className="font-medium text-slate-400">{rack.cols} by {rack.rows}</span>
                </p>
                <div className="flex flex-wrap gap-x-5">
                  <a href={`${url}/qr`} target="_blank" rel="noopener noreferrer" className={`${quietBtn} flex items-center`}>
                    Print label
                  </a>
                  <a href={url} target="_blank" rel="noopener noreferrer" className={`${quietBtn} flex items-center`}>
                    Open
                  </a>
                  {customerEmail && (
                    <button type="button" onClick={() => email(rack.id)} disabled={busy === rack.id || sent[rack.id]} className={quietBtn}>
                      {sent[rack.id] ? "Emailed" : busy === rack.id ? "Sending…" : `Email ${first}`}
                    </button>
                  )}
                  <CopyButton text={url} label="Copy link" className={quietBtn} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
