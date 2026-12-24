import SiteMock from "@/components/sites/SiteMock";
import SampleSitesPicker from "@/components/sites/SampleSitesPicker";
import { SAMPLE_SITES } from "@/lib/site-look";

const PACKAGES = [
  { name: "Studio", what: "15 totes, 1 week", price: "$79" },
  { name: "Home", what: "30 totes, 1 week", price: "$129" },
];

/** Made-up businesses on our sales pages; the first opens the working sample site */
export default function SampleSites({ href }: { href: string }) {
  return (
    <SampleSitesPicker names={SAMPLE_SITES.map((s) => s.name)}>
      {SAMPLE_SITES.map((s, i) => {
        const site = <SiteMock look={s.look} brand={s.color} name={s.name} address="Sample site" packages={PACKAGES} className="w-[290px]" />;
        return i === 0 ? (
          <a key={s.name} href={href} target="_blank" rel="noopener" data-cta="sample-card" aria-label={`Open the working sample site, ${s.name}`} className="block rounded-[36px] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]">
            {site}
          </a>
        ) : (
          <div key={s.name}>{site}</div>
        );
      })}
    </SampleSitesPicker>
  );
}
