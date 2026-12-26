// ═══════════════════════════════════════════════════════════════════════════
// Scheduled jobs — single source of truth.
//
// Cloudflare: cloudflare/worker.ts runs every job whose schedule matches the
// firing cron trigger. wrangler.jsonc "triggers.crons" must list each
// distinct schedule below (src/config/cron-jobs.test.ts checks this, and
// that vercel.json no longer schedules any job).
//
// Schedules are UTC, standard 5-field cron.
// ═══════════════════════════════════════════════════════════════════════════

export interface CronJob {
  path: string;
  schedule: string;
}

export const CRON_JOBS: CronJob[] = [
  { path: "/api/cron/abandoned-cart", schedule: "0 9 * * *" },
  { path: "/api/cron/onboarding-drip", schedule: "0 10 * * *" },
  { path: "/api/cron/prewarm", schedule: "0 0 * * *" },
  { path: "/api/cron/cleanout-upsell", schedule: "0 8 * * *" },
  // Smart Inventory offer to tote plan buyers, three weeks in or the day after
  // their review, once each. Sends only while "upsell_inventory" is in
  // MARKETING_CAMPAIGNS_ON.
  { path: "/api/cron/inventory-upsell", schedule: "0 15 * * *" },
  { path: "/api/cron/design-lead-comeback", schedule: "0 15 * * *" },
  { path: "/api/cron/send-contractor-agreements", schedule: "0 19 * * *" },
  { path: "/api/cron/weekly-digest", schedule: "0 9 * * 1" },
  { path: "/api/cron/waitlist-activation", schedule: "0 6 * * *" },
  // Tote rental businesses' numbers for success stories: where each started
  // (once) and each full Monday-to-Sunday week (once).
  { path: "/api/cron/business-snapshots", schedule: "0 6 * * *" },
  { path: "/api/cron/install-reminders", schedule: "0 14 * * *" },
  { path: "/api/cron/indexnow", schedule: "0 13 * * *" },
  { path: "/api/cron/plan-purchase-reconcile", schedule: "20 * * * *" },
  // Flash-sale email to design leads: hourly, sends only while the sale runs
  // (once per person), so it goes out on the first run after deploy.
  { path: "/api/cron/design-lead-sale", schedule: "20 * * * *" },
  // Damaged-tote fees: charged to the card on file once the customer's
  // notice period is up (DAMAGE_NOTICE_HOURS after the tote is retired).
  { path: "/api/cron/tote-damage-charges", schedule: "20 * * * *" },
  { path: "/api/cron/gift-assign", schedule: "20 * * * *" },
  { path: "/api/cron/prospect-packs", schedule: "20 * * * *" },
  // Rental businesses' own domains: finish ones being set up, notice ones that moved away
  { path: "/api/cron/site-domains", schedule: "20 * * * *" },
  { path: "/api/cron/plan-review-requests", schedule: "0 16 * * *" },
  // One-time "review your plans, get the jig plans free" email to past buyers
  // (the first run after deploy sends); later runs only retry failed sends.
  { path: "/api/cron/review-for-jig", schedule: "20 * * * *" },
  // Moving guides: write/refresh/retire SEO guides, route waiting leads.
  { path: "/api/cron/moving-guides", schedule: "20 * * * *" },
  // Mini plans offer to tote plan buyers from day 10, once each. Hourly, so it
  // lands around the time of day they bought. Sends only while "upsell_mini"
  // is in MARKETING_CAMPAIGNS_ON.
  { path: "/api/cron/mini-upsell", schedule: "20 * * * *" },
  // One-time: match installers' booking areas to the distance they set (migration 247).
  { path: "/api/cron/service-area-updates", schedule: "20 * * * *" },
  { path: "/api/cron/plan-check-ins", schedule: "0 16 * * *" },
  // Referral partner payouts: pays cuts whose deposit has cleared (3+ days).
  { path: "/api/cron/referral-payouts", schedule: "0 16 * * *" },
  // Tote rental networks: pays each parent its cut of cleared card bookings.
  { path: "/api/cron/tote-network-payouts", schedule: "0 16 * * *" },
  // Scheduled moves to the $59 installer rate (tote_businesses.installer_rate_from).
  { path: "/api/cron/tote-installer-rate-switch", schedule: "0 16 * * *" },
  // One reminder to tote rental customers who booked but haven't added their move details.
  { path: "/api/cron/tote-move-details-reminders", schedule: "0 16 * * *" },
  // Tote rental customers whose pickup is close to a drop-off that's short: ask
  // if they're ready early (businesses that turned it on; once per rental).
  { path: "/api/cron/tote-early-pickups", schedule: "0 16 * * *" },
  // New tote rental businesses that haven't gone live: up to three setup emails (days 1, 3, 7).
  { path: "/api/cron/tote-setup-emails", schedule: "0 16 * * *" },
  // One reminder to a builder a homeowner invited to build their shed or coop.
  { path: "/api/cron/build-invite-reminders", schedule: "0 16 * * *" },
  // Installer emails after onboarding (days 0–7): the network tour on days
  // 10 and 14, then tote rentals on day 18. These replaced nine one-off launch
  // announcements (their routes remain, unscheduled).
  { path: "/api/cron/installer-tour", schedule: "0 10 * * *" },
  { path: "/api/cron/tote-rentals-addon-announcement", schedule: "0 10 * * *" },
];

export function jobsForSchedule(cron: string): CronJob[] {
  return CRON_JOBS.filter((j) => j.schedule === cron);
}
