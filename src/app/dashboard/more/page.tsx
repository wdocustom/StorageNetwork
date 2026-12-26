import Link from "next/link";
import { redirect } from "next/navigation";
import { Activity, BarChart3, BookOpen, Boxes, Building2, CalendarOff, ChevronRight, Compass, Crown, DollarSign, Eye, Handshake, Package, Share2, Shield, Users, type LucideIcon } from "lucide-react";
import { PRO_FREE_PROMO } from "@/config/pro-pricing";
import { getAuthenticatedUser } from "@/lib/auth";
import { getServiceClient } from "@/lib/supabase-server";
import { viewingAsInstaller } from "@/lib/server/view-mode";
import SignOutButton from "@/components/dashboard/SignOutButton";
import PageHeader from "@/components/dashboard/PageHeader";

// ═══════════════════════════════════════════════════════════════════════════
// More: every dashboard tool that isn't one of the four main tabs, in the
// order installers use them. Settings leads, one tap from each of its parts.
// ═══════════════════════════════════════════════════════════════════════════

interface Item {
  href: string;
  label: string;
  detail: string;
  icon: LucideIcon;
  /** The detail is news worth noticing */
  live?: boolean;
  /** data-tour target for the dashboard tour */
  tour?: string;
}

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-yellow-400";
const ROW = `flex min-h-16 w-full items-center gap-3 px-4 py-2.5 hover:bg-slate-800/60 active:bg-slate-800 ${FOCUS}`;

const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

