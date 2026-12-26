import zipcodes from "@/lib/zipcodes";

// Who gets a lead when several installers cover the same ZIP:
//   1. Pro first
//   2. Closest, in 15-mile steps, so a mile or two doesn't decide it
//   3. Most completed jobs
//   4. Fewest leads this month
//   5. Closest to the mile

const STEP_MILES = 15;

export interface RankedInstaller {
  is_pro?: boolean | null;
  service_zip?: string | null;
  completed_jobs?: number | null;
  current_month_leads?: number | null;
}

export function compareInstallers(a: RankedInstaller, b: RankedInstaller, milesA: number, milesB: number): number {
  const step = (m: number) => (Number.isFinite(m) ? Math.floor(m / STEP_MILES) : Number.MAX_SAFE_INTEGER);
  return (
    Number(b.is_pro === true) - Number(a.is_pro === true) ||
    step(milesA) - step(milesB) ||
    (b.completed_jobs ?? 0) - (a.completed_jobs ?? 0) ||
    (a.current_month_leads ?? 0) - (b.current_month_leads ?? 0) ||
    (milesA === milesB ? 0 : milesA - milesB)
  );
}

/** The installers covering `zip`, best match first. No home ZIP counts as farthest. */
export function rankInstallers<T extends RankedInstaller>(rows: T[], zip: string): T[] {
  return rows
    .map((row) => ({ row, miles: (row.service_zip ? zipcodes.distance(row.service_zip, zip) : null) ?? Infinity }))
    .sort((a, b) => compareInstallers(a.row, b.row, a.miles, b.miles))
    .map((r) => r.row);
}
