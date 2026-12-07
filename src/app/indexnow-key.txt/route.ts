import { indexNowKey } from "@/lib/server/indexnow";

// The IndexNow key file (see lib/server/indexnow.ts), served at /<key>.txt:
// next.config.mjs rewrites any /<name>.txt that no route claims here, and
// only the real key's name gets an answer. The body is the key alone, as
// plain text. (A rewritten request keeps its original URL, so the name is
// read from the path.)

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const key = indexNowKey();
  const asked = /^\/([A-Za-z0-9-]+)\.txt$/.exec(new URL(req.url).pathname)?.[1];
  if (!key || asked !== key) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return new Response(key, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" } });
}
