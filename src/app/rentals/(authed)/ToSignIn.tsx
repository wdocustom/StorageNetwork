"use client";

// Signed out: on to sign in, then back to exactly this address. It happens in
// the browser because the server can't see all of it: a layout isn't given
// ?tab=settings, and #payments is never sent.

import { useEffect } from "react";

export default function ToSignIn() {
  useEffect(() => {
    const { pathname, search, hash } = window.location;
    window.location.replace(`/login?redirect=${encodeURIComponent(pathname + search + hash)}`);
  }, []);
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-slate-300">
      <a href="/login?redirect=/rentals/dashboard" className="font-semibold underline underline-offset-4">
        Sign in to continue
      </a>
    </main>
  );
}
