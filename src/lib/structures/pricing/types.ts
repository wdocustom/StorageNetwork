// Shared types for structure takeoff and pricing. Client-safe.

/** One store item at one price, as sold */
export interface PriceItem {
  /** Takeoff key: "2x4-12", "osb-7/16", "nail-16d-common"… */
  key: string;
  /** Product name as the store lists it */
  name: string;
  /** Dollars for one unit as sold */
  price: number;
  /** "each", "sheet", "bundle", "box", "roll", "tube" */
  unit: string;
  url?: string;
  sku?: string;
  /** "store": checked at the store; "listing": a homedepot.com listing seen in search */
  checked: "store" | "listing";
  /** Not exactly the item asked for (a different grade, finish or tone) */
  offSpec?: boolean;
}

/** Where a set of prices came from */
export interface PriceSource {
  store: "Home Depot";
  zip: string;
  /** ISO date the prices were collected */
  date: string;
  /** "baseline": the checked-in price list; "search": looked up for this ZIP with Gemini and Google Search */
  how: "baseline" | "search";
}

export type TakeoffGroup = "site" | "foundation" | "floor" | "walls" | "roof" | "loft" | "siding" | "trim" | "doors" | "ramp" | "coop" | "run" | "fasteners";

export interface TakeoffLine {
  /** Price key, or "midco:<opening id>" for doors and windows bought from MIDCO */
  key: string;
  group: TakeoffGroup;
  label: string;
  qty: number;
  /** Singular: "board", "sheet", "bundle", "box", "roll", "piece", "strap" */
  unit: string;
  /** What it's for, or how the count was reached */
  detail: string;
  /** False when the store price can't apply (MIDCO units, a box count we don't know) */
  priceable: boolean;
}
