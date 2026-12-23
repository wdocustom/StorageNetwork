// The rental agreement customers sign when they book totes.
//
// One template for every business: their legal name, the name they operate
// under, their state and county, contact details, fees and cancellation
// policy are filled in. Customers sign at checkout (checkbox + typed name);
// each booking keeps the exact document it was signed against.

export interface AgreementTerms {
  /** Each extra week (or part of one) past the pickup date */
  extra_week_cents: number;
  /** An extra week arranged before the pickup date. Null: the same as any extra week */
  extra_week_advance_cents: number | null;
  damaged_tote_cents: number;
  missing_tote_cents: number;
  /** A lid on its own. Null: the business doesn't charge separately for lids */
  lid_cents: number | null;
  /** Null: the business doesn't hand out dollies */
  dolly_cents: number | null;
  /** Null: the business doesn't hand out moving blankets */
  blanket_cents: number | null;
  /** Cancel earlier than this before delivery: full refund */
  full_refund_hours: number;
  /** Cancel inside that window (but before delivery day): this % back */
  partial_refund_pct: number;
  /** Free rescheduling up to this many hours before delivery */
  reschedule_hours: number;
  /** Days to return missing totes before they're charged */
  missing_grace_days: number;
}

export const DEFAULT_TERMS: AgreementTerms = {
  extra_week_cents: 4900,
  extra_week_advance_cents: null,
  damaged_tote_cents: 1500,
  missing_tote_cents: 2500,
  lid_cents: null,
  dolly_cents: null,
  blanket_cents: null,
  full_refund_hours: 48,
  partial_refund_pct: 50,
  reschedule_hours: 24,
  missing_grace_days: 3,
};

const cents = (n: unknown, min = 0, max = 100_000): number | null => {
  if (n === null || n === undefined || n === "") return null;
  const v = Math.round(Number(n));
  return Number.isFinite(v) && v >= min && v <= max ? v : null;
};

/** Stored terms (possibly partial or from an older version) on top of the defaults, each kept in range. */
export function resolveTerms(raw: unknown): AgreementTerms {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const pick = (k: keyof AgreementTerms, min: number, max: number) => cents(r[k], min, max) ?? (DEFAULT_TERMS[k] as number);
  return {
    extra_week_cents: pick("extra_week_cents", 0, 100_000),
    extra_week_advance_cents: cents(r.extra_week_advance_cents, 0, 100_000),
    damaged_tote_cents: pick("damaged_tote_cents", 0, 100_000),
    missing_tote_cents: pick("missing_tote_cents", 0, 100_000),
    lid_cents: cents(r.lid_cents, 0, 100_000),
    dolly_cents: "dolly_cents" in r ? cents(r.dolly_cents, 0, 200_000) : DEFAULT_TERMS.dolly_cents,
    blanket_cents: "blanket_cents" in r ? cents(r.blanket_cents, 0, 100_000) : DEFAULT_TERMS.blanket_cents,
    full_refund_hours: pick("full_refund_hours", 0, 720),
    partial_refund_pct: pick("partial_refund_pct", 0, 100),
    reschedule_hours: pick("reschedule_hours", 0, 720),
    missing_grace_days: pick("missing_grace_days", 0, 30),
  };
}

/** What an extra week costs when it's planned ahead (a longer rental booked up front). */
export const plannedWeekCents = (t: AgreementTerms) => t.extra_week_advance_cents ?? t.extra_week_cents;

export interface AgreementParty {
  /** Registered business, e.g. "Acme Moving LLC" */
  legalName: string;
  /** The name customers see, e.g. "Storage Network Omaha" */
  dba: string;
  /** Two-letter code or full name */
  state: string | null;
  county: string | null;
  email: string | null;
  phone: string | null;
  /** Customers pay by card at booking, and the card is kept on file */
  cardOnFile: boolean;
  /** Totes carry QR codes that are scanned at drop-off and pickup */
  tracksTotes: boolean;
  /** YYYY-MM-DD */
  effectiveDate: string;
  /**
   * A location in a tote rental network whose parent wrote its own rental
   * terms: those apply first, and this agreement fills every gap.
   */
  network?: { name: string; terms: string | null } | null;
}

