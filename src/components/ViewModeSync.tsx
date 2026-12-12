"use client";

// Applies ?view=installer|customer|admin on any page (lib/customer-view.ts)
// and re-renders server components so they pick up the new mode.

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { writeViewMode } from "@/lib/customer-view";

export default function ViewModeSync() {
  const params = useSearchParams();
  const router = useRouter();
  const view = params.get("view");
  useEffect(() => {
    if (view !== "customer" && view !== "installer" && view !== "admin") return;
    const was = document.cookie.match(/(?:^|;\s*)sn_view=([^;]+)/)?.[1] ?? "admin";
    writeViewMode(view);
    if (was !== view) router.refresh();
  }, [view, router]);
  return null;
}
