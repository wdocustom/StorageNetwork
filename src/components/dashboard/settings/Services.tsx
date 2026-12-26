"use client";

import { useState } from "react";
import { updateServicesConfig } from "@/app/actions/profile";
import { Card, inputCls, quietBtn, secondaryBtn } from "@/components/dashboard/ui";
import { DEFAULT_SERVICES, type ServiceOffering } from "@/config/services";
import { Field, Group, MoneyInput, SaveBar, Switch, asNumber, plain } from "./kit";
import type { ScreenProps } from "./types";

type Draft = Omit<ServiceOffering, "price"> & { price: string };

export default function Services({ profile, done }: ScreenProps) {
  const [was] = useState<Draft[]>(() => (profile.services_config ?? DEFAULT_SERVICES).map((s) => ({ ...s, price: s.price === null ? "" : plain(s.price) })));
  const [list, setList] = useState(was);
  const set = (id: string, s: Partial<Draft>) => setList(list.map((x) => (x.id === id ? { ...x, ...s } : x)));

  const save = async () => {
    if (list.some((s) => !s.built_in && !s.name.trim())) return "Give each of your own services a name.";
    const next = list.map((s) => ({ ...s, name: s.name.trim(), description: s.description.trim(), price: asNumber(s.price) }));
    const r = await updateServicesConfig(profile.id, next);
    if (!r.success) return r.error || "That didn't save. Please try again.";
    done({ services_config: next });
  };

  return (
    <>
      <p className="px-1 text-slate-300">Shown on your page. Turn off anything you don&apos;t do.</p>
      <Group>
        {list
          .filter((s) => s.built_in)
          .map((s) => (
            <div key={s.id} className="flex items-center gap-3 px-4 py-2.5">
              <Switch label={s.name} on={s.enabled} onChange={(enabled) => set(s.id, { enabled })} />
              <span className={`min-w-0 flex-1 ${s.enabled ? "" : "opacity-60"}`}>
                <span className="block font-bold text-white">{s.name}</span>
                <span className="block text-sm text-slate-400">{s.id === "tote_storage" ? "Priced as they design it" : s.description}</span>
              </span>
              {s.id !== "tote_storage" && s.enabled && <MoneyInput label={`${s.name} price`} value={s.price} onChange={(price) => set(s.id, { price })} className="w-24" />}
            </div>
          ))}
      </Group>
      {list
        .filter((s) => !s.built_in)
        .map((s) => (
          <Card key={s.id}>
            <div className="space-y-3">
              <div className="flex items-end gap-3">
                <span className="min-w-0 flex-1">
                  <Field label="Service">
                    <input value={s.name} onChange={(e) => set(s.id, { name: e.target.value })} placeholder="Garage painting" className={inputCls} />
                  </Field>
                </span>
                <MoneyInput label="Price" value={s.price} onChange={(price) => set(s.id, { price })} placeholder="0" className="w-24" />
              </div>
              <Field label="What's included">
                <input value={s.description} onChange={(e) => set(s.id, { description: e.target.value })} placeholder="Optional" className={inputCls} />
              </Field>
              <div className="flex items-center justify-between">
                <button type="button" onClick={() => setList(list.filter((x) => x.id !== s.id))} className={`${quietBtn} !text-slate-300`}>
                  Remove
                </button>
                <span className="flex items-center gap-2 text-sm text-slate-400">
                  {s.enabled ? "On your page" : "Hidden"}
                  <Switch label={`${s.name || "Service"} on your page`} on={s.enabled} onChange={(enabled) => set(s.id, { enabled })} />
                </span>
              </div>
            </div>
          </Card>
        ))}
      <button type="button" onClick={() => setList([...list, { id: crypto.randomUUID(), name: "", description: "", price: "", enabled: true, built_in: false }])} className={secondaryBtn}>
        Add your own service
      </button>
      <SaveBar changed={JSON.stringify(list) !== JSON.stringify(was)} onSave={save} />
    </>
  );
}