/** The parent's terms as paragraphs (blank lines split them); bullet lines become a list. */
export function networkTermsBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of text.replace(/\r\n?/g, "\n").split(/\n\s*\n/)) {
    const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    if (lines.every((l) => /^[-•*]\s+/.test(l))) blocks.push({ list: lines.map((l) => l.replace(/^[-•*]\s+/, "")) });
    else blocks.push({ p: lines.join(" ") });
  }
  return blocks;
}

export type Block = { p: string } | { list: string[] } | { steps: string[] } | { table: { head: [string, string]; rows: [string, string][] } };
export interface AgreementSection {
  heading: string;
  blocks: Block[];
}
export interface AgreementDoc {
  title: string;
  /** "Acme Moving LLC d/b/a Storage Network Omaha" */
  party: string;
  subtitle: string;
  effective: string;
  intro: string;
  sections: AgreementSection[];
}

export const US_STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware",
  DC: "the District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa",
  KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
  MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
  NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon",
  PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};

/** "ne" / "Nebraska" → "Nebraska"; anything else as typed. */
export function stateName(s: string | null): string | null {
  const t = (s ?? "").trim();
  if (!t) return null;
  return US_STATES[t.toUpperCase()] ?? t;
}

/** "Douglas" / "Douglas County" → "Douglas County" */
function countyName(c: string | null): string | null {
  const t = (c ?? "").trim();
  if (!t) return null;
  return /\b(county|parish|borough)$/i.test(t) ? t : `${t} County`;
}

const usd = (c: number) => (c % 100 === 0 ? `$${c / 100}` : `$${(c / 100).toFixed(2)}`);
const longDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const hours = (h: number) => `${h} hour${h === 1 ? "" : "s"}`;

export function partyLine(p: Pick<AgreementParty, "legalName" | "dba">): string {
  return p.legalName.trim().toLowerCase() === p.dba.trim().toLowerCase() ? p.dba : `${p.legalName} d/b/a ${p.dba}`;
}

