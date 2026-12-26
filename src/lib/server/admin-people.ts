import "server-only";
import { getServiceClient } from "@/lib/supabase-server";
import { isInstaller, isStructureBuilder } from "@/lib/account-home";
import { allRows } from "@/lib/server/buyer-campaign";
import type { Person, Role } from "@/lib/admin-people";

type Row = Record<string, unknown>;
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);

const COLUMNS =
  "id, email, first_name, last_name, business_name, slug, phone, city, state, service_zip, is_pro, is_admin, is_partner, is_realtor, is_promoter, is_tote_business, structure_only, realtor_brokerage, realtor_license, designer_access, pro_comped, pro_comped_at, pro_trial_ends_at, stripe_subscription_id, stripe_account_id, is_suspended, suspension_reason, job_score, marketing_credits, created_at, last_login_at";

/** Every account, newest first, with what each one is here. Callers check for an admin first. */
export async function loadPeople(): Promise<Person[]> {
  const db = getServiceClient();
  const rows = <T = Row>(table: string, columns: string, key = "id") => allRows<T>((a, b) => db.from(table).select(columns).order(key).range(a, b));
  const [profiles, leads, rentals, affiliates, promoters, emails] = await Promise.all([
    rows("profiles", COLUMNS),
    rows<{ installer_id: string | null; deposit_paid: boolean | null }>("leads", "id, installer_id, deposit_paid"),
    rows<{ id: string; owner_id: string | null; name: string; status: string }>("tote_businesses", "id, owner_id, name, status"),
    rows<{ affiliate_id: string; status: string }>("affiliate_agreements", "id, affiliate_id, status"),
    rows<{ promoter_id: string; status: string }>("promoter_agreements", "id, promoter_id, status"),
    rows<{ installer_id: string; sent_at: string }>("installer_outreach_emails", "id, installer_id, sent_at"),
  ]);

  const jobs = new Map<string, number>();
  for (const l of leads) if (l.installer_id && l.deposit_paid) jobs.set(l.installer_id, (jobs.get(l.installer_id) ?? 0) + 1);
  const rental = new Map(rentals.filter((r) => r.owner_id).map((r) => [r.owner_id as string, r]));
  const affiliate = new Set(affiliates.filter((a) => a.status !== "terminated").map((a) => a.affiliate_id));
  const promoter = new Set(promoters.filter((a) => a.status !== "terminated").map((a) => a.promoter_id));
  const emailed = new Map<string, { last: string; n: number }>();
  for (const e of emails) {
    const had = emailed.get(e.installer_id);
    emailed.set(e.installer_id, { last: had && had.last > e.sent_at ? had.last : e.sent_at, n: (had?.n ?? 0) + 1 });
  }

  const base = process.env.NEXT_PUBLIC_APP_URL || "https://storage-network.app";
  return profiles
    .map((p): Person => {
      const id = p.id as string;
      const biz = rental.get(id);
      const account = { slug: text(p.slug), service_zip: text(p.service_zip), structure_only: p.structure_only === true };
      const roles: Role[] = [];
      if (biz) roles.push("rental");
      if (p.is_realtor) roles.push("realtor");
      if (affiliate.has(id)) roles.push("affiliate");
      if (promoter.has(id)) roles.push("promoter");
      if (p.is_partner) roles.push("partner");
      // Somebody who signed up and set nothing up yet came to be an installer
      if (isInstaller(account) || isStructureBuilder(account) || (!roles.length && !p.is_tote_business)) roles.unshift("installer");
      const trialEnd = text(p.pro_trial_ends_at);
      const paying = !!p.stripe_subscription_id;
      return {
        id,
        email: text(p.email),
        first_name: text(p.first_name),
        last_name: text(p.last_name),
        business_name: text(p.business_name),
        slug: account.slug,
        phone: text(p.phone),
        city: text(p.city),
        state: text(p.state),
        is_pro: p.is_pro === true,
        is_admin: p.is_admin === true,
        trial_ends_at: trialEnd,
        // Their booking page loses its branding then (isSoftLocked in customer.ts)
        trial_expired: !!trialEnd && !paying && Date.now() >= Date.parse(trialEnd),
        has_subscription: paying,
        pro_comped: p.pro_comped === true,
        pro_comped_at: text(p.pro_comped_at),
        is_suspended: p.is_suspended === true,
        suspension_reason: text(p.suspension_reason),
        payouts: !!p.stripe_account_id,
        jobs: jobs.get(id) ?? 0,
        job_score: (p.job_score as number | null) ?? 0,
        marketing_credits: (p.marketing_credits as number | null) ?? 0,
        created_at: p.created_at as string,
        last_login_at: text(p.last_login_at),
        booking_link: `${base}/design?${p.is_pro && account.slug ? `installer=${encodeURIComponent(account.slug)}` : `installer_id=${id}`}`,
        designer: p.designer_access === true,
        emailed_at: emailed.get(id)?.last ?? null,
        emails: emailed.get(id)?.n ?? 0,
        brokerage: text(p.realtor_brokerage),
        license: text(p.realtor_license),
        roles,
        rental: biz ? { id: biz.id, name: biz.name, live: biz.status === "live" } : null,
      };
    })
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
}
