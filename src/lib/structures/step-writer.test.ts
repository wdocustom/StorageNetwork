import { describe, expect, it } from "vitest";
import type { BuildStep } from "@/lib/structures/build-steps";
import { checkAnswer, checkWording, checkWritings, numbersIn, questionPrompt } from "@/lib/structures/step-writer";

const step: BuildStep = {
  id: "wall-front",
  phase: "walls",
  title: "Frame and raise the front wall",
  instructions: ["Nail the studs (7' 8-5/8\") between the plates, two 16d nails through each plate.", "Brace it plumb."],
  checks: ["Square: diagonals 12' 9-7/16\" both ways."],
  adds: [],
  parts: [{ mark: "AD", label: "End stud", qty: 2, length: 92.625, stock: "2x4", cut: { kind: "square" } }],
  materials: [],
  fastenings: [],
  treated: false,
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

  it("refuses a rewrite that swaps, adds or drops a kind of fastener", () => {
    const base = "Brace it plumb.";
    expect(checkWording(step, { instructions: ["Screw the 7' 8-5/8\" studs between the plates, two 16d screws through each plate.", base] })).toBeNull();
    expect(checkWording(step, { instructions: ["Fit the 7' 8-5/8\" studs between the plates, two 16d into each.", base] })).toBeNull();
    expect(checkWording(step, { instructions: [step.instructions[0], "Brace it plumb and bolt it down."] })).toBeNull();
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

describe("questions about a step", () => {
  it("keeps an answer that only uses the step's numbers", () => {
    expect(checkAnswer("10 × 12 ft shed", step, "Cut the studs to 7' 8-5/8\" and nail two 16d through each plate.")).toContain("8-5/8");
  });
  it("refuses an answer with a number of its own", () => {
    expect(checkAnswer("10 × 12 ft shed", step, "Use 3-1/2\" screws every 6 inches.")).toBeNull();
    expect(checkAnswer("10 × 12 ft shed", step, "")).toBeNull();
  });
  it("asks from the step's facts", () => {
    const p = questionPrompt("10 × 12 ft shed", step, "Which way do the studs face?");
    expect(p).toContain("Frame and raise the front wall");
    expect(p).toContain("AD: 2 × End stud");
    expect(p).toContain("Which way do the studs face?");
  });
});
