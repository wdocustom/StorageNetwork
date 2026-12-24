// Tote rental business portal: signed-in owners of a tote business only.
//   signed out → /login (back to the same tab and setting after) · no business yet → /rentals/join

export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/auth";
import { getMyToteBusiness } from "@/app/actions/tote-business";
import ToSignIn from "./ToSignIn";

export default async function RentalsAuthedLayout({ children }: { children: React.ReactNode }) {
  const user = await getAuthenticatedUser();
  if (!user) return <ToSignIn />;
  if (!(await getMyToteBusiness())) redirect("/rentals/join");
  return <>{children}</>;
}
