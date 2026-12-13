// The tote rack designer (was /plans; see redirects)
const TOTE_RACKS = "/plans/tote-racks";
/** Query params the tote designer reads, and ad click ids: /plans with any of them opens the designer */
const TOTE_LINK_PARAMS = [
  "design", "name", "config", "member", "ref", "promo", "offer", "pay", "cancelled", "pemail", "friend",
  "fbclid", "gclid", "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term",
];

// Only optimize images from this app's own Supabase project. A wildcard
// (**.supabase.co) would let anyone's public bucket feed the image optimizer.
const supabaseHost = new URL(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://invalid.supabase.co"
).hostname;

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Never ship source maps to the browser in production
  productionBrowserSourceMaps: false,

  // Load these from node_modules at runtime instead of compiling them into
  // every server bundle layer. zipcodes (~4.6 MB of postal data) and Resend
  // (with its svix dependency) were each being included twice, pushing the
  // Cloudflare Worker close to its 10 MB compressed size limit.
  serverExternalPackages: ["zipcodes", "resend", "svix"],

  experimental: {
    serverActions: {
      bodySizeLimit: "12mb",
    },
  },

  // Paid plan HTML in private/ is imported as a string (see
  // src/lib/server/private-files.ts) so it ships inside the server bundle.
  // Cloudflare Workers have no filesystem to read it from at runtime.
  webpack(config) {
    config.module.rules.push({
      test: /[\\/]private[\\/].*\.html$/,
      type: "asset/source",
    });
    return config;
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: supabaseHost,
        pathname: "/storage/v1/object/public/**",
      },
      {
        protocol: "https",
        hostname: "replicate.delivery",
      },
    ],
  },

  // /plans/checkout (the old designer URL, in every email, friend, promo and
  // installer link ever sent) is now /plans itself. Permanent, and Next.js
  // carries the query string over: ?design=…&offer=…&member=… all survive.
  // Only the exact path: /plans/checkout/success keeps its own forward.
  // IndexNow's key file, /<INDEXNOW_KEY>.txt (app/indexnow-key.txt answers
  // only for the real key). After files and routes, so robots.txt, llms.txt
  // and the rest keep their own.
  async rewrites() {
    return { beforeFiles: [], afterFiles: [{ source: "/:k([A-Za-z0-9-]{8,128}).txt", destination: "/indexnow-key.txt" }], fallback: [] };
  },

  async redirects() {
    return [
      { source: "/plans/checkout", destination: TOTE_RACKS, permanent: true },
      // /plans was the tote rack designer: links to it with a design, an offer
      // or an ad's click id still open the designer (temporary: ad URLs move
      // to /plans/tote-racks). The query string goes along.
      ...TOTE_LINK_PARAMS.map((key) => ({ source: "/plans", has: [{ type: "query", key }], destination: TOTE_RACKS, permanent: false })),
      // Until the plans hub ships, /plans is the tote rack page
      { source: "/plans", destination: TOTE_RACKS, permanent: false },
    ];
  },

  // Security + caching headers
  async headers() {
    // Shared security headers for every response
    const securityHeaders = [
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-XSS-Protection", value: "1; mode=block" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(self), microphone=(self), geolocation=(self), payment=(self)",
      },
      {
        key: "Strict-Transport-Security",
        value: "max-age=31536000; includeSubDomains",
      },
      {
        key: "Content-Security-Policy",
        value: [
          "default-src 'self'",
          // Stripe.js, Embedded Checkout (/plans/checkout) and card verification
          // pop-ups: hosts from Stripe's integration security guide.
          // Cloudflare Web Analytics: the beacon Cloudflare injects, and where it reports
          "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://js.stripe.com https://*.js.stripe.com https://checkout.stripe.com https://static.cloudflareinsights.com",
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob: https://*.supabase.co https://replicate.delivery https://*.stripe.com",
          "font-src 'self'",
          "connect-src 'self' https://*.supabase.co https://api.stripe.com https://checkout.stripe.com https://*.upstash.io https://raw.githack.com https://cloudflareinsights.com",
          "frame-src 'self' https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com https://checkout.stripe.com https://link.com https://*.link.com",
          "object-src 'none'",
          "base-uri 'self'",
        ].join("; "),
      },
    ];

    return [
      // Security headers on all routes
      { source: "/(.*)", headers: securityHeaders },

      // ── CDN caching for static marketing pages ──────────────────────
      // These pages have zero dynamic data — cache 5 min at CDN,
      // serve stale for up to 1 hour while revalidating in background.
      {
        source: "/",
        headers: [
          {
            key: "Cache-Control",
            value: "public, s-maxage=300, stale-while-revalidate=3600",
          },
        ],
      },
      {
        source: "/about/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, s-maxage=600, stale-while-revalidate=3600",
          },
        ],
      },
      {
        source: "/features",
        headers: [
          {
            key: "Cache-Control",
            value: "public, s-maxage=600, stale-while-revalidate=3600",
          },
        ],
      },
      {
        source: "/technology",
        headers: [
          {
            key: "Cache-Control",
            value: "public, s-maxage=600, stale-while-revalidate=3600",
          },
        ],
      },
      {
        source: "/join",
        headers: [
          {
            key: "Cache-Control",
            value: "public, s-maxage=300, stale-while-revalidate=3600",
          },
        ],
      },
      {
        source: "/design",
        headers: [
          {
            key: "Cache-Control",
            value: "public, s-maxage=300, stale-while-revalidate=3600",
          },
        ],
      },
      {
        source: "/demo",
        headers: [
          {
            key: "Cache-Control",
            value: "public, s-maxage=300, stale-while-revalidate=3600",
          },
        ],
      },
      {
        source: "/legal/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, s-maxage=3600, stale-while-revalidate=86400",
          },
        ],
      },
      {
        source: "/privacy",
        headers: [
          {
            key: "Cache-Control",
            value: "public, s-maxage=3600, stale-while-revalidate=86400",
          },
        ],
      },
      {
        source: "/terms",
        headers: [
          {
            key: "Cache-Control",
            value: "public, s-maxage=3600, stale-while-revalidate=86400",
          },
        ],
      },

      // ── Static assets — aggressive cache ────────────────────────────
      {
        source: "/(.*)\\.(png|jpg|jpeg|gif|webp|svg|ico|woff2|woff)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
