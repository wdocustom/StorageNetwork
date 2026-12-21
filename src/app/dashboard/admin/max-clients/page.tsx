export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/auth";
import { isMaxClientsAdmin, listMaxClients } from "@/app/actions/admin-max-clients";
import MaxClientsClient from "./MaxClientsClient";

export default async function MaxClientsAdminPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/login");
  if (!(await isMaxClientsAdmin())) redirect("/dashboard");
  const clients = await listMaxClients();

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <div className="mx-auto max-w-4xl px-6 py-10 sm:py-14">
        <Link href="/dashboard/partner" className="mb-8 inline-flex items-center gap-2 text-sm text-stone-400 hover:text-yellow-400">
          <ArrowLeft className="h-4 w-4" />
          Partner portal
        </Link>
        <h1 className="text-3xl font-black sm:text-4xl">MAX Marketing clients</h1>
        <p className="mt-2 max-w-2xl text-sm text-stone-400">
          Tote rentals with their own website that we find and warm up customers for. They pay $179/month on their private page (or you can make them free). Grokbot starts looking in their area on its next run once they're on. People
          it hands off go to the client by email and to their private page. They never get a storefront or a city page here, and we never email realtors for them.
        </p>
        <MaxClientsClient initial={clients} />
      </div>
    </div>
  );
}
