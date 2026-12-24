"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarPlus } from "lucide-react";
import { bookingIcsPath, googleCalendarUrl, outlookCalendarUrl, type CalendarBooking, type MoveEvent } from "@/lib/tote-booking-links";

// A small calendar button on a drop-off or pickup step: pick your calendar,
// the event opens there ready to save. No file to download and open.

export default function CalendarMenu({ cal, event, slug }: { cal: CalendarBooking; event: MoveEvent; slug: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const what = event.kind === "dropoff" ? "drop-off" : "pickup";

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const items: [string, string, boolean][] = [
    ["Google Calendar", googleCalendarUrl(cal, event), true],
    ["Apple Calendar", bookingIcsPath(slug, cal.token, event.kind), false],
    ["Outlook", outlookCalendarUrl(cal, event), true],
  ];

  return (
    <div ref={box} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Add ${what} to your calendar`}
        title={`Add ${what} to your calendar`}
        className={`flex h-10 w-10 items-center justify-center rounded-[var(--r-btn)] text-[#3F5068] transition hover:bg-[var(--page)] hover:text-[#0E1A2B] focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--deep)] ${open ? "bg-[var(--page)] text-[#0E1A2B]" : ""}`}
      >
        <CalendarPlus className="h-5 w-5" aria-hidden />
      </button>
      {open && (
        <div role="menu" aria-label={`Add ${what} to`} className="absolute right-0 top-full z-20 mt-1 w-48 rounded-[var(--r-in)] bg-white p-1.5 shadow-lg ring-1 ring-[var(--line)]">
          {items.map(([label, href, external]) => (
            <a
              key={label}
              role="menuitem"
              href={href}
              {...(external ? { target: "_blank", rel: "noopener" } : {})}
              onClick={() => setOpen(false)}
              className="flex min-h-11 items-center rounded-lg px-3 font-semibold text-[#0E1A2B] hover:bg-[var(--page)] focus:bg-[var(--page)] focus:outline-none"
            >
              {label}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
