import type { Metadata } from "next";

// The structures designer is in preview: reachable by its address, not yet
// linked from the plans pages and kept out of search results (crawlable, so
// search engines can see this noindex), like the Custom Builder.
export const metadata: Metadata = {
  title: "Shed and Coop Designer | Storage Network",
  description: "Design a shed or chicken coop in 3D for free and see every stud, header and rafter it takes, with the materials priced.",
  // The category page (/plans/sheds-and-coops) is the one to find in search
  robots: { index: false, follow: true },
  // Don't inherit the root layout's canonical ("/")
  alternates: { canonical: null },
};

export default function StructuresLayout({ children }: { children: React.ReactNode }) {
  return children;
}
