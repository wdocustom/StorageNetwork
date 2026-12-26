// ═══════════════════════════════════════════════════════════════════════════
// "Deliver totes for extra income": a short pitch for starting a tote rental
// business on Storage Network, at the foot of DIY build plan emails. People
// buying tote rack plans already think in totes.
// ═══════════════════════════════════════════════════════════════════════════

/** `src` tags the visit (e.g. "plans-email") */
export function toteRentalPitchBlock(appUrl: string, src: string): string {
  return `
    <div style="background:#111111;border:1px solid #262626;border-radius:12px;padding:16px 20px;margin-bottom:20px;">
      <p style="margin:0 0 4px;color:#facc15;font-size:14px;font-weight:800;">Interested in delivering totes for extra income?</p>
      <p style="margin:0 0 8px;color:#a3a3a3;font-size:13px;line-height:1.5;">Start a moving tote rental business. Full-time or part-time, you choose how much you want to make. We handle the booking site, payments and scheduling; you bring the totes and a vehicle.</p>
      <a href="${appUrl}/rentals?src=${encodeURIComponent(src)}" style="color:#facc15;font-size:13px;font-weight:700;text-decoration:none;">See how tote rentals work &rarr;</a>
    </div>`;
}
