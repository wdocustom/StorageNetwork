import { NextRequest, NextResponse } from "next/server";
import { after } from "next/server";
import { isBot } from "@/lib/bot-detection";
import { META_PLAN_CUSTOM_DATA, cleanPlanValue, isMetaPlanName, parseMetaBrowserContext } from "@/lib/meta-events";
import { getClientIp } from "@/lib/request-meta";
import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import { resolveFbc, sendMetaCapiEvent } from "@/lib/server/meta-capi";

export const dynamic = "force-dynamic";

// POST /api/meta/events: the server copy of a plans-page pixel event
// (Conversions API), with the browser's event id so Meta counts it once.
// Only AddToCart comes this way: InitiateCheckout is sent while the checkout
// session is created, Purchase from the Stripe webhook. Answers at once;
// Meta is called after the response.
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    if (body.event !== "AddToCart") return NextResponse.json({ ok: false }, { status: 400 });
    const ctx = parseMetaBrowserContext(body);
    if (!ctx) return NextResponse.json({ ok: false }, { status: 400 });
    const ua = req.headers.get("user-agent");
    if (body.automated === true || isBot(ua)) return NextResponse.json({ ok: true });
    // Only events from our own plans pages
    if (ctx.url && !new URL(ctx.url).pathname.startsWith("/plans")) return NextResponse.json({ ok: false }, { status: 400 });

    try {
      await enforceActionRateLimit({ action: "meta-events", limit: 30, window: "60 s", identify: "ip" });
    } catch (err) {
      if (err instanceof RateLimitError) return NextResponse.json({ ok: false }, { status: 429 });
      throw err;
    }

    const visitorId = typeof body.visitorId === "string" && /^[\w-]{1,64}$/.test(body.visitorId) ? body.visitorId : null;
    after(() =>
      sendMetaCapiEvent({
        eventName: "AddToCart",
        eventId: ctx.eventId,
        eventSourceUrl: ctx.url,
        fbp: ctx.fbp,
        fbc: resolveFbc(ctx.fbc, ctx.url),
        clientIp: getClientIp(req.headers),
        userAgent: ua,
        pii: { externalId: visitorId },
        // The product they sized (mini or 27-gallon), checked against our names and prices
        customData: {
          ...META_PLAN_CUSTOM_DATA,
          ...(isMetaPlanName(body.contentName) ? { content_name: body.contentName } : {}),
          value: cleanPlanValue(body.value) ?? META_PLAN_CUSTOM_DATA.value,
        },
      }).then(() => undefined),
    );
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