export function buildAgreement(p: AgreementParty, t: AgreementTerms): AgreementDoc {
  const we = p.dba;
  const extras = [t.dolly_cents !== null && "dollies", t.blanket_cents !== null && "moving blankets"].filter(Boolean) as string[];
  const extrasText = extras.join(" and ");
  const state = stateName(p.state);
  const county = countyName(p.county);
  const sec = (n: number) => `section ${n}`;

  const sections: AgreementSection[] = [];
  const net = p.network?.terms?.trim() ? { name: p.network.name, blocks: networkTermsBlocks(p.network.terms) } : null;
  if (net?.blocks.length) {
    sections.push({
      heading: `${net.name} Rental Terms (these apply first)`,
      blocks: [
        {
          p: `${we} is part of the ${net.name} network. ${net.name}'s own rental terms below apply to your rental first. Sections 1 to 17 that follow (the "Standard Terms") apply to everything these terms don't address.`,
        },
        ...net.blocks,
      ],
    });
  }
  sections.push({
    heading: "1. What we provide",
    blocks: [
      {
        p:
          `${we} rents reusable moving totes and related equipment ("Equipment") for temporary use, with delivery and pickup as included in the package you book.` +
          (extras.length ? ` Where ${extrasText} come with your booking, they are part of the Equipment under this Agreement.` : ""),
      },
    ],
  });
  sections.push({
    heading: "2. Rental period",
    blocks: [
      {
        list: [
          "Your rental runs from the delivery date to the pickup date you chose when booking.",
          `The Equipment must be ready for pickup on the pickup date (see ${sec(5)}).`,
          ...(t.extra_week_advance_cents === null
            ? [`Each extra week, or part of a week, you keep the Equipment past the pickup date costs ${usd(t.extra_week_cents)}, unless we agree to a different extension in writing.`]
            : [
                `Need more time? Each extra week you arrange with us before your pickup date costs ${usd(t.extra_week_advance_cents)}. It moves your pickup date.`,
                `Each extra week, or part of a week, you keep the Equipment past the pickup date without arranging it with us first costs ${usd(t.extra_week_cents)}.`,
              ]),
        ],
      },
    ],
  });
  sections.push({
    heading: "3. Payment",
    blocks: [
      {
        steps: p.cardOnFile
          ? [
              "Payment is due in full when you book. Card payments are handled by our payment processor, Stripe. We never see or store your full card number.",
              `Card on file. When you pay, you authorize us to save the card you pay with, through Stripe, as a payment method on file with ${we} ("card on file"), and to keep it on file until your rental is over and every amount you owe under this Agreement is paid.`,
              `Authorization to charge. You authorize ${we} to charge your card on file, without asking you again each time, for the following amounts only: late returns (${sec(9)}), missing or damaged Equipment at the fees in ${sec(8)}, and return-trip fees (${sec(9)}). We will not charge it for anything else without your separate consent.`,
              `Notice before any charge. Before we charge your card on file, we will tell you by email or text what we plan to charge, why, and the date we will charge it, which will be at least 48 hours after the notice. For missing items, you have ${t.missing_grace_days} day${t.missing_grace_days === 1 ? "" : "s"} to return them before we charge. If you contact us before the charge date, we will look again before charging.`,
              "If your card changes. If the card on file expires or is replaced, Stripe or your bank may update it automatically, and this authorization covers the updated card. If a charge is declined, we may send you an invoice instead, and you agree to pay it.",
              `Ending the authorization. You may ask us in writing to remove your card on file after your rental is over and every amount you owe is paid. Asking us to remove it does not cancel amounts you already owe under this Agreement.`,
              `You get a receipt for every charge. If you have a question or dispute, contact us first (${sec(17)}) so we can sort it out quickly.`,
            ]
          : [
              "We confirm your booking and how to pay by email. Payment is due by the delivery date unless we agree otherwise.",
              `You agree to pay any invoice we send for late returns (${sec(9)}), missing or damaged Equipment (${sec(8)}), and return-trip fees (${sec(9)}).`,
              `Before we invoice you, we will tell you by email or text what we plan to charge and why. For missing items, you have ${t.missing_grace_days} day${t.missing_grace_days === 1 ? "" : "s"} to return them before we charge.`,
              `If you have a question or dispute, contact us first (${sec(17)}) so we can sort it out quickly.`,
            ],
      },
    ],
  });
  sections.push({
    heading: "4. Using and caring for the Equipment",
    blocks: [
      { p: "You agree to:" },
      {
        list: [
          "Use the Equipment only to pack and move household or office belongings.",
          `Not overload totes${t.dolly_cents !== null ? " or dollies" : ""}, or stack totes higher than is safe.`,
          "Not put hazardous, flammable, wet, perishable or illegal items in the totes.",
          `Not write on the totes or put tape, stickers or labels on them${p.tracksTotes ? ", and not remove or cover our labels or QR codes" : ""}.`,
          "Keep the Equipment in your possession and control, and protect it from weather. Equipment left outside is at your risk.",
          ...(extras.length ? [`Use ${extrasText} responsibly and handle them safely.`] : []),
        ],
      },
    ],
  });
  sections.push({
    heading: "5. Delivery and pickup",
    blocks: [
      {
        list: [
          "You, or someone you authorize, will give us clear, safe access to the delivery and pickup addresses at the times we agree.",
          `On the pickup date, totes must be empty, with lids closed, and stacked in one easy-to-reach place${extras.length ? `, with ${extrasText} alongside` : ""}.`,
          ...(p.tracksTotes ? ["We scan each tote's QR code at delivery and pickup to keep track of the Equipment on your rental."] : []),
        ],
      },
    ],
  });
  sections.push({
    heading: "6. Liability waiver and limit of liability",
    blocks: [
      { p: `You understand that packing, lifting and moving carry real risks, including damage to property and injury. ${we} is not responsible for:` },
      {
        list: [
          "Damage to or loss of your belongings while packing, moving, transporting or storing them.",
          "Injuries that happen while using the Equipment.",
          "Totes that are stacked, loaded or secured improperly.",
        ],
      },
      { p: `To the fullest extent the law allows, ${we}'s total liability under this Agreement is limited to the amount you paid for the rental.` },
      ...(t.dolly_cents !== null
        ? [
            {
              p: `Dollies. Where dollies are provided, ${we} is not liable for accidents, personal injury, property damage or loss from their use, including injuries to you, your helpers, guests or anyone else, and damage to anything moved with them. You use dollies entirely at your own risk.`,
            },
          ]
        : []),
    ],
  });
  sections.push({
    heading: "7. We don't do the moving",
    blocks: [{ p: `${we} does not pack, load, transport or unload your belongings. After delivery, you are fully responsible for everything involving the Equipment until we pick it up.` }],
  });
  const feeRows: [string, string][] = [
    ["Damaged tote", `${usd(t.damaged_tote_cents)} per tote`],
    ["Missing or unreturned tote", `${usd(t.missing_tote_cents)} per tote`],
  ];
  if (t.lid_cents !== null) feeRows.push(["Missing or damaged lid", `${usd(t.lid_cents)} per lid`]);
  if (t.dolly_cents !== null) feeRows.push(["Missing or damaged dolly", `${usd(t.dolly_cents)} per dolly`]);
  if (t.blanket_cents !== null) feeRows.push(["Missing or damaged moving blanket", `${usd(t.blanket_cents)} per blanket`]);
  sections.push({
    heading: "8. Missing or damaged Equipment",
    blocks: [
      {
        p: "You agree to return all Equipment in the condition you received it, apart from normal wear and tear. You are responsible for every item delivered until we pick it up. These fees apply to items that are missing or damaged beyond normal wear:",
      },
      { table: { head: ["Item", "Fee"], rows: feeRows } },
      { p: `We decide whether an item is damaged beyond normal wear after inspecting it, and we will tell you what we found. Fees are charged as described in ${sec(3)}.` },
    ],
  });
  sections.push({
    heading: "9. Late return and failed pickup",
    blocks: [
      {
        list: [
          `Equipment that isn't ready on the pickup date is charged ${usd(t.extra_week_cents)} per extra week, or part of a week, until it is ready.`,
          "If we can't deliver or pick up because the location is inaccessible, the address you gave us is wrong, or no one is there at the agreed time, a return-trip fee may apply. We will tell you the amount before charging it.",
        ],
      },
    ],
  });
  const cancelRows: [string, string][] = [[`More than ${hours(t.full_refund_hours)} before delivery`, "Full refund"]];
  if (t.full_refund_hours > 0) cancelRows.push([`Within ${hours(t.full_refund_hours)} of delivery`, t.partial_refund_pct > 0 ? `${t.partial_refund_pct}% refund` : "No refund"]);
  cancelRows.push(["On the delivery day", "No refund"]);
  sections.push({
    heading: "10. Cancelling and rescheduling",
    blocks: [
      { table: { head: ["When you cancel", "Refund"], rows: cancelRows } },
      { p: `You can reschedule at no charge up to ${hours(t.reschedule_hours)} before delivery, subject to availability.` },
    ],
  });
  sections.push({
    heading: "11. Indemnification",
    blocks: [
      {
        p: `You agree to indemnify and hold harmless ${p.legalName} and its owners, members, managers, employees and agents from any claims, losses, damages or expenses, including reasonable attorney's fees, that arise from your use of the Equipment, your breach of this Agreement, or the acts of anyone you allow to use the Equipment.`,
      },
    ],
  });
  sections.push({
    heading: "12. Access",
    blocks: [
      {
        p: "You are responsible for giving us safe, legal access to the delivery and pickup locations, including any building permission, parking, gate codes or elevator reservations. We are not responsible for delays, or for not being able to deliver or pick up, because of conditions at those locations that we don't control.",
      },
    ],
  });
  sections.push({
    heading: "13. Events outside anyone's control",
    blocks: [
      {
        p: "Neither of us is liable for delays or failure to perform caused by events beyond reasonable control, including severe weather, natural disasters, government orders, road closures or public emergencies. If that happens, we will work with you to reschedule.",
      },
    ],
  });
  sections.push({
    heading: "14. Communications",
    blocks: [
      {
        p: "By booking, you agree that we may contact you by email, phone call or text message about your order, including confirmations, delivery and pickup reminders, and notices of any charges. Message and data rates may apply. You can opt out of non-essential messages at any time.",
      },
    ],
  });
  sections.push({
    heading: "15. Electronic signature",
    blocks: [
      {
        p: "You agree that checking the agreement box and typing your name when you book is your electronic signature, and that it has the same legal effect as a handwritten signature. We keep a record of the Agreement you signed, including the date and time you signed it.",
      },
    ],
  });
  sections.push({
    heading: "16. General terms",
    blocks: [
      {
        list: [
          state
            ? `Governing law. This Agreement is governed by the laws of the State of ${state}. Any dispute will be handled in the state or federal courts ${county ? `located in ${county}, ${state}` : `of ${state}`}.`
            : "Governing law. This Agreement is governed by the laws of the state where we deliver the Equipment, and any dispute will be handled in the courts of that state.",
          "Severability. If any part of this Agreement is found unenforceable, the rest stays in effect.",
          "Entire agreement. This Agreement is the full agreement between you and us about the rental and replaces any earlier discussions. We may update these terms for future bookings; the version you signed applies to your order.",
          ...(net?.blocks.length
            ? [
                `Order of precedence. If ${net.name}'s Rental Terms and the Standard Terms conflict, ${net.name}'s Rental Terms control. Where ${net.name}'s Rental Terms are silent or don't cover something, the Standard Terms apply and fill the gap. Either way, your card-on-file authorization and our notice promise in ${sec(3)} and your electronic signature in ${sec(15)} stay in effect as written here.`,
              ]
            : []),
        ],
      },
    ],
  });
  sections.push({
    heading: "17. Contact",
    blocks: [{ list: [partyLine(p), ...(p.email ? [`Email: ${p.email}`] : []), ...(p.phone ? [`Phone: ${p.phone}`] : [])] }],
  });

  return {
    title: `${we} Rental Agreement`,
    party: partyLine(p),
    subtitle: "Rental Agreement, Terms of Service and Cancellation Policy",
    effective: `Effective ${longDate(p.effectiveDate)}`,
    intro: `This Rental Agreement ("Agreement") is between ${partyLine(p)} ("${we}," "we," "us") and the person booking the rental ("Customer," "you"). By booking and using our services, you agree to these terms in full.${
      net?.blocks.length ? ` It has two parts: ${net.name}'s Rental Terms, which apply first, and the Standard Terms, which cover everything else (see ${sec(16)}, "Order of precedence").` : ""
    }`,
    sections,
  };
}

/** Plain text, for previews and emails. */
export function agreementPlainText(doc: AgreementDoc): string {
  const out = [doc.title, doc.party, doc.subtitle, doc.effective, "", doc.intro];
  for (const s of doc.sections) {
    out.push("", s.heading);
    for (const b of s.blocks) {
      if ("p" in b) out.push(b.p);
      else if ("list" in b) b.list.forEach((x) => out.push(`• ${x}`));
      else if ("steps" in b) b.steps.forEach((x, i) => out.push(`${i + 1}. ${x}`));
      else b.table.rows.forEach(([a, c]) => out.push(`${a}: ${c}`));
    }
  }
  return out.join("\n");
}

/** A typed signature: at least two letters, not just whitespace or symbols. */
export function validSignature(name: string): boolean {
  return (name.match(/\p{L}/gu) ?? []).length >= 2;
}

/**
 * A fee as written in a signed agreement's fee table ("Damaged tote" →
 * "$15 per tote" → 1500). Null when the row isn't there or doesn't parse:
 * charge what the customer agreed to, never what the business set later.
 */
export function signedFeeCents(doc: unknown, item: string): number | null {
  const sections = (doc as AgreementDoc | null)?.sections;
  if (!Array.isArray(sections)) return null;
  for (const s of sections) {
    for (const b of s?.blocks ?? []) {
      if (!b || typeof b !== "object" || !("table" in b)) continue;
      const row = b.table?.rows?.find((r) => Array.isArray(r) && r[0] === item);
      const m = row?.[1]?.match(/^\$(\d{1,6})(?:\.(\d{2}))?\b/);
      if (m) return Number(m[1]) * 100 + Number(m[2] ?? 0);
    }
  }
  return null;
}
