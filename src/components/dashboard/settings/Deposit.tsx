"use client";

import { useState } from "react";
import { saveDeposit } from "@/app/actions/settings";
import { checkDeposit } from "@/lib/settings-rules";
import { Choices } from "@/components/dashboard/marketing/ui";
import { Card } from "@/components/dashboard/ui";
import { useCurrency } from "@/components/currency/CurrencyContext";
import { Field, MoneyInput, SaveBar, asNumber, plain } from "./kit";
import type { ScreenProps } from "./types";

const KINDS = [
  ["percentage", "A percentage"],
  ["flat", "A set amount"],
] as const;

export default function Deposit({ profile, done }: ScreenProps) {
  const { symbol } = useCurrency();
  const was = profile.deposit_config ?? { type: "percentage" as const, value: 15 };
  const [type, setType] = useState(was.type);
  const [value, setValue] = useState(plain(was.value));
  const amount = asNumber(value);
  const job = 600;
  const due = amount === null ? null : type === "flat" ? amount : (job * amount) / 100;

  const save = async () => {
    const input = { type, value: amount ?? NaN };
    const problem = checkDeposit(input);
    if (problem) return problem;
    const r = await saveDeposit(input);
    if (!r.ok) return r.error;
    done({ deposit_config: input });
  };

  return (
    <>
      <Card>
        <p className="mb-4 text-slate-300">What customers pay to book you. The rest is due when the job&apos;s done.</p>
        <Choices
          label="Kind of deposit"
          value={type}
          options={KINDS}
          onChange={(t) => {
            setType(t);
            setValue(t === was.type ? plain(was.value) : t === "percentage" ? "15" : "100");
          }}
        />
        <div className="mt-4">
          <Field label={type === "percentage" ? "Percent of the total" : "Amount"} hint={type === "percentage" ? "15% is the least you can ask for." : undefined}>
            <MoneyInput label="Deposit" value={value} onChange={setValue} suffix={type === "percentage" ? "%" : undefined} />
          </Field>
        </div>
        {due !== null && (
          <p className="mt-4 rounded-xl bg-slate-950 px-3.5 py-3 text-slate-300">
            On a {symbol}
            {job} job, that&apos;s{" "}
            <strong className="text-white">
              {symbol}
              {plain(due)}
            </strong>{" "}
            up front.
          </p>
        )}
      </Card>
      <SaveBar changed={type !== was.type || amount !== was.value} onSave={save} />
    </>
  );
}
