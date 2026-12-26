"use client";

import { useState } from "react";
import { updateProfile } from "@/app/actions/profile";
import { Card, inputCls } from "@/components/dashboard/ui";
import { Field, SaveBar } from "./kit";
import type { ScreenProps } from "./types";

const KEYS = ["business_name", "trade_name", "first_name", "last_name", "phone", "address_line1", "city", "state"] as const;
type Values = Record<(typeof KEYS)[number], string>;

export default function BusinessDetails({ profile, done }: ScreenProps) {
  const [was] = useState(() => Object.fromEntries(KEYS.map((k) => [k, profile[k] ?? ""])) as Values);
  const [v, setV] = useState(was);
  const changed = KEYS.filter((k) => v[k].trim() !== was[k]);
  const box = (k: keyof Values, more: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} className={inputCls} {...more} />
  );
  const canada = profile.country === "CA";

  const save = async () => {
    if (!v.city.trim() || !v.state.trim()) return `Add your city and ${canada ? "province" : "state"} so customers can find you.`;
    const next = Object.fromEntries(changed.map((k) => [k, v[k].trim()]));
    // "" clears a detail; leaving it out would keep the old one
    const r = await updateProfile({ user_id: profile.id, ...next });
    if (!r.success) return r.error || "That didn't save. Please try again.";
    done(Object.fromEntries(Object.entries(next).map(([k, x]) => [k, x || null])));
  };

  return (
    <>
      <Card title="Your business">
        <div className="space-y-4">
          <Field label="Business name">{box("business_name", { autoComplete: "organization" })}</Field>
          <Field label="Trade name" hint="Only if customers know you by a different name.">
            {box("trade_name", { placeholder: "Optional" })}
          </Field>
          <Field label="Phone" hint="Customers call and text this number.">
            {box("phone", { type: "tel", autoComplete: "tel" })}
          </Field>
        </div>
      </Card>
      <Card title="Where you are">
        <div className="space-y-4">
          <Field label="Street address" hint="Used to work out how far away each job is.">
            {box("address_line1", { autoComplete: "street-address" })}
          </Field>
          <div className="grid grid-cols-[1fr_7rem] gap-3">
            <Field label="City">{box("city", { autoComplete: "address-level2" })}</Field>
            <Field label={canada ? "Province" : "State"}>{box("state", { autoComplete: "address-level1" })}</Field>
          </div>
        </div>
      </Card>
      <Card title="You">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="First name">{box("first_name", { autoComplete: "given-name" })}</Field>
            <Field label="Last name">{box("last_name", { autoComplete: "family-name" })}</Field>
          </div>
          <div>
            <p className="font-semibold text-slate-200">Email</p>
            <p className="break-words text-slate-400">{profile.email}</p>
          </div>
        </div>
      </Card>
      <SaveBar changed={changed.length > 0} onSave={save} />
    </>
  );
}
