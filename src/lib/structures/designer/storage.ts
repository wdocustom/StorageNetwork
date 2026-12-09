// ═══════════════════════════════════════════════════════════════════════════
// STRUCTURES — designer autosave and design links
//
// The designer keeps the working design on the device (localStorage) and in
// the page address (#d=…), so a reload, a back button or a copied link
// opens the same design. Both are read back through parseSpec(), so a stale,
// hand-edited or hostile value is dropped, never trusted.
//
// The link form is URL-safe base64 (RFC 4648 §5, no padding) of the spec's
// JSON: no characters that need escaping in a URL fragment.
//
// Saving to an account is Phase 6; this is only the working copy.
//
// Client-safe (the storage helpers do nothing outside a browser).
// ═══════════════════════════════════════════════════════════════════════════

import { parseSpec, type StructureSpec } from "@/lib/structures/spec";

export const AUTOSAVE_KEY = "structures:designer:v1";
/** Hash parameter that carries a design */
export const LINK_PARAM = "d";
/** Longest link payload read back (a full 24-opening spec is ~6 KB) */
const MAX_ENCODED = 32_000;

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

export function encodeSpec(spec: StructureSpec): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(spec)));
}

/** A spec from a link payload, or null when it isn't one */
export function decodeSpec(text: string): StructureSpec | null {
  if (text.length > MAX_ENCODED) return null;
  const bytes = fromBase64Url(text);
  if (!bytes) return null;
  try {
    return parseSpec(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
}

/** The design in a location hash ("#d=…"), if any */
export function specFromHash(hash: string): StructureSpec | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const value = params.get(LINK_PARAM);
  return value ? decodeSpec(value) : null;
}

export const hashFor = (spec: StructureSpec): string => `#${LINK_PARAM}=${encodeSpec(spec)}`;

export function loadLocal(): StructureSpec | null {
  try {
    const raw = globalThis.localStorage?.getItem(AUTOSAVE_KEY);
    return raw ? parseSpec(raw) : null;
  } catch {
    return null;
  }
}

export function saveLocal(spec: StructureSpec): void {
  try {
    globalThis.localStorage?.setItem(AUTOSAVE_KEY, JSON.stringify(spec));
  } catch {
    // Private mode or full storage: the design still lives in the address
  }
}

/** Where the last design of each kind is kept, so switching shed ↔ coop and back returns to it */
export const kindKey = (kind: StructureSpec["kind"]) => `${AUTOSAVE_KEY}:${kind}`;

export function saveKind(spec: StructureSpec): void {
  try {
    globalThis.localStorage?.setItem(kindKey(spec.kind), JSON.stringify(spec));
  } catch {
    // Private mode or full storage: switching back starts fresh
  }
}

/** The last design of this kind kept on the device, if any */
export function loadKind(kind: StructureSpec["kind"]): StructureSpec | null {
  try {
    const raw = globalThis.localStorage?.getItem(kindKey(kind));
    const spec = raw ? parseSpec(raw) : null;
    return spec?.kind === kind ? spec : null;
  } catch {
    return null;
  }
}
