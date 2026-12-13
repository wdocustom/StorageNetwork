// Server side of the admin "view as" switch (see lib/customer-view.ts).
// Display only: never use this to grant or check access.

import { cookies } from "next/headers";

const VIEW_COOKIE = "sn_view";

/**
 * True when an admin has switched to installer view: hide dashboard admin UI.
 * Customer view only changes the plan pages, so it doesn't count here.
 */
export async function viewingAsInstaller(): Promise<boolean> {
  try {
    return (await cookies()).get(VIEW_COOKIE)?.value === "installer";
  } catch {
    return false;
  }
}

/** True when an admin has switched to customer view: pages show what a paying customer sees. */
export async function viewingAsCustomer(): Promise<boolean> {
  try {
    return (await cookies()).get(VIEW_COOKIE)?.value === "customer";
  } catch {
    return false;
  }
}
