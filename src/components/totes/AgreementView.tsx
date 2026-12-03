import type { AgreementDoc, Block } from "@/lib/tote-agreement";

// A rental agreement, laid out like the document it is: numbered sections,
// plain lists, fee tables. Prints cleanly.

function BlockView({ b }: { b: Block }) {
  if ("p" in b) return <p>{b.p}</p>;
  if ("list" in b)
    return (
      <ul className="list-disc space-y-1 pl-5">
        {b.list.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    );
  if ("steps" in b)
    return (
      <ol className="list-decimal space-y-1 pl-5">
        {b.steps.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ol>
    );
  return (
    <table className="w-full border-collapse text-left text-[0.95em]">
      <thead>
        <tr>
          {b.table.head.map((h) => (
            <th key={h} className="border border-[#C9D2DE] bg-[#F2F4F7] px-3 py-2 font-bold">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {b.table.rows.map(([a, c]) => (
          <tr key={a}>
            <td className="border border-[#C9D2DE] px-3 py-2">{a}</td>
            <td className="border border-[#C9D2DE] px-3 py-2 tabular-nums">{c}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function AgreementView({ doc, compact = false }: { doc: AgreementDoc; compact?: boolean }) {
  return (
    <article className={`text-[#1C2B40] ${compact ? "space-y-3 text-[15px] leading-relaxed" : "space-y-4 text-base leading-relaxed"}`}>
      <header className="space-y-1">
        <h2 className={`font-extrabold tracking-tight text-[#0E1A2B] ${compact ? "text-lg" : "text-2xl"}`}>{doc.title}</h2>
        <p className="font-bold">{doc.party}</p>
        <p className="font-bold">{doc.subtitle}</p>
        <p className="text-[#56657B]">{doc.effective}</p>
      </header>
      <p>{doc.intro}</p>
      {doc.sections.map((s) => (
        <section key={s.heading} className="space-y-2 break-inside-avoid">
          <h3 className={`font-extrabold text-[#0E1A2B] ${compact ? "pt-1 text-base" : "pt-2 text-lg"}`}>{s.heading}</h3>
          {s.blocks.map((b, i) => (
            <BlockView key={i} b={b} />
          ))}
        </section>
      ))}
    </article>
  );
}
