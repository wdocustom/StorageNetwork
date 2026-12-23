// ═══════════════════════════════════════════════════════════════════════════
// US ZIP and Canadian postal code lookups (city, state, coordinates).
//
// The same data and answers as the `zipcodes` npm package, packed. The
// package is a 4.5 MB script that becomes ~23 MB of objects, on servers with
// 128 MB in all. Here it's ~1 MB of text, read into a few number arrays the
// first time something is looked up. index.test.ts compares every code with
// the package, which stays as a dev dependency for that and for
// scripts/build-zipcodes.mjs.
//
// ROWS holds 16 characters per code, base 64, in the package's own order:
//   3 code · 4 latitude · 4 longitude · 3 city number · 2 state number
// ═══════════════════════════════════════════════════════════════════════════

import { CITIES, ROWS, STATES } from "./data";

export interface ZipCodeInfo {
  zip: string;
  latitude: number;
  longitude: number;
  city: string;
  state: string;
  country: string;
}

const ROW = 16;
const US_CODES = 100000;
/** No coordinates in the source data (a handful of codes) */
const NONE = 0x7fffffff;

interface Table {
  count: number;
  /** Code number per row (see zipOf) */
  key: Uint32Array;
  /** Ten-thousandths of a degree */
  lat: Int32Array;
  lon: Int32Array;
  city: Uint16Array;
  state: Uint8Array;
  /** Row number + 1 per code number; 0 = no such code */
  rowOf: Uint16Array;
  cities: string[];
  states: { state: string; country: string }[];
}

let table: Table | null = null;

function load(): Table {
  if (table) return table;
  const digit = new Uint8Array(128);
  const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  for (let i = 0; i < 64; i++) digit[B64.charCodeAt(i)] = i;
  let at = 0;
  const read = (width: number) => {
    let n = 0;
    for (const end = at + width; at < end; at++) n = n * 64 + digit[ROWS.charCodeAt(at)];
    return n;
  };

  const count = ROWS.length / ROW;
  const t: Table = {
    count,
    key: new Uint32Array(count),
    lat: new Int32Array(count),
    lon: new Int32Array(count),
    city: new Uint16Array(count),
    state: new Uint8Array(count),
    rowOf: new Uint16Array(US_CODES + 26 * 260),
    cities: CITIES.split("|"),
    states: STATES.split("|").map((s) => {
      const slash = s.lastIndexOf("/");
      return { state: s.slice(0, slash), country: s.slice(slash + 1) };
    }),
  };
  for (let r = 0; r < count; r++) {
    t.key[r] = read(3);
    const lat = read(4);
    const lon = read(4);
    t.lat[r] = lat ? lat - 1 - 900000 : NONE;
    t.lon[r] = lon ? lon - 1 - 1800000 : NONE;
    t.city[r] = read(3);
    t.state[r] = read(2);
    t.rowOf[t.key[r]] = r + 1;
  }
  return (table = t);
}

function zipOf(key: number): string {
  if (key < US_CODES) return String(key).padStart(5, "0");
  const n = key - US_CODES;
  return String.fromCharCode(65 + Math.floor(n / 260)) + Math.floor((n % 260) / 26) + String.fromCharCode(65 + (n % 26));
}

/** Row number for a code, or -1. Canadian codes match on their first three characters. */
function rowFor(t: Table, zip: unknown): number {
  const s = String(zip);
  if (/^\d{5}$/.test(s)) return t.rowOf[Number(s)] - 1;
  if (typeof zip === "string" && /^[A-Z]\d[A-Z]/.test(s)) {
    return t.rowOf[US_CODES + (s.charCodeAt(0) - 65) * 260 + Number(s[1]) * 26 + (s.charCodeAt(2) - 65)] - 1;
  }
  return -1;
}

const degrees = (n: number) => (n === NONE ? (null as unknown as number) : n / 1e4);

function info(t: Table, row: number): ZipCodeInfo {
  return {
    zip: zipOf(t.key[row]),
    latitude: degrees(t.lat[row]),
    longitude: degrees(t.lon[row]),
    city: t.cities[t.city[row]],
    ...t.states[t.state[row]],
  };
}

export function lookup(zip: string): ZipCodeInfo | undefined {
  const t = load();
  const row = rowFor(t, zip);
  return row < 0 ? undefined : info(t, row);
}

const rad = (deg: number) => deg * 0.017453292519943295;

function milesBetweenRows(t: Table, a: number, b: number): number {
  const latA = rad(degrees(t.lat[a]));
  const latB = rad(degrees(t.lat[b]));
  const cos =
    Math.sin(latA) * Math.sin(latB) +
    Math.cos(latA) * Math.cos(latB) * Math.cos(rad(degrees(t.lon[a]) - degrees(t.lon[b])));
  return Math.round(Math.acos(cos) * 3958.56540656);
}

/** Miles between two codes, rounded; null when either isn't a code */
export function distance(zipA: string, zipB: string): number | null {
  const t = load();
  const a = rowFor(t, zipA);
  const b = rowFor(t, zipB);
  return a < 0 || b < 0 ? null : milesBetweenRows(t, a, b);
}

/** Every code within `miles` of one, both countries */
export function radius(zip: string, miles: number): string[] {
  const t = load();
  const from = rowFor(t, zip);
  if (from < 0) return [];
  // A degree of latitude is ~69 miles: skip the trigonometry for anything
  // further north or south than the radius could reach.
  const reach = ((miles + 1) / 69) * 1e4;
  const lat = t.lat[from] === NONE ? 0 : t.lat[from];
  const out: string[] = [];
  for (let r = 0; r < t.count; r++) {
    if (Math.abs((t.lat[r] === NONE ? 0 : t.lat[r]) - lat) > reach) continue;
    if (milesBetweenRows(t, from, r) <= miles) out.push(zipOf(t.key[r]));
  }
  return out;
}

/**
 * Every code in a city. The state as lookup() gives it: "NY" for the US, the
 * province's name ("Ontario") for Canada. Unlike the package, "New York"
 * isn't accepted for a US state; nothing here passes one.
 */
export function lookupByName(city: string, state: string): ZipCodeInfo[] {
  const t = load();
  const wanted = city.toUpperCase();
  const upper = state.toUpperCase();
  const inState = (name: string) => t.states.flatMap((s, i) => (s.state === name ? [i] : []));
  const ids = new Set(inState(upper).length ? inState(upper) : inState(state));
  const out: ZipCodeInfo[] = [];
  if (!ids.size) return out;
  for (let r = 0; r < t.count; r++) {
    if (ids.has(t.state[r]) && t.cities[t.city[r]].toUpperCase() === wanted) out.push(info(t, r));
  }
  return out;
}

/** Every code, one at a time */
export function* all(): Generator<ZipCodeInfo> {
  const t = load();
  for (let r = 0; r < t.count; r++) yield info(t, r);
}

const zipcodes = { lookup, distance, radius, lookupByName, all };
export default zipcodes;
