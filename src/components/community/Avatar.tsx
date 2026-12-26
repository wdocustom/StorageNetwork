import Image from "next/image";
import type { Author } from "@/lib/community";

export default function Avatar({ author }: { author: Author }) {
  if (author.photo) return <Image src={author.photo} alt="" width={40} height={40} sizes="40px" className="h-10 w-10 shrink-0 rounded-full bg-slate-800 object-cover" />;
  return (
    <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-700 font-bold text-white">
      {author.name[0]?.toUpperCase()}
    </span>
  );
}
