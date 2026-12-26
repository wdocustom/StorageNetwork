"use client";

import { useEffect, useState } from "react";

/** Phones: once the lead pack form is scrolled away, the next step stays one tap away. */
export default function StickyStart() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const onScroll = () => setShow((document.getElementById("pack")?.getBoundingClientRect().bottom ?? 0) < 0);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-[#2A3D5E] bg-[#0E1A2B]/95 p-3 backdrop-blur transition-transform motion-reduce:transition-none sm:hidden ${
        show ? "translate-y-0" : "translate-y-full"
      }`}
      aria-hidden={!show}
    >
      <a href="#pack" data-cta="sticky" tabIndex={show ? 0 : -1} className="flex min-h-12 items-center justify-center rounded-xl bg-[#FFC42E] text-lg font-extrabold text-[#0E1A2B]">
        Get my free lead pack
      </a>
    </div>
  );
}
