import { Mail, FileDown } from "lucide-react";
import { formatCents } from "@/lib/tote-business";
import type { ToteMerch } from "@/lib/tote-merch";

// The business's merch on its storefront: what it sells and how to order.
// Ordering is the business's own way for now (email, an order form).

export default function StorefrontMerch({ merch: m, businessName }: { merch: ToteMerch; businessName: string }) {
  return (
    <section id="merch" aria-labelledby="merch-title" className="scroll-mt-6 border-t border-[var(--line)] bg-white">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 lg:grid-cols-[1fr_380px] lg:items-start">
        <div>
          <h2 id="merch-title" className="text-[32px] leading-tight font-[number:var(--display-w)] [font-family:var(--display)]">
            {m.title}
          </h2>
          {m.blurb && <p className="mt-2 max-w-xl text-lg text-[#3F5068]">{m.blurb}</p>}
          <ul className="mt-6 max-w-xl divide-y divide-[#DCE2EA] border-y border-[var(--line)]">
            {m.items.map((i) => (
              <li key={i.name} className="flex items-baseline justify-between gap-4 py-3 text-lg">
                <span className="font-semibold">{i.name}</span>
                <span className="tabular-nums font-extrabold">{formatCents(i.price_cents)}</span>
              </li>
            ))}
          </ul>
          {m.how_to_order && <p className="mt-5 max-w-xl text-[#3F5068]">{m.how_to_order}</p>}
          <div className="mt-5 flex flex-wrap gap-3">
            {m.order_email && (
              <a
                href={`mailto:${m.order_email}?subject=${encodeURIComponent(`${m.title} order`)}`}
                className="inline-flex min-h-12 items-center gap-2 rounded-[var(--r-btn)] px-5 font-extrabold"
                style={{ background: "var(--brand)", color: "var(--brand-ink)" }}
              >
                <Mail className="h-5 w-5" aria-hidden /> Email your order
              </a>
            )}
            {m.order_url && (
              <a href={m.order_url} rel="noopener" className="inline-flex min-h-12 items-center gap-2 rounded-[var(--r-btn)] bg-[var(--page)] px-5 font-bold hover:bg-[#E6EAF0]">
                <FileDown className="h-5 w-5" aria-hidden /> Order form
              </a>
            )}
          </div>
        </div>
        {m.photo_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={m.photo_url} alt={`${m.title} from ${businessName}`} className="w-full rounded-[var(--r)] object-cover ring-1 ring-[var(--line)]" loading="lazy" />
        )}
      </div>
    </section>
  );
}