function Rows({ title, items }: { title: string; items: Item[] }) {
  return (
    <section aria-label={title} className="overflow-hidden rounded-2xl bg-slate-900">
      <h2 className="px-4 pb-1 pt-4 text-lg font-extrabold text-white">{title}</h2>
      <ul className="divide-y divide-slate-800">
        {items.map(({ href, label, detail, icon: Icon, live, tour }) => (
          <li key={href}>
            <Link href={href} data-tour={tour} className={ROW}>
              <Icon className="h-5 w-5 shrink-0 text-yellow-400" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-white">{label}</span>
                <span className={`block text-sm ${live ? "font-medium text-yellow-400" : "text-slate-400"}`}>{detail}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function MorePage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");

  const db = getServiceClient();
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const today = new Date().toISOString().slice(0, 10);
  const [{ data: profile }, { count: posts }, { count: replies }, { data: off }, { data: totes }] = await Promise.all([
    db.from("profiles").select("business_name, first_name, is_pro, is_admin, is_realtor, structure_only").eq("id", user.id).single(),
    db.from("posts").select("id", { count: "exact", head: true }).gte("created_at", weekAgo),
    // Other people's replies to this installer's own posts
    db.from("comments").select("id, posts!inner(author_id)", { count: "exact", head: true }).eq("posts.author_id", user.id).neq("author_id", user.id).gte("created_at", weekAgo),
    db.from("installer_blackout_dates").select("start_date, end_date").eq("installer_id", user.id).gte("end_date", today).order("start_date").limit(1).maybeSingle(),
    db.from("tote_businesses").select("status").eq("owner_id", user.id).maybeSingle(),
  ]);

  // Admin "view as installer" (lib/customer-view): hide the Admin section.
  const showAdmin = profile?.is_admin === true && !(await viewingAsInstaller());

  // Shed and coop builders have no rack prices or page
  const settings = profile?.structure_only
    ? [
        { view: "details", label: "Business details" },
        { view: "payouts", label: "Payouts" },
      ]
    : [
        { view: "prices", label: "Your prices" },
        { view: "delivery", label: "Delivery" },
        { view: "page", label: "Photos and bio" },
      ];
  const timeOff = off ? (off.start_date <= today ? `Off through ${day(off.end_date)}` : `Next day off is ${day(off.start_date)}`) : null;

  return (
    <div className="min-h-screen bg-slate-950">
      <PageHeader title="More" />
      <main className="mx-auto max-w-2xl space-y-3 p-4">
        <section aria-labelledby="settings" className="rounded-2xl bg-slate-900 p-4 ring-1 ring-slate-700">
          <h2 id="settings" className="text-lg font-extrabold text-white">
            Settings
          </h2>
          <p className="truncate text-slate-300">{profile?.business_name || profile?.first_name || "Your business"}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {settings.map((s) => (
              <Link
                key={s.view}
                href={`/dashboard/profile?view=${s.view}`}
                className={`flex min-h-12 items-center justify-center rounded-xl bg-slate-800 px-2 text-center text-sm font-bold text-white hover:bg-slate-700 ${FOCUS}`}
              >
                {s.label}
              </Link>
            ))}
            <Link href="/dashboard/profile" className={`flex min-h-12 items-center justify-center rounded-xl bg-slate-800 px-2 text-center text-sm font-bold text-yellow-400 hover:bg-slate-700 ${FOCUS}`}>
              All settings
            </Link>
          </div>
        </section>

        {profile && !profile.is_pro && (
          <Link href="/upgrade" className={`${ROW} rounded-2xl bg-yellow-400 !text-slate-950 hover:!bg-yellow-300`}>
            <Crown className="h-5 w-5 shrink-0" aria-hidden />
            <span className="flex-1 font-extrabold">{PRO_FREE_PROMO ? "Get Pro free" : "Go Pro"}</span>
            <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
          </Link>
        )}

        <Rows
          title="Your work"
          items={[
            { href: "/dashboard/guides", label: "Guides and plans", detail: "Build plans, videos and an install checklist", icon: BookOpen },
            { href: "/dashboard/sales", label: "Sales", detail: "What you've earned and what's left to collect", icon: DollarSign },
            { href: "/dashboard/schedule", label: "Schedule", detail: timeOff ?? "Work days and days off", icon: CalendarOff, live: !!timeOff },
            { href: "/dashboard/inventory", label: "Inventory", detail: "What to buy, and what's on your shelf", icon: Package },
            { href: "/dashboard/analytics", label: "Analytics", detail: "Visits, where they came from, and quotes booked", icon: BarChart3 },
          ]}
        />

        <Rows
          title="Grow"
          items={[
            { href: "/dashboard/tote-rentals", label: "Tote rentals", detail: !totes ? "Rent moving totes too" : totes.status === "live" ? "Your rental business" : "Not live yet. Finish setting it up", icon: Boxes },
            { href: "/dashboard/referral-partners", label: "Referral partners", detail: "Give someone their own link to send you customers", icon: Handshake },
            { href: "/dashboard/referrals", label: "Invite installers", detail: "Your invite link and who has joined", icon: Share2 },
            { href: "/community", label: "Community", detail: replies ? `${replies} ${replies === 1 ? "reply" : "replies"} to your posts this week` : posts ? `${posts} new ${posts === 1 ? "post" : "posts"} this week` : "Ask other installers anything", icon: Users, live: !!(replies || posts) },
            ...(profile?.is_realtor ? [{ href: "/realtors/dashboard", label: "Realtor portal", detail: "Your realtor account", icon: Building2 }] : []),
          ]}
        />

        {showAdmin && (
          <Rows
            title="Admin"
            items={[
              { href: "/dashboard/admin", label: "Admin", detail: "What needs you, people, outreach and payouts", icon: Shield },
              { href: "/dashboard/platform-analytics", label: "Platform analytics", detail: "Every installer and visitor", icon: Activity },
              // Undo with ?view=admin on any page
              { href: "/dashboard?view=installer", label: "View as installer", detail: "Add ?view=admin to any page to go back", icon: Eye },
            ]}
          />
        )}

        <div className="divide-y divide-slate-800 overflow-hidden rounded-2xl bg-slate-900">
          {/* Restarts the dashboard tour (components/dashboard/tour), which also ends here. */}
          <Link href="/dashboard?tour=1" data-tour="tour-retake" className={ROW}>
            <Compass className="h-5 w-5 shrink-0 text-slate-500" aria-hidden />
            <span className="flex-1 font-bold text-white">Take the tour</span>
          </Link>
          <SignOutButton className={ROW} />
        </div>
      </main>
    </div>
  );
}
