import "server-only";

import { readPlaybook } from "@/lib/marketing-playbook";
import { getServiceClient } from "@/lib/supabase-server";

// Setup checklist rules — the installer's real onboarding progress, computed
// from installer_activity_log, leads and profiles. Callers verify who
// userId is (the Today page and the getSetupStatus action both do).

export interface ChecklistStep {
  id: string;
  label: string;
  description: string;
  completed: boolean;
  ctaLabel: string;
  ctaHref: string;
}

export interface SetupStatus {
  steps: ChecklistStep[];
  completedCount: number;
  totalSteps: number;
  allComplete: boolean;
  /** The installer closed the checklist (X) — it stays hidden. */
  dismissed: boolean;
}

const db = () => getServiceClient();

export async function computeSetupStatus(userId: string): Promise<SetupStatus> {
  // Run all queries in parallel for speed
  const [activityRes, leadsRes, paidRes, profileRes, dismissedRes] = await Promise.all([
    // Check activity log for key actions
    db()
      .from("installer_activity_log")
      .select("action, page_path")
      .eq("installer_id", userId)
      .in("action", ["copy_link", "social_generate", "social_share", "page_view", "group_finder_used", "instagram_visited"])
      .limit(500),

    // Check if installer has any leads (quotes sent)
    db()
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("installer_id", userId),

    // Check if installer has completed jobs
    db()
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("installer_id", userId)
      .eq("payout_status", "paid"),

    // Get profile for Stripe status
    db()
      .from("profiles")
      .select("stripe_account_id, slug, marketing_playbook")
      .eq("id", userId)
      .single(),

    // Closed with the X (its own query: the activity read above is capped)
    db()
      .from("installer_activity_log")
      .select("id", { count: "exact", head: true })
      .eq("installer_id", userId)
      .eq("action", "checklist_dismissed"),
  ]);

  const activities = activityRes.data || [];
  const actionSet = new Set(activities.map((a) => a.action as string));
  const pageSet = new Set(
    activities
      .filter((a) => a.action === "page_view")
      .map((a) => a.page_path as string)
  );

  const hasStripe = !!profileRes.data?.stripe_account_id;
  const hasCopiedLink = actionSet.has("copy_link");
  const hasSocialShare = actionSet.has("social_generate") || actionSet.has("social_share");
  const hasVisitedBuild = pageSet.has("/dashboard/build") || pageSet.has("/build");
  // The guide marked done. (The group finder it replaced is gone, but whoever
  // used it back then has this step.)
  const hasGroupGuide = actionSet.has("group_finder_used") || readPlaybook(profileRes.data?.marketing_playbook).done.includes("fb-groups");
  const hasInstagramVisit = actionSet.has("instagram_visited");
  const hasLeads = (leadsRes.count ?? 0) > 0;
  const hasPaidJob = (paidRes.count ?? 0) > 0;

  const steps: ChecklistStep[] = [
    {
      id: "stripe",
      label: "Connect Stripe",
      description: "Set up payments so you can get paid for jobs",
      completed: hasStripe,
      ctaLabel: "Connect Stripe",
      ctaHref: "/dashboard/profile?view=payouts",
    },
    {
      id: "copy_link",
      label: "Copy your booking link",
      description: "Your personal link tracks every customer back to you",
      completed: hasCopiedLink,
      ctaLabel: "Get Your Link",
      ctaHref: "/dashboard/marketing",
    },
    {
      id: "social_share",
      label: "Post about it",
      description: "Pick what it's about and we'll write the Facebook or Instagram post",
      completed: hasSocialShare,
      ctaLabel: "Create a Post",
      ctaHref: "/dashboard/marketing?view=write",
    },
    {
      id: "create_quote",
      label: "Create your first quote",
      description: "Pick a size, see the price and send it",
      completed: hasVisitedBuild || hasLeads,
      ctaLabel: "Build a Quote",
      ctaHref: "/dashboard/build",
    },
    {
      id: "find_groups",
      label: "Post in a local Facebook group",
      description: "Which groups to join and what to say, with posts ready to copy",
      completed: hasGroupGuide,
      ctaLabel: "See How",
      ctaHref: "/dashboard/marketing?view=fb-groups",
    },
    {
      id: "visit_instagram",
      label: "Follow us on Instagram",
      description: "See builds, tips, and installer highlights from the Storage Network community",
      completed: hasInstagramVisit,
      ctaLabel: "Visit Instagram",
      ctaHref: "https://www.instagram.com/storagenetwork.app/",
    },
    {
      id: "first_job",
      label: "Complete your first job",
      description: "Land a customer, build it, mark it complete",
      completed: hasPaidJob,
      ctaLabel: "View Jobs",
      ctaHref: "/dashboard/leads",
    },
  ];

  const completedCount = steps.filter((s) => s.completed).length;

  return {
    steps,
    completedCount,
    totalSteps: steps.length,
    allComplete: completedCount === steps.length,
    dismissed: (dismissedRes.count ?? 0) > 0,
  };
}
