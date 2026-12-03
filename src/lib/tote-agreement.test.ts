import { describe, it, expect } from "vitest";
import { agreementPlainText, buildAgreement, resolveTerms, validSignature, DEFAULT_TERMS, type AgreementParty } from "./tote-agreement";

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
