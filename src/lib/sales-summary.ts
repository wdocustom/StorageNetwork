// The Sales page's sums, and the spreadsheet for taxes.

import { roundMoney } from "@/utils/mathHelpers";
import type { Sale } from "@/lib/server/sales";

export type Period = "month" | "year" | "all";

/** `today` is "YYYY-MM-DD". */
export const inPeriod = (sales: Sale[], period: Period, today: string): Sale[] =>
  period === "all" ? sales : sales.filter((s) => s.paidOn.startsWith(today.slice(0, period === "month" ? 7 : 4)));

const KEYS = ["sales", "tax", "tip", "fee", "partner", "materials", "kept"] as const;
export type Totals = Record<(typeof KEYS)[number], number>;

export function totals(sales: Sale[]): Totals {
  const t = Object.fromEntries(KEYS.map((k) => [k, 0])) as Totals;
  for (const s of sales) for (const k of KEYS) t[k] = roundMoney(t[k] + s[k]);
  return t;
}

/** Newest first; months with nothing sold in between show as 0. At most 12. */
export function byMonth(sales: Sale[]): { month: string; sales: number }[] {
  if (sales.length === 0) return [];
  const sums = new Map<string, number>();
  for (const s of sales) sums.set(s.paidOn.slice(0, 7), roundMoney((sums.get(s.paidOn.slice(0, 7)) ?? 0) + s.sales));
  const months = [...sums.keys()].sort();
  const out: { month: string; sales: number }[] = [];
  let [y, m] = months[months.length - 1].split("-").map(Number);
  for (let i = 0; i < 12; i++) {
    const month = `${y}-${String(m).padStart(2, "0")}`;
    if (month < months[0]) break;
    out.push({ month, sales: sums.get(month) ?? 0 });
    if (--m === 0) [y, m] = [y - 1, 12];
  }
  return out;
}

/** The rack sizes sold most, most first. */
export function topRacks(sales: Sale[], n = 3): { size: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const s of sales) for (const r of s.racks) counts.set(r, (counts.get(r) ?? 0) + 1);
  return [...counts].map(([size, count]) => ({ size, count })).sort((a, b) => b.count - a.count).slice(0, n);
}

const cell = (v: string | number) => {
  if (typeof v === "number") return v.toFixed(2);
  // A name starting with = + - @ would run as a formula in a spreadsheet
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${safe.replace(/"/g, '""')}"`;
};

export function salesCsv(sales: Sale[]): string {
  const head = ["Date paid", "Customer", "Address", "Sales (after discounts)", "Sales tax collected", "Tip", "Platform fee", "Referral partner", "Materials (estimate)", "Kept (estimate)"];
  const rows = [...sales].reverse().map((s) => [s.paidOn, s.name, s.place ?? "", s.sales, s.tax, s.tip, s.fee, s.partner, s.materials, s.kept]);
  return [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
