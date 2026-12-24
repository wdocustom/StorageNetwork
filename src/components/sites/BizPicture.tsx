import Image from "next/image";
import { brandInk } from "@/lib/tote-business";
import type { SiteLook } from "@/lib/site-look";

/** A business in a list: its site's picture, else its logo, else its initial */
export default function BizPicture({ b, className = "h-20 w-20 sm:h-32 sm:w-44" }: { b: { name: string; look: SiteLook; logoUrl: string | null; color: string }; className?: string }) {
  const box = `relative block shrink-0 overflow-hidden rounded-xl ${className}`;
  if (b.look.art)
    return (
      <span className={box} style={{ background: b.look.ground }}>
        <Image src={b.look.art} alt="" fill sizes="180px" className="object-cover" />
      </span>
    );
  if (b.logoUrl)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={b.logoUrl} alt="" className={`${box} bg-white object-contain`} />;
  return (
    <span className={`${box} text-center text-5xl font-black leading-[5rem] sm:leading-[8rem]`} style={{ background: b.color, color: brandInk(b.color) }}>
      {b.name.charAt(0)}
    </span>
  );
}
