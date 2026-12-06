"use client";

// Settings → Notifications: turn notifications on for this device, and pick
// which tote rental notifications to get (saved for every device).

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { getMyTotePushMuted, setMyTotePushOn } from "@/app/actions/tote-business";
import { TOTE_PUSH_KINDS, type TotePushKind } from "@/lib/tote-push";
import { Switch } from "./ReviewsPanel";

const HINT: Record<string, string> = {
  "needs-install": "On iPhone: tap Share, then Add to Home Screen. Open the app from there and turn this on.",
  denied: "Notifications are blocked for this site. Allow them in your browser's site settings, then reload.",
  "not-configured": "Notifications aren't set up on the app yet.",
  unsupported: "This browser can't show notifications.",
};

export default function NotificationsCard() {
  const { state, busy, enable, disable, test } = usePushNotifications("rentals");
  const [muted, setMuted] = useState<TotePushKind[] | null>(null);
  const [saving, setSaving] = useState<TotePushKind | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    getMyTotePushMuted()
      .then(setMuted)
      .catch(() => setMuted([]));
  }, []);

  const toggleDevice = async () => {
    setNote(null);
    if (state === "on") return disable();
    const r = await enable();
    if (!r.ok) setNote({ ok: false, text: r.error });
    else if (!r.testSent) setNote({ ok: false, text: "Turned on, but the test notification didn't arrive. Tap Send a test." });
  };
  const sendTest = async () => {
    setNote(null);
    const error = await test();
    setNote(error ? { ok: false, text: error } : { ok: true, text: "Sent. Check your notifications." });
  };
  const toggleKind = async (kind: TotePushKind, on: boolean) => {
    if (!muted) return;
    setSaving(kind);
    setNote(null);
    const before = muted;
    setMuted(on ? muted.filter((k) => k !== kind) : [...muted, kind]);
    const r = await setMyTotePushOn(kind, on).catch(() => ({ ok: false as const, error: "Couldn't save. Please try again." }));
    setSaving(null);
    if (r.ok) setMuted(r.muted);
    else {
      setMuted(before);
      setNote({ ok: false, text: r.error });
    }
  };

  const deviceOn = state === "on";

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60">
      <div className="flex items-center justify-between gap-4 p-4">
        <div className="min-w-0">
          <p className="font-bold text-white">On this device</p>
          <p className="text-sm text-slate-400">
            {deviceOn ? (
              <>
                On.{" "}
                <button type="button" onClick={sendTest} className="font-semibold text-slate-200 underline underline-offset-4 hover:text-white">
                  Send a test
                </button>
              </>
            ) : (
              "Get a notification the moment something happens."
            )}
          </p>
        </div>
        {state === "loading" ? (
          <Loader2 className="h-5 w-5 animate-spin text-slate-500" />
        ) : state === "on" || state === "off" ? (
          <Switch on={deviceOn} onClick={toggleDevice} busy={busy} label="Notifications on this device" />
        ) : null}
      </div>
      {HINT[state] && <p className="mx-4 mb-4 rounded-lg bg-slate-800 px-3 py-2.5 text-sm text-slate-300">{HINT[state]}</p>}

      <ul className="border-t border-slate-800" aria-label="Notify me about">
        {TOTE_PUSH_KINDS.map(({ kind, label, hint }) => {
          const on = !!muted && !muted.includes(kind);
          return (
            <li key={kind} className="flex items-center justify-between gap-4 border-b border-slate-800/70 px-4 py-3 last:border-b-0">
              <div className="min-w-0">
                <p className="font-semibold text-white">{label}</p>
                <p className="text-sm text-slate-400">{hint}</p>
              </div>
              {muted ? (
                <Switch on={on} onClick={() => toggleKind(kind, !on)} busy={saving === kind} label={label} />
              ) : (
                <Loader2 className="h-5 w-5 animate-spin text-slate-500" />
              )}
            </li>
          );
        })}
      </ul>

      {note && (
        <p role="status" className={`px-4 pb-4 text-sm ${note.ok ? "text-emerald-400" : "text-amber-400"}`}>
          {note.text}
        </p>
      )}
    </div>
  );
}
