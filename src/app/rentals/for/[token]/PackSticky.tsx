"use client";

import { useEffect, useState } from "react";

/** Phones: the plans stay one tap away between the top of the page and the plans */
export default function PackSticky({ label }: { label: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const onScroll = () => {
      const plans = document.getElementById("plans")?.getBoundingClientRect().top ?? 0;
      setShow(window.scrollY > 800 && plans > window.innerHeight * 0.8);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-[#2A3D5E] bg-[#0E1A2B] p-3 transition-transform motion-reduce:transition-none sm:hidden ${show ? "translate-y-0" : "invisible translate-y-full"}`}
      aria-hidden={!show}
    >
      <a href="#plans" tabIndex={show ? 0 : -1} className="flex min-h-12 items-center justify-center rounded-xl bg-[#FFC42E] px-3 text-lg font-extrabold text-[#0E1A2B]">
        {label}
      </a>
    </div>
  );
}
