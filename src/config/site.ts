// ═══════════════════════════════════════════════════════════════════════════
// Site Configuration — White Label Ready
// All brand-specific values should come from environment variables or this file
// ═══════════════════════════════════════════════════════════════════════════

import { getAppUrl } from "@/lib/url-helper";

export const siteConfig = {
  // App Identity
  name: process.env.NEXT_PUBLIC_APP_NAME || "The Storage-Network",
  tagline: process.env.NEXT_PUBLIC_APP_TAGLINE || "Professional Storage Solutions",

  // URLs — dynamic resolution (never hardcoded)
  get baseUrl() {
    return getAppUrl();
  },

  // Physical mailing address for the footer of marketing email
  // (CAN-SPAM). Comes only from MAILING_ADDRESS in the environment: this repo is public.
  // Empty leaves the line out.
  get mailingAddress(): string {
    return process.env.MAILING_ADDRESS?.trim() || "";
  },

  // Support
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@storage-network.app",

  // Branding
  logoPath: "/landing_page_logo.png",

  // Cookie Settings
  cookies: {
    partnerRef: {
      name: "partner_ref",
      maxAge: 60 * 60 * 24 * 30, // 30 days in seconds
    },
    affiliateSlug: {
      name: "sn_affiliate_slug",
      maxAge: 60 * 60 * 24 * 30, // 30 days in seconds
    },
    fbReferral: {
      name: "sn_fb_ref",
      maxAge: 60 * 60 * 24 * 7, // 7 days in seconds
    },
  },

  // Feature Flags
  features: {
    stripeConnect: true,
    brevoEmail: true,
    proSubscription: true,
  },
} as const;
