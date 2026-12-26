import type { InstallerPricing } from "@/types/viewModels";
import type { MaterialPricingConfig } from "@/app/actions/material-pricing";
import type { PortfolioPhoto } from "@/app/actions/profile";
import type { ServiceOffering } from "@/config/services";
import type { getPlatformDefaults } from "@/app/actions/platform-defaults";
import type { getStripeStatus } from "@/app/actions/stripe-connect";

export type StripeStatus = Awaited<ReturnType<typeof getStripeStatus>>;
export type StandardPrices = Awaited<ReturnType<typeof getPlatformDefaults>>;

/** What the server page loads for Settings */
export interface Profile {
  id: string;
  /** A shed and coop builder: settings without the tote rack sections */
  structure_only: boolean | null;
  email: string;
  first_name: string | null;
  last_name: string | null;
  business_name: string | null;
  trade_name: string | null;
  phone: string | null;
  service_zip: string | null;
  service_radius_miles: number | null;
  service_zips: string[] | null;
  /** "US" or "CA", from the home postal code */
  country: string | null;
  currency: string | null;
  city: string | null;
  state: string | null;
  address_line1: string | null;
  avatar_url: string | null;
  slug: string | null;
  is_partner: boolean | null;
  is_pro: boolean | null;
  stripe_account_id: string | null;
  delivery_fee_config: { enabled: boolean; tiers: { max_miles: number; fee: number; enabled: boolean; label: string }[] } | null;
  indoor_delivery_fee_config: { enabled: boolean; fee: number } | null;
  deposit_config: { type: "percentage" | "flat"; value: number } | null;
  sales_tax_enabled: boolean | null;
  bio: string | null;
  instagram_url: string | null;
  facebook_url: string | null;
  portfolio_photos: PortfolioPhoto[] | null;
  services_config: ServiceOffering[] | null;
  show_reviews: boolean | null;
  /** Email when someone replies to them in the community */
  community_emails: boolean;
  pricing_config: InstallerPricing | null;
  material_pricing_config: MaterialPricingConfig | null;
}

/**
 * Every settings screen gets the profile and hands back what it saved. `done`
 * also closes the screen; `patch` keeps it open.
 */
export interface ScreenProps {
  profile: Profile;
  done: (saved: Partial<Profile>, message?: string) => void;
  patch: (saved: Partial<Profile>) => void;
}
