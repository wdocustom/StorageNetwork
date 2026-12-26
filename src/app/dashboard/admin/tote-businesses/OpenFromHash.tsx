"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Older links and emails name the business in the address (#id): go to its page. */
export default function OpenFromHash() {
  const router = useRouter();
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (/^[0-9a-f-]{36}$/i.test(id)) router.replace(`/dashboard/admin/tote-businesses/${id}`);
  }, [router]);
  return null;
}
