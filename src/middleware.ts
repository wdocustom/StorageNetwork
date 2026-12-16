import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { siteConfig } from "@/config/site";
import { rateLimit } from "@/lib/rate-limit";
import { getCacheConfig, buildCacheHeader } from "@/lib/edge-config";
import { getClientIp } from "@/lib/request-meta";
import { isDemoSlug, slugFromHost } from "@/lib/tote-business";

// ═══════════════════════════════════════════════════════════════════════════
// Middleware — Auth Guard + Rate Limiting + Cache Control + Affiliate Cookies
// ═══════════════════════════════════════════════════════════════════════════

// Rate limit tiers (requests per 60-second window)
const API_LIMIT = 100; // API routes — tuned for 2.5M subscriber base
const PAGE_LIMIT = 200; // Page requests — generous for viral traffic

// Paths whose Cache-Control is driven by Edge Config
const EDGE_CACHED_PATHS = new Set(["/design", "/join"]);

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // ── One address: www → storage-network.app ─────────────────────────────
  // Each address is its own site to the browser (its own sign-in, its own
  // notification subscription), so serving both doubled every notification.
  // /api stays put: webhooks don't follow redirects.
  if ((request.headers.get("host") ?? "").toLowerCase().split(":")[0] === "www.storage-network.app" && !pathname.startsWith("/api/")) {
    const to = request.nextUrl.clone();
    to.protocol = "https:";
    to.host = "storage-network.app";
    to.port = "";
    return NextResponse.redirect(to, 308);
  }

  // ── Rate Limiting ────────────────────────────────────────────────────────
  // Counted: page views and API calls. Not counted: files (images, icons,
  // robots.txt…) and Next's link prefetches, which a business subdomain's
  // matcher sends through here and which made one visitor browsing a
  // storefront hit the limit in a minute or two.
  const counted = !/\.[a-z0-9]+$/i.test(pathname) && !request.headers.get("next-router-prefetch") && request.headers.get("purpose") !== "prefetch";
  const ip = getClientIp(request.headers) || "unknown";

  const isApi = pathname.startsWith("/api/");
  const limit = isApi ? API_LIMIT : PAGE_LIMIT;
  const tier = isApi ? "api" as const : "page" as const;
  const key = `${ip}:${tier}`;

  const result = counted ? await rateLimit(key, limit, 60_000, tier) : null;

  if (result && !result.allowed) {
    return new NextResponse("Too many requests. Please try again shortly.", {
      status: 429,
      headers: {
        "Retry-After": String(Math.ceil((result.resetAt - Date.now()) / 1000)),
        "X-RateLimit-Limit": String(limit),
        "X-RateLimit-Remaining": "0",
      },
    });
  }

  // ── Tote rental business subdomains ──────────────────────────────────
  // <slug>.storage-network.app serves that business's storefront (/t/<slug>).
  // Every path on a business subdomain stays inside its storefront, so the
  // platform's own pages (dashboard, plans…) never render under a business's name.
  const tenant = slugFromHost(request.headers.get("host"));
  if (tenant) {
    const url = request.nextUrl.clone();
    // Our demo businesses: crawlable (robots.txt allows), but never indexed
    // — every page and file says so in a header, which crawlers read
    // whatever the content type.
    const mark = (res: NextResponse) => {
      if (isDemoSlug(tenant)) res.headers.set("X-Robots-Tag", "noindex, nofollow");
      return res;
    };
    // The business's own robots.txt, sitemap and llms.txt (search and AI engines)
    if (pathname === "/robots.txt" || pathname === "/sitemap.xml" || pathname === "/llms.txt") {
      url.pathname = `/t/${tenant}${pathname}`;
      return pathname === "/robots.txt" ? NextResponse.rewrite(url) : mark(NextResponse.rewrite(url));
    }
    // /api and the platform's own static files (logo, icons) pass through.
    if (!pathname.startsWith("/api/") && !/\.[a-z0-9]+$/i.test(pathname)) {
      url.pathname = pathname === "/" ? `/t/${tenant}` : pathname.startsWith(`/t/${tenant}`) ? pathname : `/t/${tenant}${pathname}`;
      return mark(NextResponse.rewrite(url));
    }
  }

  // ── Dashboard Auth Guard ─────────────────────────────────────────────
  // Server-side redirect — prevents unauthenticated access before any HTML
  // is sent. Runs on Edge, uses Supabase SSR cookie-based session check.
  if (pathname.startsWith("/dashboard")) {
    let response = NextResponse.next();

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll: () => request.cookies.getAll().map((c) => ({ name: c.name, value: c.value })),
          setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
            // Write refreshed session cookies back to the response so server
            // actions (which read from request cookies) always see valid tokens.
            cookiesToSet.forEach(({ name, value, options }) => {
              response.cookies.set({ name, value, ...options });
            });
          },
        },
      }
    );
    // getClaims verifies the JWT against the project's signing keys rather
    // than calling the Auth server (it falls back to that on symmetric keys),
    // and still refreshes an expired session into the response cookies.
    const { data: claimsData } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;
    if (!userId) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("redirect", pathname);
      return NextResponse.redirect(loginUrl);
    }

    // ── Suspension Check ──────────────────────────────────────────────
    // Locked accounts get redirected to /account-locked on every dashboard request.
    const { data: profile } = await supabase
      .from("profiles")
      .select("is_suspended")
      .eq("id", userId)
      .single();

    if (profile?.is_suspended) {
      return NextResponse.redirect(new URL("/account-locked", request.url));
    }

    // Rate limit headers
    response.headers.set("X-RateLimit-Limit", String(limit));
    response.headers.set("X-RateLimit-Remaining", String(result?.remaining ?? limit));

    // ── Edge Config Cache Control ────────────────────────────────────────
    if (EDGE_CACHED_PATHS.has(pathname)) {
      const cacheConfig = await getCacheConfig();
      const rule = cacheConfig.paths[pathname];
      if (rule) {
        response.headers.set("Cache-Control", buildCacheHeader(rule));
        response.headers.set("CDN-Cache-Control", buildCacheHeader(rule));
      }
    }

    // ── Affiliate Cookie Tracking ────────────────────────────────────────
    const dashInstallerId = request.nextUrl.searchParams.get("installer_id");
    if (dashInstallerId) {
      const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (uuidPattern.test(dashInstallerId)) {
        response.cookies.set({
          name: siteConfig.cookies.partnerRef.name,
          value: dashInstallerId,
          maxAge: siteConfig.cookies.partnerRef.maxAge,
          path: "/",
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
        });
      }
    }

    return response;
  }

  const response = NextResponse.next();

  // Rate limit headers (informational)
  response.headers.set("X-RateLimit-Limit", String(limit));
  response.headers.set("X-RateLimit-Remaining", String(result?.remaining ?? limit));

  // ── Edge Config Cache Control ──────────────────────────────────────────
  // Dynamic cache headers for /design and /join — tunable from Vercel dashboard
  if (EDGE_CACHED_PATHS.has(pathname)) {
    const cacheConfig = await getCacheConfig();
    const rule = cacheConfig.paths[pathname];
    if (rule) {
      response.headers.set("Cache-Control", buildCacheHeader(rule));
      response.headers.set("CDN-Cache-Control", buildCacheHeader(rule));
    }
  }

  // ── Facebook Referral Cookie ────────────────────────────────────────────
  // When a customer shares their design on Facebook, the link carries
  // source=fb_referral&ref_lead=<uuid>. Persist both values in a single
  // cookie so the attribution survives navigation across the design flow.
  const fbSource = request.nextUrl.searchParams.get("source");
  const refLead = request.nextUrl.searchParams.get("ref_lead");
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (fbSource === "fb_referral" && refLead && uuidPattern.test(refLead)) {
    response.cookies.set({
      name: siteConfig.cookies.fbReferral.name,
      value: refLead,
      maxAge: siteConfig.cookies.fbReferral.maxAge,
      path: "/",
      httpOnly: false,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
    });
  }

  // ── Affiliate Cookie Tracking ──────────────────────────────────────────
  const installerId = request.nextUrl.searchParams.get("installer_id");

  if (installerId) {
    if (uuidPattern.test(installerId)) {
      response.cookies.set({
        name: siteConfig.cookies.partnerRef.name,
        value: installerId,
        maxAge: siteConfig.cookies.partnerRef.maxAge,
        path: "/",
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
      });
    }
  }

  return response;
}

// Run middleware on all public pages + API routes
export const config = {
  matcher: [
    // Public pages
    "/",
    "/design/:path*",
    "/checkout/:path*",
    "/partner/join",
    "/p/:path*",
    "/join",
    "/demo",
    "/features",
    "/technology",
    "/about/:path*",
    "/veterans-day",
    // API routes
    "/api/:path*",
    // Dashboard (auth-guarded)
    "/dashboard/:path*",
    // www → the bare domain, any page
    {
      source: "/((?!_next/|api/).*)",
      has: [{ type: "host", value: "www\\.storage-network\\.app" }],
    },
    // Tote rental business subdomains (<slug>.storage-network.app), any page
    {
      source: "/((?!_next/|favicon\\.ico).*)",
      has: [{ type: "host", value: "(?!www\\.)[a-z0-9-]+\\.storage-network\\.app" }],
    },
  ],
};
