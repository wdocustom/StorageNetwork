"use client";

// ═══════════════════════════════════════════════════════════════════════════
// Dashboard shell — the installer's persistent navigation:
//
//   Today · Jobs · Quote · Marketing · More
//   (shed and coop builders: Today · Jobs · Design · Schedule · Settings)
//
// A bottom tab bar on phones (Today raised in the center: it's the
// installer's starting point), a sidebar on desktop. Every tab is a <Link>,
// so switching never reloads the app. The affiliate / promoter portals live
// under /dashboard too but aren't installer workspaces, so they get no shell.
// ═══════════════════════════════════════════════════════════════════════════

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Briefcase, CalendarDays, HardHat, House, LayoutGrid, Megaphone, PencilRuler, Settings } from "lucide-react";
import { siteConfig } from "@/config/site";
import DashboardTour from "@/components/dashboard/tour/DashboardTour";

const TABS = [
  { href: "/dashboard", label: "Today", icon: House, tour: "nav-today", match: (p: string) => p === "/dashboard" },
  {
    href: "/dashboard/leads",
    label: "Jobs",
    tour: "nav-jobs",
    icon: Briefcase,
    match: (p: string) => p.startsWith("/dashboard/leads") || p.startsWith("/dashboard/sales"),
  },
  { href: "/dashboard/build", label: "Quote", icon: HardHat, tour: "nav-quote", match: (p: string) => p.startsWith("/dashboard/build") },
  {
    href: "/dashboard/marketing",
    label: "Marketing",
    icon: Megaphone,
    tour: "nav-marketing",
    match: (p: string) => p.startsWith("/dashboard/marketing"),
  },
] as const;

// Shed and coop builders (not in the tote rack network): only what that
// business runs on. Design opens the designer, outside the dashboard.
const BUILDER_TABS = [
  { href: "/dashboard", label: "Today", icon: House, tour: undefined, match: (p: string) => p === "/dashboard" },
  { href: "/dashboard/leads", label: "Jobs", icon: Briefcase, tour: undefined, match: (p: string) => p.startsWith("/dashboard/leads") || p.startsWith("/dashboard/sales") },
  { href: "/plans/structures", label: "Design", icon: PencilRuler, tour: undefined, match: () => false },
  { href: "/dashboard/schedule", label: "Schedule", icon: CalendarDays, tour: undefined, match: (p: string) => p.startsWith("/dashboard/schedule") },
  { href: "/dashboard/profile", label: "Settings", icon: Settings, tour: undefined, match: (p: string) => p.startsWith("/dashboard/profile") || p.startsWith("/dashboard/designer") },
];

const NO_SHELL = ["/dashboard/affiliate", "/dashboard/promoter"];

export default function DashboardShell({ children, autoStartTour = false, builder = false }: { children: React.ReactNode; autoStartTour?: boolean; builder?: boolean }) {
  const pathname = usePathname() ?? "";
  if (NO_SHELL.some((p) => pathname.startsWith(p))) return <>{children}</>;

  const activeTab = (builder ? BUILDER_TABS : TABS).find((t) => t.match(pathname));
  // Today first: the phone bar raises it in the middle
  const tabs: { href: string; label: string; icon: typeof House; tour: string | undefined; active: boolean }[] = builder
    ? BUILDER_TABS.map((t) => ({ ...t, active: t === activeTab }))
    : [
        ...TABS.map((t) => ({ ...t, active: t === activeTab })),
        { href: "/dashboard/more", label: "More", icon: LayoutGrid, tour: "nav-more", active: !activeTab },
      ];

  return (
    <div className="min-h-screen bg-slate-950 pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0 lg:pl-56">
      {children}

      {!builder && <DashboardTour autoStart={autoStartTour} />}

      {/* ── Desktop sidebar ── */}
      <nav
        aria-label="Dashboard"
        className="fixed inset-y-0 left-0 z-40 hidden w-56 flex-col border-r border-slate-800 bg-slate-900 lg:flex"
      >
        <Link href="/dashboard" className="flex items-center gap-2 px-5 py-5">
          <Image src={siteConfig.logoPath} alt={siteConfig.name} width={160} height={64} className="h-12 w-auto object-contain" />
        </Link>
        <ul className="space-y-1 px-3">
          {tabs.map(({ href, label, icon: Icon, tour, active }) => (
            <li key={href}>
              <Link
                href={href}
                data-tour={tour}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors ${
                  active ? "bg-yellow-400/10 text-yellow-400" : "text-stone-400 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Icon className="h-5 w-5" />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {/* ── Phone tab bar — Jobs · Quote · TODAY · Marketing · More ── */}
      <nav
        aria-label="Dashboard"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800 bg-slate-900/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <ul className="grid h-16 grid-cols-5">
          {[tabs[1], tabs[2], tabs[0], tabs[3], tabs[4]].map(({ href, label, icon: Icon, tour, active }) =>
            href === "/dashboard" ? (
              <li key={href} className="flex justify-center">
                <Link
                  href={href}
                  data-tour={tour}
                  aria-current={active ? "page" : undefined}
                  className="-mt-5 flex flex-col items-center gap-1 text-[10px] font-black uppercase tracking-wider text-yellow-400"
                >
                  <span
                    className={`flex h-14 w-14 items-center justify-center rounded-full border-2 border-yellow-400 shadow-lg shadow-yellow-400/20 transition-colors ${
                      active ? "bg-yellow-400 text-slate-950" : "bg-slate-900 text-yellow-400 active:bg-yellow-400/20"
                    }`}
                  >
                    <Icon className="h-6 w-6" />
                  </span>
                  {label}
                </Link>
              </li>
            ) : (
              <li key={href}>
                <Link
                  href={href}
                  data-tour={tour}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-full flex-col items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider transition-colors ${
                    active ? "text-yellow-400" : "text-stone-500 active:text-white"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  {label}
                </Link>
              </li>
            ),
          )}
        </ul>
      </nav>
    </div>
  );
}
