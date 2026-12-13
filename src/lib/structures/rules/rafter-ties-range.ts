// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — the reach of IRC Table R802.5.2(1), without its counts
//
// Where the heel-joint table applies (slope, rafter spacing, ground snow,
// span, tie height), so the designer can say when a roof needs an
// engineered design. The nail counts themselves are in rafter-ties.ts,
// server-only. Client-safe.
// ═══════════════════════════════════════════════════════════════════════════

export const SLOPES = [3, 4, 5, 7, 9, 12] as const;
export const SPACINGS = [12, 16, 19.2, 24] as const;
export const SNOWS = [20, 30, 50, 70] as const;
export const SPANS_FT = [12, 24, 36] as const;
/** Table R802.5.2(2) stops at ties a third of the way up */
const MAX_TIE_HEIGHT_RATIO = 1 / 3;

export interface HeelQuery {
  /** Rise per 12 */
  pitch: number;
  /** Rafter (and tie) spacing, inches */
  spacing: number;
  groundSnowPsf: number;
  /** Roof span between the bearing walls, inches */
  span: number;
  /** Table R802.5.2(2): tie height / ridge height above the wall top; 0 = at the plates */
  tieHeightRatio?: number;
}

/** Inside the table: not flatter than 3/12, spacing up to 24", up to 70 psf and 36 ft, ties up to 1/3. */
export function heelInTable(q: HeelQuery): boolean {
  return (
    q.pitch >= SLOPES[0] - 1e-9 &&
    q.spacing <= SPACINGS[SPACINGS.length - 1] + 1e-9 &&
    q.groundSnowPsf <= SNOWS[SNOWS.length - 1] + 1e-9 &&
    q.span / 12 <= SPANS_FT[SPANS_FT.length - 1] + 1e-9 &&
    (q.tieHeightRatio ?? 0) <= MAX_TIE_HEIGHT_RATIO + 1e-9
  );
}
