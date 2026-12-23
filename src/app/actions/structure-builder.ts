"use server";

import zipcodes from "@/lib/zipcodes";
import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { getBlockedEmailDomain } from "@/lib/disposable-emails";
import { parsePostalCode, INVALID_POSTAL_MESSAGE } from "@/lib/geo/postal";
import { currencyForCountry } from "@/lib/geo/currency";
import { sameCountryRadius } from "@/lib/geo/territory-tiers";
import { sendInstallerOnboardingEmail } from "@/lib/email";
import { assignTerritoryCluster } from "@/app/actions/territory";
import { isInstaller } from "@/lib/account-home";

// ═══════════════════════════════════════════════════════════════════════════
// Shed and coop builders
//
//   onboardStructureBuilder  /pro/join: an account that builds sheds and
//                            coops only. Not in the tote rack network (no
//                            service ZIP, no territory), so no tote rack jobs
//                            reach it. Its dashboard is the builder mode of
//                            /dashboard; the designer subscription comes next.
//   joinToteRackNetwork      the builder opts into tote racks: their home ZIP
//                            becomes their service ZIP, they get a territory,
//                            and /dashboard opens as the full installer one.
// ═══════════════════════════════════════════════════════════════════════════

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Miles around a builder's home ZIP that homeowners can find them in */
const BUILDER_REACH_MILES = 40;

const DEFAULT_SERVICE_RADIUS = 25;

export interface BuilderSignup {
  name: string;
  businessName: string;
  email: string;
  password: string;
  zipCode: string;
  /** Joined from a homeowner's invitation to build their design (/build/<token>) */
  buildInvite?: string | null;
}

export async function onboardStructureBuilder(input: BuilderSignup): Promise<Result> {
  const name = input.name?.trim() ?? "";
  const businessName = input.businessName?.trim() || name;
  const email = input.email?.trim().toLowerCase() ?? "";
  const password = input.password ?? "";
  if (!name || !email || !password || !input.zipCode?.trim()) return { ok: false, error: "Fill in every field." };
  if (name.length > 120 || businessName.length > 120 || email.length > 200) return { ok: false, error: "Check your name and email." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Check your email address." };
  if (password.length < 6) return { ok: false, error: "Use a password of at least 6 characters." };
  if (getBlockedEmailDomain(email)) return { ok: false, error: "Please use a real business or personal email. Temporary and alias email services are not accepted." };

  const postal = parsePostalCode(input.zipCode);
  if (!postal) return { ok: false, error: INVALID_POSTAL_MESSAGE };
  const zip = postal.key;
  const geo = zipcodes.lookup(zip);
  if (!geo) return { ok: false, error: "We couldn't find that ZIP / postal code. Please double-check it." };

  const db = getServiceClient();
  const { data: auth, error: authError } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (authError || !auth.user) {
    if (authError?.message?.includes("already been registered")) return { ok: false, error: "An account with this email already exists. Sign in instead." };
    return { ok: false, error: authError?.message || "Couldn't create your account. Try again." };
  }
  const userId = auth.user.id;
  const [firstName, ...rest] = name.split(/\s+/);

  const { error: profileError } = await db.from("profiles").upsert({
    id: userId,
    first_name: firstName ?? "",
    last_name: rest.join(" "),
    business_name: businessName,
    email,
    structure_only: true,
    structure_zip: zip,
    structure_zips: sameCountryRadius(zip, BUILDER_REACH_MILES),
    city: geo.city ?? null,
    state: geo.state ?? null,
    country: postal.country,
    currency: currencyForCountry(postal.country),
    latitude: geo.latitude ?? null,
    longitude: geo.longitude ?? null,
  });
  if (profileError) {
    console.error("[StructureBuilder] profile insert failed:", profileError.message);
    await db.auth.admin.deleteUser(userId).catch(() => undefined);
    return { ok: false, error: "Couldn't create your account. Try again." };
  }

  if (input.buildInvite) {
    try {
      const { claimBuildInvite } = await import("@/lib/server/build-requests");
      await claimBuildInvite(input.buildInvite, userId);
    } catch (err) {
      console.error("[StructureBuilder] build invite claim failed (non-fatal):", err);
    }
  }
  return { ok: true };
}

/** A shed and coop builder opts into tote racks: the full installer dashboard from now on */
export async function joinToteRackNetwork(): Promise<Result<{ redirectUrl: string }>> {
  const user = await getAuthenticatedUser().catch(() => null);
  if (!user) return { ok: false, error: "Sign in first." };
  const db = getServiceClient();
  const { data: p } = await db.from("profiles").select("slug, service_zip, structure_only, structure_zip, business_name, first_name, email").eq("id", user.id).maybeSingle();
  if (!p) return { ok: false, error: "Couldn't find your account." };
  if (isInstaller(p)) return { ok: true, redirectUrl: "/dashboard" };
  const zip = p.structure_zip as string | null;
  if (!zip) return { ok: false, error: "Add your ZIP code in settings first." };

  const { error } = await db
    .from("profiles")
    .update({ service_zip: zip, service_zips: [zip], service_radius_miles: DEFAULT_SERVICE_RADIUS, subscription_tier: "pro", structure_only: false })
    .eq("id", user.id);
  if (error) {
    console.error("[StructureBuilder] tote rack opt-in failed:", error.message);
    return { ok: false, error: "Couldn't add tote racks. Try again." };
  }
  const cluster = await assignTerritoryCluster(user.id, zip);
  if (!cluster.success) {
    // Back to builder only: no half-made installer
    await db.from("profiles").update({ service_zip: null, service_zips: null, structure_only: true }).eq("id", user.id);
    return { ok: false, error: cluster.error || "Couldn't set up your tote rack area. Try again." };
  }

  const to = (p.email as string | null) ?? user.email ?? null;
  if (to) {
    await sendInstallerOnboardingEmail(to, { name: (p.business_name as string | null)?.trim() || (p.first_name as string | null) || "there", isPro: false }).catch((err) =>
      console.error("[StructureBuilder] tote rack welcome email failed:", err),
    );
  }
  return { ok: true, redirectUrl: "/dashboard?racks=1" };
}
