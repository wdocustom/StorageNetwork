"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, Loader2, Send, Share, X } from "lucide-react";
import { Busy, Card, primaryBtn, secondaryBtn } from "@/components/dashboard/ui";
import { usePushNotifications } from "@/hooks/usePushNotifications";

// What a notification is sent for — kept in one place for both surfaces.
const EVENTS = "new bookings, payments, customers opening your quotes, quote requests and tomorrow's installs";
// Tote rental businesses (the rentals dashboard)
const RENTAL_EVENTS = "new bookings, move details, totes ready for pickup, reviews and messages";

/** Settings, Notifications: the on/off switch for this device, plus a test send. */
export function PushSettingsCard({ app }: { app?: "rentals" } = {}) {
  const { state, busy, enable, disable, test } = usePushNotifications(app);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  if (state === "loading") return null;

  const turnOn = async () => {
    setNote(null);
    const r = await enable();
    setNote(
      r.ok
        ? r.testSent
          ? { ok: true, text: "Done. A test notification is on its way." }
          : { ok: false, text: "Turned on, but the test notification couldn't be sent. Tap Send a test to try again." }
        : { ok: false, text: r.error },
    );
  };
  const sendTest = async () => {
    setNote(null);
    setTesting(true);
    const error = await test();
    setTesting(false);
    setNote(error ? { ok: false, text: error } : { ok: true, text: "Sent. Check your notifications." });
  };

  return (
    <Card>
      <p className="mb-4 text-slate-300">Get a notification on this device for {app === "rentals" ? RENTAL_EVENTS : EVENTS}.</p>
      {state === "on" ? (
        <div className="space-y-2">
          <button type="button" onClick={sendTest} disabled={testing} className={secondaryBtn}>
            <Busy on={testing}>Send a test</Busy>
          </button>
          <button type="button" onClick={disable} disabled={busy} className={secondaryBtn}>
            <Busy on={busy}>Turn off on this device</Busy>
          </button>
        </div>
      ) : state === "off" ? (
        <button type="button" onClick={turnOn} disabled={busy} className={primaryBtn}>
          <Busy on={busy}>Turn on notifications</Busy>
        </button>
      ) : (
        <StateHint state={state} />
      )}
      {note && (
        <p role="status" className={`mt-3 font-medium ${note.ok ? "text-emerald-400" : "text-yellow-400"}`}>
          {note.text}
        </p>
      )}
    </Card>
  );
}

const DISMISS_KEY = "sn-push-prompt-dismissed";
const dismissKey = (app?: "rentals") => (app ? `${DISMISS_KEY}-${app}` : DISMISS_KEY);

function retire(app?: "rentals") {
  try {
    localStorage.setItem(dismissKey(app), "1");
  } catch {
    // private mode — it just shows again next time
  }
}

/**
 * Today: a nudge (same card as the coaching nudge) to turn notifications on.
 * Retired for good on this device once turned on from here or closed with X.
 */
export function PushPrompt({ app }: { app?: "rentals" } = {}) {
  const { state, busy, enable } = usePushNotifications(app);
  const [dismissed, setDismissed] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(dismissKey(app)) === "1");
    } catch {
      setDismissed(false);
    }
  }, [app]);

  if (dismissed || (state !== "off" && state !== "needs-install")) return null;

  const close = () => {
    setDismissed(true);
    retire(app);
  };
  const turnOn = async () => {
    setError(null);
    const r = await enable();
    if (!r.ok) {
      // Keep the card up and say why, so the installer can fix it.
      setError(r.error);
      return;
    }
    retire(app);
    setDismissed(true);
  };

  return (
    <div className="rounded-2xl border border-slate-700/60 bg-gradient-to-r from-slate-900 via-slate-900 to-slate-800/50 p-4">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-yellow-400/10 text-yellow-400">
          <Bell className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-bold text-white">Never miss a booking</p>
            <button
              onClick={close}
              aria-label="No thanks"
              title="No thanks"
              className="shrink-0 rounded-lg p-1 text-slate-500 transition-colors hover:bg-slate-800 hover:text-stone-400"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {state === "needs-install" ? (
            <p className="mt-0.5 text-sm leading-relaxed text-stone-400">
              On iPhone, tap <Share className="inline h-3 w-3" /> Share → <span className="font-semibold">Add to Home Screen</span>,
              open the app from there, then turn on notifications in Settings.
            </p>
          ) : (
            <>
              <p className="mt-0.5 text-sm leading-relaxed text-stone-400">
                {app === "rentals"
                  ? "Get a notification the moment a customer books, adds their move details or is ready for pickup."
                  : "Get a notification the moment a customer books, pays or opens your quote."}
              </p>
              <button
                onClick={turnOn}
                disabled={busy}
                className="mt-2.5 inline-flex items-center gap-1 rounded-lg bg-yellow-400 px-3.5 py-1.5 text-xs font-bold text-gray-950 transition-colors hover:bg-yellow-300 disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bell className="h-3.5 w-3.5" />}
                Turn on notifications
              </button>
              {error && <p className="mt-2 text-xs text-amber-400">{error}</p>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function StateHint({ state }: { state: string }) {
  const text =
    state === "needs-install"
      ? "On iPhone, add the app to your Home Screen (tap Share, then Add to Home Screen), open it from there, then come back here."
      : state === "denied"
        ? "Notifications are blocked for this site. Allow them in your browser's site settings, then reload."
        : state === "not-configured"
          ? "Notifications aren't set up on the app yet."
          : "This browser doesn't support notifications.";
  return <p className="text-slate-300">{text}</p>;
}
