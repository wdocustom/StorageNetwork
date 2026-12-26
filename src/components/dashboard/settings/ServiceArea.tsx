"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { countServiceArea, updateInstallerProfile } from "@/app/actions/installer";
import { addServiceZip, removeServiceZip, type ManualServiceZip } from "@/app/actions/territory";
import { Busy, Card, ErrorNote, inputCls, secondaryBtn } from "@/components/dashboard/ui";
import { POSTAL_INPUT_MAX_LENGTH, isValidPostalCode, parsePostalCode, sanitizePostalInput } from "@/lib/geo/postal";
import { Field, SaveBar } from "./kit";
import type { ScreenProps } from "./types";

export default function ServiceArea({
  profile,
  done,
  patch,
  extra,
  setExtra,
  outdated,
  setOutdated,
}: ScreenProps & {
  extra: ManualServiceZip[];
  setExtra: (zips: ManualServiceZip[]) => void;
  /** Their area was made before the distance set it, so the two don't match */
  outdated: boolean;
  setOutdated: (v: boolean) => void;
}) {
  const [zip, setZip] = useState(profile.service_zip ?? "");
  const [miles, setMiles] = useState(profile.service_radius_miles ?? 25);
  const [newZip, setNewZip] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const count = profile.service_zips?.length ?? 0;
  const home = parsePostalCode(zip)?.key ?? zip;
  const changed = home !== (profile.service_zip ?? "") || miles !== (profile.service_radius_miles ?? 25);
  const [covers, setCovers] = useState<{ key: string; n: number } | null>(null);
  const previewing = (changed || outdated) && isValidPostalCode(zip);
  const previewKey = `${home}|${miles}`;

  // Extras stay when only the distance changes, so they count too
  useEffect(() => {
    if (!previewing) return;
    const t = setTimeout(async () => {
      const n = await countServiceArea(home, miles).catch(() => null);
      if (n !== null) setCovers({ key: previewKey, n });
    }, 250);
    return () => clearTimeout(t);
  }, [previewing, previewKey, home, miles]);

  const fees = profile.delivery_fee_config;
  const feeReach = fees?.enabled ? Math.max(0, ...(fees.tiers ?? []).filter((t) => t.enabled).map((t) => t.max_miles)) : 0;

  const save = async () => {
    if (!isValidPostalCode(zip)) return "Enter the ZIP or postal code you work from.";
    const r = await updateInstallerProfile({ installer_id: profile.id, service_zip: zip, service_radius_miles: miles });
    if (!r.success) return r.error || "That didn't save. Please try again.";
    setExtra(extra.filter((e) => r.extras?.includes(e.zip)));
    setOutdated(false);
    done({ service_zip: home, service_radius_miles: miles, service_zips: r.zips }, `Saved. ${r.zips_covered.toLocaleString()} ZIP codes covered`);
  };

  const add = async () => {
    if (!isValidPostalCode(newZip)) return setError("Enter a full ZIP or postal code.");
    setBusy("add");
    setError(null);
    const r = await addServiceZip(profile.id, newZip).catch(() => null);
    setBusy(null);
    if (!r?.success || !r.zip) return setError(r?.error || "Couldn't add that one. Please try again.");
    setExtra([{ zip: r.zip, assigned_at: new Date().toISOString() }, ...extra]);
    patch({ service_zips: [...(profile.service_zips ?? []), r.zip] });
    setNewZip("");
  };

  const remove = async (z: string) => {
    setBusy(z);
    setError(null);
    const r = await removeServiceZip(profile.id, z).catch(() => null);
    setBusy(null);
    if (!r?.success) return setError(r?.error || "Couldn't remove that one. Please try again.");
    setExtra(extra.filter((e) => e.zip !== z));
    patch({ service_zips: (profile.service_zips ?? []).filter((e) => e !== z) });
  };

  return (
    <>
      <div className="space-y-3">
        <Card>
          <div className="space-y-5">
            <Field label="Your home ZIP or postal code">
              <input value={zip} onChange={(e) => setZip(sanitizePostalInput(e.target.value))} maxLength={POSTAL_INPUT_MAX_LENGTH} autoComplete="postal-code" className={`${inputCls} max-w-[10rem] text-lg font-bold`} />
            </Field>
            <label className="block">
              <span className="flex items-baseline justify-between">
                <span className="font-semibold text-slate-200">How far you&apos;ll go</span>
                <span className="text-xl font-extrabold text-white">{miles} miles</span>
              </span>
              <input type="range" min={5} max={85} step={5} value={miles} onChange={(e) => setMiles(Number(e.target.value))} aria-valuetext={`${miles} miles`} className="mt-1 h-11 w-full accent-yellow-400" />
              <span className="flex justify-between text-sm text-slate-400" aria-hidden>
                <span>5</span>
                <span>85</span>
              </span>
            </label>
          </div>
        </Card>
        <div className="space-y-2 px-1 text-slate-300" aria-live="polite">
          {count > 0 && (
            <p>
              Customers in <strong className="text-white">{count.toLocaleString()} ZIP codes</strong> can book you right now.
            </p>
          )}
          {previewing && covers?.key === previewKey && (
            <p>
              Save to cover {covers.n === 1 ? "just your own ZIP code" : <>all <strong className="text-white">{covers.n.toLocaleString()} ZIP codes</strong></>} within {miles} miles.
            </p>
          )}
          {feeReach > 0 && feeReach < miles && <p className="text-yellow-300">Your delivery fees stop at {feeReach} miles. Jobs farther out won&apos;t have one until you add a distance under Delivery.</p>}
        </div>
      </div>

      {profile.service_zip && (
        <Card title="Extra ZIP codes">
          <p className="text-slate-300">For a customer past your distance. It has to be within your farthest delivery fee.</p>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <input value={newZip} onChange={(e) => setNewZip(sanitizePostalInput(e.target.value))} maxLength={POSTAL_INPUT_MAX_LENGTH} placeholder="ZIP code" aria-label="ZIP code to add" className={inputCls} />
            <button type="submit" disabled={!!busy || !newZip} className={`${secondaryBtn} !w-24 shrink-0`}>
              <Busy on={busy === "add"}>Add</Busy>
            </button>
          </form>
          <div className="mt-3 empty:hidden">
            <ErrorNote>{error}</ErrorNote>
          </div>
          {extra.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {extra.map((e) => (
                <li key={e.zip} className="flex items-center rounded-xl bg-slate-800 pl-3.5 font-semibold text-white">
                  {e.zip}
                  <button type="button" onClick={() => remove(e.zip)} disabled={!!busy} aria-label={`Remove ${e.zip}`} className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-400 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400">
                    <Busy on={busy === e.zip}>
                      <X className="h-4 w-4" aria-hidden />
                    </Busy>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      <SaveBar changed={changed} offer={outdated} onSave={save} />
    </>
  );
}
