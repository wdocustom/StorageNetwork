// ═══════════════════════════════════════════════════════════════════════════
// Real finished racks, shown in the offer at the top of /plans.
//
// Only real photos of racks built from these plans: never stock images.
// Put the files in public/plans/racks/ and list them here (2–3 is plenty).
// While the list is empty, the offer shows no photo strip at all.
// ═══════════════════════════════════════════════════════════════════════════

export interface RackPhoto {
  /** Path under public/, e.g. "/plans/racks/garage-4x5.jpg" */
  src: string;
  /** What's in the photo, e.g. "A 4-wide rolling rack of 27-gallon totes in a garage" */
  alt: string;
  width: number;
  height: number;
}

export const RACK_PHOTOS: RackPhoto[] = [];
