"use client";

// The booking link: send it, copy it, or put its QR code on something.

import { useState } from "react";
import { ExternalLink, QrCode } from "lucide-react";
import { logActivityClient } from "@/lib/activity-client";
import QrLightbox from "@/components/qr/QrLightbox";
import { CopyButton, primaryBtn, shareLink } from "@/components/dashboard/ui";

const small =
  "flex min-h-12 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-slate-800 px-2 text-sm font-bold text-white hover:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400";

export default function LinkCard({ link, name }: { link: string; name: string }) {
  const [qr, setQr] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const log = () => logActivityClient({ action: "copy_link", pagePath: "/dashboard/marketing" });

  async function share() {
    const how = await shareLink(link, name);
    if (how === "cancelled") return;
    log();
    setNote(how === "copied" ? "Link copied. Paste it anywhere." : null);
    setTimeout(() => setNote(null), 4000);
  }

  return (
    <section aria-labelledby="your-link" className="rounded-2xl bg-slate-900 p-4 ring-1 ring-slate-700">
      <h2 id="your-link" className="text-xl font-extrabold text-white">
        Your booking link
      </h2>
      <p className="mt-0.5 text-slate-300">Customers design their rack, see the price and book. It works anywhere you can paste it.</p>
      <p className="mt-2 truncate font-semibold text-yellow-400">{link.replace(/^https?:\/\//, "")}</p>
      <button type="button" onClick={share} className={`${primaryBtn} mt-3`}>
        Share your link
      </button>
      <div className="mt-2.5 flex gap-2">
        <CopyButton text={link} label="Copy" className={small} onCopied={log} />
        <button type="button" onClick={() => setQr(true)} className={small}>
          <QrCode className="h-4 w-4 text-yellow-400" aria-hidden /> QR code
        </button>
        <a href={link} target="_blank" rel="noopener noreferrer" className={small}>
          <ExternalLink className="h-4 w-4 text-yellow-400" aria-hidden /> See it
        </a>
      </div>
      {note && (
        <p role="status" className="mt-2 text-sm font-medium text-emerald-400">
          {note}
        </p>
      )}
      {qr && (
        <QrLightbox value={link} title="Your booking link" caption={name} filename={`${name.replace(/[^\w -]+/g, "").trim() || "booking"} QR`} onClose={() => setQr(false)}>
          <p className="text-center text-sm text-slate-500">Print it on a yard sign, door hangers or your truck.</p>
        </QrLightbox>
      )}
    </section>
  );
}
