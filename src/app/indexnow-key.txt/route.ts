import { indexNowKey } from "@/lib/server/indexnow";

// The IndexNow key file (see lib/server/indexnow.ts): its body is the key,
// which proves to search engines that we submit for this host.

export const dynamic = "force-dynamic";

export function GET() {
  const key = indexNowKey();
  if (!key) return new Response("Not found", { status: 404 });
  return new Response(key, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" } });
}
