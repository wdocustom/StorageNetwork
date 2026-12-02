// ═══════════════════════════════════════════════════════════════════════════
// Tote codes — the ID printed on every tote's QR label.
//
// Uniqueness comes from the database: every serial is drawn from ONE
// platform-wide sequence (allocate_tote_serials, migration 173), so no two
// totes anywhere — any business, any city — ever get the same serial. This
// module turns a serial into a short code:
//
//   serial ──scramble──▶ 30-bit number ──base32──▶ 6 chars + 1 check char
//
// The scramble (multiply by an odd constant, add an offset, mod 2^30) is a
// bijection, so distinct serials always give distinct codes; it only stops
// codes from reading as a counter, so one business can't see how many totes
// the platform (or a competitor) has. The alphabet is Crockford base32: no
// I, L, O or U, so codes survive being read aloud or typed from a label.
// The check character catches a single mistyped character and swapped
// neighbours. Codes are stored without the dash: "K7PQ2D9", shown "K7PQ-2D9".
// ═══════════════════════════════════════════════════════════════════════════

export const TOTE_CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const BITS = BigInt(30);
const SPACE = BigInt(1) << BITS; // 1,073,741,824 codes
const MULT = BigInt(0x2b5c7e5); // odd → invertible mod 2^30
const OFFSET = BigInt(0x1a2b3c5);
const ONE = BigInt(1);
const B32 = BigInt(32);
/** The largest serial that still maps to a unique code */
export const MAX_TOTE_SERIAL = Number(SPACE - ONE);

function checkChar(data: string): string {
  let sum = 0;
  for (let i = 0; i < data.length; i++) sum += (i + 1) * TOTE_CODE_ALPHABET.indexOf(data[i]);
  return TOTE_CODE_ALPHABET[sum % 31];
}

/** Serial (from the platform sequence) → 7-character code. */
export function encodeToteSerial(serial: number | bigint): string {
  const n = BigInt(serial);
  if (n < ONE || n >= SPACE) throw new RangeError(`tote serial out of range: ${serial}`);
  let x = (n * MULT + OFFSET) % SPACE;
  let data = "";
  for (let i = 0; i < 6; i++) {
    data = TOTE_CODE_ALPHABET[Number(x % B32)] + data;
    x /= B32;
  }
  return data + checkChar(data);
}

/**
 * Whatever someone typed or a scanner read → a stored code, or null when it
 * isn't a valid one. Accepts lower case, dashes and spaces, and the
 * look-alikes O→0 and I/L→1.
 */
export function normalizeToteCode(input: string | null | undefined): string | null {
  if (!input) return null;
  const s = input
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  if (!/^[0-9A-HJKMNP-TV-Z]{7}$/.test(s)) return null;
  return checkChar(s.slice(0, 6)) === s[6] ? s : null;
}

/** "K7PQ2D9" → "K7PQ-2D9" */
export function formatToteCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** The address a tote's QR code opens. */
export function toteQrUrl(code: string, appUrl = "https://storage-network.app"): string {
  return `${appUrl.replace(/\/$/, "")}/q/${code}`;
}

/** What a scanner read (a label's URL, or a typed code) → the tote code, or null. */
export function codeFromScan(scanned: string | null | undefined): string | null {
  const raw = (scanned ?? "").trim();
  const fromUrl = raw.match(/\/q\/([0-9A-Za-z-]{7,9})(?:[/?#]|$)/)?.[1];
  return normalizeToteCode(fromUrl ?? raw);
}
