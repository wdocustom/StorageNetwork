import { describe, expect, it } from "vitest";
import type { BuildStep } from "@/lib/structures/build-steps";
import { checkWording, checkWritings, numbersIn } from "@/lib/structures/step-writer";

const step: BuildStep = {
  id: "wall-front",
  phase: "walls",
  title: "Frame and raise the front wall",
  instructions: ["Nail the studs (7' 8-5/8\") between the plates, two 16d nails through each plate.", "Brace it plumb."],
  checks: ["Square: diagonals 12' 9-7/16\" both ways."],
  adds: [],
  parts: [{ mark: "AD", label: "End stud", qty: 2, length: 92.625 }],
  materials: [],
};

describe("step wording gate", () => {
  it("reads numbers, fractions included", () => {
    expect(numbersIn(`7' 8-5/8" at 16" on 2×4`)).toEqual(["7", "8", "5/8", "16", "2", "4"]);
  });

  it("keeps a rewrite with the same numbers", () => {
    const ok = checkWording(step, {
      instructions: ["Set the 7' 8-5/8\" studs between the plates and drive two 16d nails through each plate into every stud.", "Brace the wall plumb before you let go."],
      tip: "Crown every stud the same way.",
    });
    expect(ok?.instructions[0]).toContain("8-5/8");
    expect(ok?.tip).toBe("Crown every stud the same way.");
  });

  it("refuses a changed, dropped or invented number", () => {
    const base = "Brace it plumb.";
    expect(checkWording(step, { instructions: ["Nail the 7' 8-1/2\" studs, two 16d nails.", base] })).toBeNull();
    expect(checkWording(step, { instructions: ["Nail the studs between the plates.", base] })).toBeNull();
    expect(checkWording(step, { instructions: ["Nail the 7' 8-5/8\" studs, two 16d nails, 3 per plate.", base] })).toBeNull();
  });

  it("refuses a different number of instructions", () => {
    expect(checkWording(step, { instructions: [step.instructions[0]] })).toBeNull();
  });

  it("drops a tip with a number of its own, keeps the rest", () => {
    const ok = checkWording(step, { instructions: step.instructions, tip: "Use 3\" screws." });
    expect(ok).not.toBeNull();
    expect(ok?.tip).toBeUndefined();
  });

  it("takes what passes from a whole answer", () => {
    expect(checkWritings([step], { steps: [{ id: "wall-front", instructions: step.instructions }, { id: "nope", instructions: [] }] })).toEqual({ "wall-front": { instructions: step.instructions } });
    expect(checkWritings([step], "garbage")).toEqual({});
  });
});
