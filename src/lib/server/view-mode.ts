// Server side of the admin "view as" switch (see lib/customer-view.ts).
// Display only: never use this to grant or check access.

import { cookies } from "next/headers";

const VIEW_COOKIE = "sn_view";

/** True when an admin has switched to customer or installer view. */
export async function viewingAsNonAdmin(): Promise<boolean> {
  try {
    const v = (await cookies()).get(VIEW_COOKIE)?.value;
    return v === "customer" || v === "installer";
  } catch {
    return false;
  }
}
