"use client";

import { useState } from "react";
import { CopyButton, primaryBtn, secondaryBtn, shareLink } from "@/components/dashboard/ui";

export default function PartnerLink({ url }: { url: string }) {
  const [said, setSaid] = useState(false);
  return (
    <section className="rounded-2xl bg-slate-900 p-4">
      <h2 className="text-lg font-extrabold">Your link</h2>
      <p className="mt-1 break-all text-slate-300">{url.replace(/^https?:\/\//, "")}</p>
      <div className="mt-3 space-y-2">
        <button
          type="button"
          className={primaryBtn}
          onClick={async () => {
            if ((await shareLink(url, "Join Storage Network")) !== "copied") return;
            setSaid(true);
            setTimeout(() => setSaid(false), 2000);
          }}
        >
          {said ? "Link copied" : "Share your link"}
        </button>
        <CopyButton text={url} label="Copy link" className={secondaryBtn} />
      </div>
    </section>
  );
}
