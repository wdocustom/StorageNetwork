"use client";

// The first lines of this rack's own cut list, before buying. The rest stays
// on the server (actions/plan-materials): the bars are only bars.

import type { CutPreview } from "@/app/actions/plan-materials";

export default function CutListPreview({ cuts }: { cuts: CutPreview }) {
  if (!cuts.lines.length) return null;
  return (
    <div className="mt-4 border-t border-[#2A3D5E] pt-4">
      <p className="text-lg font-extrabold">Your cut list starts like this</p>
      <table className="mt-2 w-full text-left text-base">
        <thead className="sr-only">
          <tr>
            <th scope="col">Part</th>
            <th scope="col">How many</th>
            <th scope="col">Cut to</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#2A3D5E]">
          {cuts.lines.map((l) => (
            <tr key={l.name}>
              <td className="py-2 pr-2 leading-snug">
                <b>{l.name}</b> <span className="block text-[15px] text-[#C3CEDD]">{l.material}</span>
              </td>
              <td className="whitespace-nowrap py-2 pr-3 text-right align-top tabular-nums text-[#C3CEDD]">× {l.qty}</td>
              <td className="py-2 text-right align-top font-bold tabular-nums">{l.length}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {cuts.more > 0 && (
        <>
          <div aria-hidden className="space-y-3 border-t border-[#2A3D5E] pt-3 [mask-image:linear-gradient(#000,transparent)]">
            {["w-28", "w-20"].map((w) => (
              <div key={w} className="flex justify-between">
                <span className={`h-3.5 rounded bg-[#2A3D5E] ${w}`} />
                <span className="h-3.5 w-14 rounded bg-[#2A3D5E]" />
              </div>
            ))}
          </div>
          <p className="mt-1 text-base leading-snug text-[#C3CEDD]">
            {cuts.more} more {cuts.more === 1 ? "line" : "lines"}, and which board to cut each piece from, come with the plans.
          </p>
        </>
      )}
    </div>
  );
}
