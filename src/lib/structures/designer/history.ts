// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — designer undo / redo
//
// A plain past / present / future stack. A drag on a slider sends many
// commits with the same gesture key; they fold into one undo step, so undo
// goes back to where the drag began, not one pixel.
//
// Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

export const HISTORY_LIMIT = 100;

export interface History<T> {
  past: T[];
  present: T;
  future: T[];
  /** Gesture of the last commit, while it may still be folded into */
  gesture: string | null;
}

export const startHistory = <T>(present: T): History<T> => ({ past: [], present, future: [], gesture: null });

/** Record a new state. Same value: nothing changes. Same gesture as the last commit: replaces it. */
export function commit<T>(h: History<T>, next: T, gesture?: string): History<T> {
  if (next === h.present) return h;
  if (gesture && gesture === h.gesture) return { ...h, present: next, future: [] };
  const past = [...h.past, h.present].slice(-HISTORY_LIMIT);
  return { past, present: next, future: [], gesture: gesture ?? null };
}

export function undo<T>(h: History<T>): History<T> {
  if (h.past.length === 0) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future], gesture: null };
}

export function redo<T>(h: History<T>): History<T> {
  if (h.future.length === 0) return h;
  return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1), gesture: null };
}

/** Start over from a state (a loaded design): nothing to undo */
export const resetHistory = <T>(present: T): History<T> => startHistory(present);
