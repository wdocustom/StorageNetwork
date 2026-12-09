import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CurrencyProvider } from "@/components/currency/CurrencyContext";
import ProjectCustomerView from "@/components/structures/ProjectCustomerView";
import { currencyForInstaller } from "@/lib/server/currency-lookup";
import { loadCustomerProject } from "@/lib/server/structure-project-page";

// ═══════════════════════════════════════════════════════════════════════════
// /projects/<token> — the customer's page for a shed or coop project
//
// An installer sends this link from the designer. It shows the design in
// 3D, the basics of the build, the installer's price and deposit, and a
// button to book and pay the deposit. Private to whoever holds the link:
// never indexed.
// ═══════════════════════════════════════════════════════════════════════════

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const p = await loadCustomerProject(token);
  const title = p ? `${p.name} | ${p.installer.name}` : "Project | Storage Network";
  const description = p ? `Your ${p.spec.kind === "coop" ? "chicken coop" : "shed"} design from ${p.installer.name}, with the price and a button to book.` : undefined;
  return {
    title,
    description,
    robots: { index: false, follow: false },
    alternates: { canonical: null },
    openGraph: { title, description, type: "website" },
  };
}

export default async function ProjectPage({ params }: Props) {
  const { token } = await params;
  const project = await loadCustomerProject(token);
  if (!project) notFound();
  return (
    <CurrencyProvider currency={await currencyForInstaller(project.installer.id)}>
      <ProjectCustomerView project={project} />
    </CurrencyProvider>
  );
}
