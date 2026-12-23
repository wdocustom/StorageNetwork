import { describe, it, expect } from "vitest";
import { agreementPlainText, buildAgreement, networkTermsBlocks, resolveTerms, signedFeeCents, validSignature, DEFAULT_TERMS, type AgreementParty } from "./tote-agreement";

const party: AgreementParty = {
  legalName: "Acme Moving LLC",
  dba: "Storage Network Omaha",
  state: "ne",
  county: "Douglas County",
  email: "hi@acme.example",
  phone: "(402) 555-0100",
  cardOnFile: true,
  tracksTotes: false,
  effectiveDate: "2026-11-01",
};

describe("rental agreement template", () => {
  it("fills in the business, its state and county", () => {
    const text = agreementPlainText(buildAgreement(party, DEFAULT_TERMS));
    expect(text).toContain("Acme Moving LLC d/b/a Storage Network Omaha");
    expect(text).toContain("laws of the State of Nebraska");
    expect(text).toContain("courts located in Douglas County, Nebraska");
    expect(text).toContain("Effective November 1, 2026");
    expect(text).toContain("Phone: (402) 555-0100");
  });

  it("only mentions dollies, blankets and QR codes when the business uses them", () => {
    const plain = agreementPlainText(buildAgreement(party, DEFAULT_TERMS));
    expect(plain).not.toMatch(/dolly|dollies|blanket|QR/i);
    const full = agreementPlainText(buildAgreement({ ...party, tracksTotes: true }, { ...DEFAULT_TERMS, dolly_cents: 10000, blanket_cents: 1000 }));
    expect(full).toContain("Missing or damaged dolly: $100 per dolly");
    expect(full).toContain("Missing or damaged moving blanket: $10 per blanket");
    expect(full).toContain("QR code");
  });

  it("uses the business's own fees and cancellation policy", () => {
    const t = { ...DEFAULT_TERMS, extra_week_cents: 4999, full_refund_hours: 72, partial_refund_pct: 25 };
    const text = agreementPlainText(buildAgreement(party, t));
    expect(text).toContain("$49.99");
    expect(text).toContain("More than 72 hours before delivery: Full refund");
    expect(text).toContain("Within 72 hours of delivery: 25% refund");
  });

  it("says invoice, not card on file, when the business doesn't take cards", () => {
    const text = agreementPlainText(buildAgreement({ ...party, cardOnFile: false }, DEFAULT_TERMS));
    expect(text).not.toContain("card on file");
    expect(text).toContain("invoice");
  });

  it("falls back to defaults for missing or out-of-range terms", () => {
    expect(resolveTerms({ extra_week_cents: -5, partial_refund_pct: 500 })).toEqual(DEFAULT_TERMS);
    expect(resolveTerms({ dolly_cents: 8000 }).dolly_cents).toBe(8000);
  });

  it("needs a real typed name to sign", () => {
    expect(validSignature("Pat Doe")).toBe(true);
    expect(validSignature("  . ")).toBe(false);
    expect(validSignature("x")).toBe(false);
  });
});

describe("card on file", () => {
  it("authorizes storing and charging the card, only for the listed fees, with notice first", () => {
    const text = agreementPlainText(buildAgreement(party, DEFAULT_TERMS));
    expect(text).toContain('you authorize us to save the card you pay with, through Stripe, as a payment method on file with Storage Network Omaha ("card on file")');
    expect(text).toContain("for the following amounts only");
    expect(text).toContain("at least 48 hours after the notice");
    expect(text).toContain("does not cancel amounts you already owe");
  });

  it("isn't there for businesses that don't take cards", () => {
    expect(agreementPlainText(buildAgreement({ ...party, cardOnFile: false }, DEFAULT_TERMS))).not.toContain("card on file");
  });
});

describe("network terms", () => {
  const net = { name: "BlackCrate Co", terms: "Totes are delivered curbside only.\n\n- No pets in totes.\n- Lids stay on." };

  it("put the network's terms first and say the standard terms fill the gaps", () => {
    const doc = buildAgreement({ ...party, network: net }, DEFAULT_TERMS);
    expect(doc.sections[0].heading).toBe("BlackCrate Co Rental Terms (these apply first)");
    expect(doc.sections[1].heading).toBe("1. What we provide");
    const text = agreementPlainText(doc);
    expect(text).toContain("Totes are delivered curbside only.");
    expect(text).toContain("• No pets in totes.");
    expect(text).toContain("If BlackCrate Co's Rental Terms and the Standard Terms conflict, BlackCrate Co's Rental Terms control.");
    expect(text).toContain("the Standard Terms apply and fill the gap");
    expect(doc.intro).toContain("It has two parts");
  });

  it("leave the agreement as it was when the network has no terms", () => {
    const plain = buildAgreement(party, DEFAULT_TERMS);
    expect(buildAgreement({ ...party, network: { name: "BlackCrate Co", terms: "  " } }, DEFAULT_TERMS)).toEqual(plain);
    expect(agreementPlainText(plain)).not.toContain("Order of precedence");
  });

  it("split pasted terms into paragraphs and lists", () => {
    expect(networkTermsBlocks("One\nline.\r\n\r\n* a\n* b")).toEqual([{ p: "One line." }, { list: ["a", "b"] }]);
  });
});

describe("signed fees", () => {
  it("read the fee the customer signed for", () => {
    expect(signedFeeCents(buildAgreement(party, { ...DEFAULT_TERMS, damaged_tote_cents: 2250 }), "Damaged tote")).toBe(2250);
    expect(signedFeeCents(buildAgreement(party, DEFAULT_TERMS), "Damaged tote")).toBe(1500);
    expect(signedFeeCents(null, "Damaged tote")).toBeNull();
    expect(signedFeeCents({ sections: [] }, "Damaged tote")).toBeNull();
  });
});

describe("lid fee and two extra-week rates", () => {
  const text = (raw: unknown) => agreementPlainText(buildAgreement(party, resolveTerms(raw)));

  it("leaves the agreement as it was until they're set", () => {
    const t = text({ extra_week_cents: 2500 });
    expect(t).toContain("past the pickup date costs $25, unless we agree to a different extension in writing.");
    expect(t).not.toMatch(/lid"|per lid|before your pickup date costs/);
  });

  it("writes both rates and the lid fee in", () => {
    const raw = { extra_week_cents: 2500, extra_week_advance_cents: 1500, lid_cents: 1200 };
    const t = text(raw);
    expect(t).toContain("arrange with us before your pickup date costs $15");
    expect(t).toContain("without arranging it with us first costs $25");
    expect(signedFeeCents(buildAgreement(party, resolveTerms(raw)), "Missing or damaged lid")).toBe(1200);
  });
});
