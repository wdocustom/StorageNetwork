import { describe, expect, it } from "vitest";
import { addRun } from "@/lib/structures/designer/edits";
import { frameStructure } from "@/lib/structures/framing";
import { PRESETS } from "@/lib/structures/presets";
import { ProjectFieldsSchema, canBook, customerBasics, projectHeadline, projectStatus } from "@/lib/structures/projects";
import type { StructureSpec } from "@/lib/structures/spec";

const preset = (id: keyof typeof PRESETS) => structuredClone(PRESETS[id]) as StructureSpec;

describe("project fields", () => {
  it("cleans blanks to null and lower-cases the email", () => {
    const r = ProjectFieldsSchema.parse({ name: " Smith coop ", customerName: "  ", customerEmail: " Pat@Example.COM ", siteZip: "", price: 4200 });
    expect(r).toMatchObject({ name: "Smith coop", customerName: null, customerEmail: "pat@example.com", siteZip: null, price: 4200 });
  });
  it("needs a name, a real email, a 5-digit ZIP and a price above zero", () => {
    expect(ProjectFieldsSchema.safeParse({ name: " " }).success).toBe(false);
    expect(ProjectFieldsSchema.safeParse({ name: "a", customerEmail: "nope" }).success).toBe(false);
    expect(ProjectFieldsSchema.safeParse({ name: "a", siteZip: "123" }).success).toBe(false);
    expect(ProjectFieldsSchema.safeParse({ name: "a", price: 0 }).success).toBe(false);
    expect(ProjectFieldsSchema.safeParse({ name: "a", price: null }).success).toBe(true);
  });
});

describe("project status", () => {
  it("runs not sent → sent → booking started → booked", () => {
    expect(projectStatus({ sharedAt: null, leadId: null, depositPaid: false })).toBe("draft");
    expect(projectStatus({ sharedAt: "2026-12-01", leadId: null, depositPaid: false })).toBe("sent");
    expect(projectStatus({ sharedAt: null, leadId: "l", depositPaid: false })).toBe("booking");
    expect(projectStatus({ sharedAt: "2026-12-01", leadId: "l", depositPaid: true })).toBe("booked");
  });
  it("books only with a price", () => {
    expect(canBook({ price: null })).toBe(false);
    expect(canBook({ price: 1500 })).toBe(true);
  });
});

describe("the customer's basics", () => {
  it("keeps what they're getting and drops the framing detail", () => {
    const spec = preset("shed-10x12");
    const basics = customerBasics(spec, frameStructure(spec));
    const labels = basics.flatMap((s) => s.rows.map((r) => r.label));
    expect(labels).toEqual(expect.arrayContaining(["Building", "Footprint", "Style", "Roofing", "Siding", "Foundation"]));
    for (const hidden of ["Studs", "Floor joists", "Rafters", "Sheathing", "House wrap", "Snow", "Wind", "Walls"]) expect(labels).not.toContain(hidden);
    expect(basics.find((s) => s.id === "size")?.title).toBe("The building");
  });
  it("shows a coop's flock and run", () => {
    const spec = addRun(preset("coop-8x8"));
    const basics = customerBasics(spec, frameStructure(spec));
    expect(basics.map((s) => s.id)).toEqual(expect.arrayContaining(["flock", "run"]));
    const flock = basics.find((s) => s.id === "flock")!.rows.map((r) => r.label);
    expect(flock).toContain("Birds");
    expect(flock).not.toContain("Vents");
  });
  it("names the project's building in a short line", () => {
    expect(projectHeadline(preset("shed-10x12"))).toBe("Shed, 10 × 12 ft");
  });
});
