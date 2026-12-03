// One sign-in for everyone: the account decides which dashboard it opens.
//
//   • Rack installers (they have a storefront slug or service ZIP) → the
//     installer dashboard. If they also rent totes, its Tote rentals button
//     takes them to the tote rental dashboard.
//   • Tote rental businesses that aren't installers → the tote rental dashboard.
//   • Realtors without Pro → the realtor dashboard.

export interface AccountRoles {
  slug?: string | null;
  service_zip?: string | null;
  is_tote_business?: boolean | null;
  is_realtor?: boolean | null;
  is_pro?: boolean | null;
}

export const ACCOUNT_ROLE_COLUMNS = "slug, service_zip, is_tote_business, is_realtor, is_pro";

export function isInstaller(p: AccountRoles): boolean {
  return Boolean(p.slug?.trim() || p.service_zip?.trim());
}

export function homeFor(p: AccountRoles | null | undefined): string {
  if (!p) return "/dashboard";
  if (p.is_tote_business && !isInstaller(p)) return "/rentals/dashboard";
  if (p.is_realtor && !p.is_pro) return "/realtors/dashboard";
  return "/dashboard";
}
