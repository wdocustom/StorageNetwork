import type { Metadata } from "next";
import ProjectCustomerView from "@/components/structures/ProjectCustomerView";
import { SAMPLE_PROJECT } from "@/lib/structures/sample-project";

// What an installer's customer sees: a sample project, linked from the
// designer offer. Booking explains itself instead of taking a deposit.

export const metadata: Metadata = {
  title: "Sample customer page | Storage Network",
  robots: { index: false, follow: false },
};

export default function SampleProjectPage() {
  return (
    <>
      <p className="bg-blue-700 px-4 py-2 text-center text-sm font-semibold text-white">Sample: this is the page your customer gets when you send a project.</p>
      <ProjectCustomerView project={SAMPLE_PROJECT} sample />
    </>
  );
}
