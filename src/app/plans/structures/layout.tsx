import type { Metadata } from "next";

// The structures designer is in preview: reachable by its address, not yet
// linked from the plans pages and kept out of search results (crawlable, so
// search engines can see this noindex), like the Custom Builder.
export const metadata: Metadata = {
  title: "Shed Designer (preview) | Storage Network",
  description: "Design a shed in 3D and see every stud, header and rafter it takes.",
  robots: { index: false, follow: false },
  // Don't inherit the root layout's canonical ("/")
  alternates: { canonical: null },
};

export default function StructuresLayout({ children }: { children: React.ReactNode }) {
  return children;
}
