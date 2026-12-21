import "server-only";
import type { NextRequest } from "next/server";

/**
 * The finder's key: MAX_LEADS_INGEST_SECRET, sent as
 * "Authorization: Bearer <key>" or "X-API-Key: <key>".
 */
export function finderAuthorized(req: NextRequest): boolean {
  const secret = process.env.MAX_LEADS_INGEST_SECRET;
  if (!secret || secret.length < 16) return false;
  const bearer = req.headers.get("authorization");
  const key = req.headers.get("x-api-key");
  return bearer === `Bearer ${secret}` || key === secret;
}
