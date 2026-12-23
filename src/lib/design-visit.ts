/**
 * What /design's server work reads from the address (app/design/DesignView).
 * A link with any of these is shown /design/visit; every other visit,
 * including ad clicks with only fbclid or utm_ tags, gets the pre-built page.
 */
export const DESIGN_VISIT_PARAMS = ["installer_id", "installer", "ref", "zip", "mode", "from", "source", "ref_lead", "signal_id", "ref_installer", "config"] as const;

export const needsDesignVisit = (pathname: string, params: URLSearchParams) => pathname === "/design" && DESIGN_VISIT_PARAMS.some((k) => params.has(k));
