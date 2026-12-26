"use client";

// The account screens that are one short form each.

import { useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import { closeAccount } from "@/app/actions/settings";
import { Busy, Card, ErrorNote, inputCls, quietBtn, secondaryBtn } from "@/components/dashboard/ui";
import { Field, SaveBar } from "./kit";
import type { ScreenProps } from "./types";

export function Password({ profile, done }: ScreenProps) {
  const [value, setValue] = useState("");
  const [shown, setShown] = useState(false);

  const save = async () => {
    if (value.length < 6) return "Use at least 6 characters.";
    const { error } = await getSupabaseBrowserClient().auth.updateUser({ password: value });
    if (error) return error.message;
    done({}, "Password changed");
  };

  return (
    <form
      onSubmit={(e) => e.preventDefault()}
      className="space-y-3"
    >
      <Card>
        {/* Lets a password manager know whose password this is */}
        <input type="text" name="username" autoComplete="username" value={profile.email} readOnly hidden />
        <Field label="New password" hint="At least 6 characters.">
          <input type={shown ? "text" : "password"} value={value} onChange={(e) => setValue(e.target.value)} autoComplete="new-password" autoCapitalize="none" className={inputCls} />
        </Field>
        <button type="button" onClick={() => setShown(!shown)} className={quietBtn}>
          {shown ? "Hide password" : "Show password"}
        </button>
      </Card>
      <SaveBar changed={value !== ""} onSave={save} label="Change password" />
    </form>
  );
}

export function CloseAccount({ onKeep, onPlan }: { onKeep: () => void; onPlan: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Card title="Close your account?">
      <ul className="list-disc space-y-1 pl-5 text-slate-300">
        <li>Your page comes down and customers can&apos;t find or book you.</li>
        <li>You&apos;re signed out. Your jobs and prices are kept.</li>
        <li>To reopen it later, contact support.</li>
      </ul>
      <p className="mt-3 text-slate-300">
        Paying for a plan? Closing doesn&apos;t cancel it.{" "}
        <button type="button" onClick={onPlan} className={quietBtn}>
          Cancel it first
        </button>
      </p>
      <div className="mt-4 space-y-2">
        <ErrorNote>{error}</ErrorNote>
        <button
          type="button"
          disabled={busy}
          className={`${secondaryBtn} !bg-red-500/20 !text-red-200 hover:!bg-red-500/30`}
          onClick={async () => {
            setBusy(true);
            setError(null);
            const r = await closeAccount().catch(() => null);
            if (!r?.ok) {
              setBusy(false);
              return setError(r?.error || "That didn't work. Please try again.");
            }
            await getSupabaseBrowserClient().auth.signOut();
            window.location.href = "/";
          }}
        >
          <Busy on={busy}>Close my account</Busy>
        </button>
        <button type="button" onClick={onKeep} className={secondaryBtn}>
          Keep it open
        </button>
      </div>
    </Card>
  );
}
