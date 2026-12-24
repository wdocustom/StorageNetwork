// Where signing in lands. Installers always start on Today: a ?redirect= is
// honored only when it points at one specific record (a job from an email, an
// agreement to sign) or a page outside the dashboard; a tab they happened to
// be on last time isn't a reason to skip Today. Only same-site paths count.
const RECORD_PATH = /^\/dashboard\/(leads|tote-rentals|affiliate\/agreement|promoter\/agreement|admin\/[a-z-]+)\/[^/?#]+/;

export function landingFor(redirect: string | null): string {
  // "/\" is "//" to a browser: another site
  if (!redirect || !/^\/(?![/\\])/.test(redirect) || /[\t\r\n]/.test(redirect)) return "/dashboard";
  // One sign-in for every dashboard: the account picks (see homeFor). With a
  // tab or a setting on it, it came from a link: that's where they're going.
  if (redirect === "/rentals/dashboard") return "/dashboard";
  // The tote rentals entry (linked from emails) opens straight to it.
  if (redirect === "/dashboard/tote-rentals") return redirect;
  // The shed and coop designer offer (from the designer's sign-in link)
  if (redirect === "/dashboard/designer") return redirect;
  if (!redirect.startsWith("/dashboard")) return redirect;
  return RECORD_PATH.test(redirect) ? redirect : "/dashboard";
}
