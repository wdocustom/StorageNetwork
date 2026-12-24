import { getCustomerBooking } from "@/app/actions/tote-reviews";
import { bookingPageUrl } from "@/lib/server/tote-business-emails";
import { bookingIcs } from "@/lib/tote-booking-links";

// A customer's drop-off and pickup as calendar events (.ics): "Add to
// calendar" in their emails and on their booking page. Private link: the
// booking's token is the key, as on the booking page itself.

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = await params;
  const c = await getCustomerBooking(slug, token).catch(() => null);
  if (!c || !c.booking.delivery_date || c.booking.status === "cancelled") return new Response("Not found", { status: 404 });
  const b = c.booking;
  const event = new URL(req.url).searchParams.get("event");
  const only = event === "dropoff" || event === "pickup" ? event : undefined;
  const ics = bookingIcs({
    businessName: c.business.name,
    packageName: b.package_name,
    toteCount: b.tote_count,
    delivery_date: b.delivery_date,
    pickup_date: b.pickup_date,
    delivery_window: b.delivery_window,
    pickup_window: b.pickup_window,
    delivery_address: b.delivery_address ? [b.delivery_address, b.delivery_zip].filter(Boolean).join(", ") : null,
    pickup_address: b.pickup_address,
    pageUrl: bookingPageUrl(c.business.slug, token, c.business.custom_domain),
    token,
  }, new Date(), only);
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `inline; filename="tote-${only ?? "rental"}-${c.business.slug}.ics"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
