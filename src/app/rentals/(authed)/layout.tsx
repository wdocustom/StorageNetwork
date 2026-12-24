// Tote rental business portal: signed-in owners of a tote business only.
//   signed out → /login (back to the same tab and setting after) · no business yet → /rentals/join

export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/auth";
import { getMyToteBusiness } from "@/app/actions/tote-business";

// Signed out: on to sign in, then back to exactly this address. The browser
// does it because the server can't see all of it: a layout isn't given
// ?tab=settings, and #payments is never sent. Written into the page rather
// than loaded, so a script file that won't load can't leave anyone stuck.
const TO_SIGN_IN = `location.replace("/login?redirect="+encodeURIComponent(location.pathname+location.search+location.hash))`;

function ToSignIn() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-slate-300">
      <script dangerouslySetInnerHTML={{ __html: TO_SIGN_IN }} />
      <a href="/login?redirect=/rentals/dashboard" className="font-semibold underline underline-offset-4">
        Sign in to continue
      </a>
    </main>
  );
}

export default async function RentalsAuthedLayout({ children }: { children: React.ReactNode }) {
  const user = await getAuthenticatedUser();
  if (!user) return <ToSignIn />;
  if (!(await getMyToteBusiness())) redirect("/rentals/join");
  return <>{children}</>;
}
