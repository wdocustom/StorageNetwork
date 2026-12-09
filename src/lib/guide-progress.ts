// ═══════════════════════════════════════════════════════════════════════════
// BUILD GUIDES — where a builder is, kept on the device
//
// Shared by the shed/coop guide and the custom builder's guide: the step
// open last and the steps ticked off, read back safely, and deep links to
// a step by id or number.
// ═══════════════════════════════════════════════════════════════════════════

export interface GuideProgress {
  /** The step open last */
  step: number;
  /** Steps ticked off as done, by id */
  done: string[];
}

/** Read saved progress, ignoring anything malformed or out of range */
export function readProgress(raw: string | null, steps: readonly { id: string }[]): GuideProgress {
  const empty = { step: 0, done: [] };
  if (!raw) return empty;
  try {
    const p = JSON.parse(raw) as Partial<GuideProgress>;
    const ids = new Set(steps.map((s) => s.id));
    const step = typeof p.step === "number" && Number.isInteger(p.step) && p.step >= 0 && p.step < steps.length ? p.step : 0;
    const done = Array.isArray(p.done) ? p.done.filter((d): d is string => typeof d === "string" && ids.has(d)) : [];
    return { step, done };
  } catch {
    return empty;
  }
}

/** The step a deep link names (?step=wall-front or ?step=3, 1-based), or null */
export function stepFromParam(param: string | null, steps: readonly { id: string }[]): number | null {
  if (!param) return null;
  const byId = steps.findIndex((s) => s.id === param);
  if (byId >= 0) return byId;
  const n = Number(param);
  return Number.isInteger(n) && n >= 1 && n <= steps.length ? n - 1 : null;
}
