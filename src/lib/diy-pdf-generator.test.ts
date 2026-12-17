import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { generateDIYPlan } from "@/app/actions/generate-plan";
import { generateBuildManifest } from "@/lib/buildEngine";
import { decodeTotePlanDesign } from "@/lib/tote-plans";
import { generateDIYPDF, groupBoards, pdfText } from "./diy-pdf-generator";

const plan = (code: string) => generateDIYPlan(decodeTotePlanDesign(code)!);

describe("generateDIYPlan — sideways", () => {
  it("builds 2-wide modules with 20\" rails, and every cut fits an 8' board", async () => {
    const p = await plan("H4x4wts");
    expect(p.name).toBe("4×4 Sideways Tote Organizer");
    expect(p.dimensions).toMatchObject({ totalWidth: '130"', depth: '20"' });
    expect(p.moduleTypes).toHaveLength(1);
    expect(p.moduleTypes[0]).toMatchObject({ cols: 2, count: 2, sideways: true, widthIn: 65 });
    expect(p.moduleTypes[0].parts.find((x) => x.name === "Rail")).toMatchObject({ qty: 16, length: '20"' });
    expect(Math.max(...p.cutBoards.flatMap((b) => b.cuts.map((c) => c.length)))).toBeLessThanOrEqual(96);
    expect(p.cutBoards.every((b) => b.remainder >= 0)).toBe(true);
    // 20" rails: 4 per ripped half, 8 per board
    expect(p.railBoards).toMatchObject({ boards: 5, rails: 32, braces: 8 });
    expect(p.railBoards.groups).toEqual([{ boards: 5, pieceLength: 20, perHalf: 4, rails: 32, braces: 8 }]);
    // two 65" × 20" worktop pieces come out of one 4×8 sheet
    expect(p.shoppingList.find((i) => i.name === "Plywood")?.qty).toBe(1);
  });

  it("writes the guide's steps for the sideways frame", async () => {
    const p = await plan("H2x3ts");
    const steps = p.moduleTypes[0].steps;
    const rip = steps.find((s) => s.id === "rip-rails")!.instruction;
    expect(rip).toContain('crosscut each strip into (4) rails at 20"');
    expect(rip).toContain("Every 2×4 gives you 8 rails");
    expect(steps.find((s) => s.id === "cut-plates")!.instruction).toContain('65"');
    expect(steps.find((s) => s.id === "attach-top")!.instruction).toContain('65" × 20"');
    expect(steps.find((s) => s.id === "attach-top-plates")!.instruction).toContain('30-1/4"');
  });

  it("keeps standard and sideways rails apart in a mixed design", async () => {
    const p = await plan("H4x4t.H2x4ts");
    expect(p.railBoards.groups).toEqual([
      { boards: 6, pieceLength: 30, perHalf: 3, rails: 32, braces: 4 },
      { boards: 3, pieceLength: 20, perHalf: 4, rails: 16, braces: 4 },
    ]);
    expect(p.dimensions.depth).toBe('30"');
  });

  it("labels rails by their top edge from the bottom of the upright, never from the floor", async () => {
    const pdf = generateDIYPDF({ plan: await plan("H4x4wt"), snapshots: {} }).output();
    expect(pdf).toContain("rail tops from upright bottom".toUpperCase());
    // (PDF strings escape parentheses)
    expect(pdf).toMatch(/First rail, top edge \\\(from upright bottom\\\)/);
    expect(pdf).not.toMatch(/from floor/i);
    expect(pdf).not.toContain('17-1/4"');
  });

  it("renders the PDF", async () => {
    const p = await plan("H4x4wts");
    const pdf = generateDIYPDF({ plan: p, snapshots: {} }).output();
    expect(pdf.length).toBeGreaterThan(1000);
  });
});

describe("generateDIYPlan", () => {
  it("cuts exactly the boards the build engine counts, for every module", async () => {
    for (const code of ["H4x4wt", "H6x6t", "H2x4t.H2x2t.H2x4t", "H9x10t", "G4x8w", "H4x4wts", "G5x8s"]) {
      const p = await plan(code);
      // uprights + plates (packed) and rail boards add up to the engine's 2×4 total
      expect(p.cutBoards.length + p.railBoards.boards).toBe(p.totals.boards);
      // every cut is labeled with the modules it's for ("A, C Upright")
      const labels = new Set(p.cutBoards.flatMap((b) => b.cuts.map((c) => c.label.replace(/ \S+$/, ""))));
      const typeLabels = p.moduleTypes.map((t) => (t.label.length > 12 ? `${t.moduleNames[0]}…` : t.label));
      expect([...labels].sort()).toEqual(typeLabels.sort());
    }
  });

  it("splits into the same modules as the installer cut plans", async () => {
    for (const code of ["H6x6t", "H9x10t", "H2x4t.H2x2t.H2x4t"]) {
      const design = decodeTotePlanDesign(code)!;
      const p = await generateDIYPlan(design);
      // Plywood-mode engine run: same module split rules, and it stacks tiers
      const manifest = generateBuildManifest(
        design.units.map((u) => ({
          ...u,
          unitType: "standard" as const,
          orientation: "standard" as const,
          hasTotes: true,
          price: 0,
          totalW: 0,
          totalH: 0,
          depth: 30,
          desc: "",
        })),
      );
      const engine = manifest.cut_plan_visuals.map((m) => `${m.cols}x${m.rows}`).sort();
      const ours = p.units.flatMap((u) => u.modules.map((m) => `${m.cols}x${m.rows}`)).sort();
      expect(ours).toEqual(engine);
    }
  });

  it("covers the conditional caster and top steps only when configured", async () => {
    const ids = (p: Awaited<ReturnType<typeof plan>>) => p.moduleTypes[0].steps.map((s) => s.id);
    expect(ids(await plan("H3x3wt"))).toEqual(expect.arrayContaining(["attach-casters", "attach-top"]));
    const bare = ids(await plan("H3x3"));
    expect(bare).not.toContain("attach-casters");
    expect(bare).not.toContain("attach-top");
  });

  it("adds joining, worktop and anchoring steps for a big wall", async () => {
    const p = await plan("H6x6t"); // 150" × 104" wall
    expect(p.moduleTypes.map((t) => `${t.letter}:${t.cols}x${t.rows}`)).toEqual(["A:4x6", "B:2x6"]);
    // The worktop spans both modules, so it moves out of the module steps
    expect(p.moduleTypes.every((t) => !t.steps.some((s) => s.id === "attach-top"))).toBe(true);
    expect(p.units[0].assemblySteps.map((s) => s.id)).toEqual(["join-tier-1", "attach-unit-top", "anchor-to-wall"]);
    const top = p.units[0].assemblySteps.find((s) => s.id === "attach-unit-top")!;
    expect(top.instruction).toContain("2 pieces"); // 130-1/2" is wider than one sheet
  });

  it("stacks tiers in order, casters after the bottom join, and never anchors a rolling unit", async () => {
    const p = await plan("H8x8w");
    expect(p.units[0].assemblySteps.map((s) => s.id)).toEqual(["join-tier-1", "attach-unit-casters", "stack-tier-2", "join-tier-2"]);
    // 8 wide (183") → 8 casters = 2 four-packs; modules carry none of their own
    expect(p.moduleTypes.every((t) => !t.steps.some((s) => s.id === "attach-casters"))).toBe(true);
    expect(p.shoppingList.find((i) => i.name === "Caster Kits")?.qty).toBe(2);
    expect(p.shoppingList.find((i) => i.name === '1/4" × 1" Structural Screws')?.detail).toMatch(/^32 /);
  });

  it("gives a 6-wide rolling unit 6 casters under uprights, listed by position", async () => {
    const p = await plan("H6x4w"); // 138"
    const step = p.units[0].assemblySteps.find((s) => s.id === "attach-unit-casters")!;
    expect(step.materials[0]).toMatchObject({ name: '5" Swivel Casters', qty: "6" });
    expect(step.instruction).toContain('3/4", 68-1/4" and 137-1/4"');
    expect(p.shoppingList.find((i) => i.name === "Caster Kits")).toMatchObject({ qty: 2 });
  });

  it("keeps 4 corner casters inside the module build for units up to 4 wide", async () => {
    const p = await plan("H4x4w");
    const casters = p.moduleTypes[0].steps.find((s) => s.id === "attach-casters")!;
    expect(casters.materials.map((m) => [m.qty, m.name])).toEqual([
      ["4", '5" Swivel Casters'],
      ["16", '1/4" × 1" Structural Screws'],
    ]);
    expect(p.units[0].assemblySteps.some((s) => s.id === "attach-unit-casters")).toBe(false);
  });

  it("links hardware to where installers buy it", async () => {
    const p = await plan("H6x4wt");
    const byName = Object.fromEntries(p.shoppingList.map((i) => [i.name, i]));
    expect(byName["Caster Kits"]).toMatchObject({ url: "https://amzn.to/4rPMxf6", store: "Amazon" });
    expect(byName['#9 × 3" Star-Drive Screws']).toMatchObject({ url: "https://amzn.to/3OEWiho", store: "Amazon" });
    expect(byName['#9 × 1-5/8" Star-Drive Screws']).toMatchObject({ url: "https://amzn.to/46xZ664", store: "Amazon" });
    expect(byName["Totes"].url).toBeUndefined();
  });

  it("gives short single-module units no extra assembly steps", async () => {
    const p = await plan("H2x4t.H2x2t.H2x4t");
    expect(p.units.every((u) => u.assemblySteps.length === 0)).toBe(true);
  });

  it("anchors any tall stationary unit, even a single module", async () => {
    const p = await plan("H4x6t"); // 101-1/2" tall, one module
    expect(p.units[0].assemblySteps.map((s) => s.id)).toEqual(["anchor-to-wall"]);
    expect(p.moduleTypes[0].steps.some((s) => s.id === "attach-top")).toBe(true);
  });

  it("builds every module with 2×4 rails and 2×4 back braces, never plywood strips", async () => {
    for (const code of ["H4x4wt", "H6x6t", "G4x8w"]) {
      const p = await plan(code);
      for (const t of p.moduleTypes) {
        const ids = t.steps.map((s) => s.id);
        expect(ids.indexOf("install-back-supports")).toBe(ids.indexOf("attach-top-plates") + 1);
        const rip = t.steps.find((s) => s.id === "rip-rails")!;
        expect(rip.title).toBe("Rip the 2×4 Rails");
        expect(rip.instruction).toContain('1-9/16"');
        const ladders = t.steps.find((s) => s.id === "build-ladders")!;
        expect(ladders.screwType?.label).toBe('#9 × 3" Star Drive');
        expect(ladders.materials.find((m) => m.name === '#9 × 3" Screws')?.qty).toBe(String(t.cols * t.rows * 2 * 4));
        expect(t.parts.map((x) => x.name)).toEqual(
          t.hasTop ? ["Upright", "Plate", "Rail", "Back Brace", "Worktop"] : ["Upright", "Plate", "Rail", "Back Brace"],
        );
      }
      expect(JSON.stringify(p)).not.toMatch(/plywood (rail|strip|back)/i);
    }
  });

  it("marks rail top edges 16 inches apart from 13 inches and uses full studs at 6 high", async () => {
    const four = (await plan("H4x4")).moduleTypes[0];
    expect(four.steps.find((s) => s.id === "mark-posts")!.instruction).toContain('13", 29", 45" and 61"');
    expect(four.steps.find((s) => s.id === "cut-uprights")!.instruction).toContain('63-1/2"');
    const six = (await plan("H4x6")).moduleTypes[0];
    expect(six.steps.find((s) => s.id === "cut-uprights")!.instruction).toContain("no cut needed");
    expect(six.parts[0].length).toContain("full stud");
  });

  it("counts rail boards at 6 pieces per board (rails + back braces) and only buys plywood for worktops", async () => {
    const p = await plan("H4x4");
    expect(p.railBoards).toMatchObject({ boards: 6, rails: 32, braces: 4 }); // 36 pieces
    expect(p.shoppingList.some((i) => i.name === "Plywood")).toBe(false);
    expect(p.shoppingList.some((i) => i.name.includes('1-5/8"'))).toBe(false);
    const withTop = await plan("H4x4t");
    expect(withTop.shoppingList.find((i) => i.name === "Plywood")?.qty).toBe(1);
  });

  it("notes each module type's braces: uncut pieces across the next upright, plate to plate at 1 high", async () => {
    const p = await plan("H2x4t.H2x2t.H2x4t"); // Indiana Joe: 4-high ends, 2-high middle
    const braceNote = p.plywoodNotes.find((n) => n.startsWith("Back braces:"))!;
    // 2 bays: opposite corners only (both ends would cross the middle upright)
    expect(braceNote).toContain('Modules A, C: 4 at 30" (no cut), about 30° from the plate in the next bay across the first upright');
    expect(braceNote).toContain('Module B: 2 at 30" (no cut)');
    expect(braceNote).toContain("every brace screw lands on a plate or an upright");
    const b = p.moduleTypes.find((t) => t.rows === 2)!;
    expect(b.parts.find((x) => x.name === "Back Brace")).toMatchObject({ qty: 2, length: '30"' });
    const one = (await plan("H3x1w")).moduleTypes[0];
    expect(one.steps.find((s) => s.id === "install-back-supports")!.instruction).toContain("across the next upright at mid-height, up to the top plate");
  });

  it("resolves every template token in the text customers read", async () => {
    const p = await plan("H9x10t");
    const text = JSON.stringify([p.moduleTypes, p.units]);
    expect(text).not.toMatch(/OPENING_SPAN|PLATE_LENGTH|UPRIGHT_HEIGHT|UPRIGHT_CUT|UPRIGHT_DETAIL|RAIL_MARKS|BACK_BRACE_EXTRA|_QTY|RAIL_LENGTH|UNIT_WIDTH/);
  });
});

describe("generateDIYPDF", () => {
  it("gives every step of every module type its own page", async () => {
    const p = await plan("H2x4t.H2x2t.H2x4t");
    const steps = p.moduleTypes.reduce((s, t) => s + t.steps.length, 0);
    const doc = generateDIYPDF({ plan: p, snapshots: {} });
    // cover + before-you-start + system + cut plan + a section intro per type + one page per step
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(4 + p.moduleTypes.length + steps);
  });

  it("stamps the buyer's license line on the cover and every page", async () => {
    const p = await plan("H4x4wt");
    const line = "Licensed to judy@example.com · Order SN-3F9A2C1B";
    const doc = generateDIYPDF({ plan: p, snapshots: {}, licensedTo: line });
    const pages = doc.getNumberOfPages();
    const hits = doc.output().split("judy@example.com").length - 1;
    expect(hits).toBe(pages); // cover line + a footer on every page after it
    expect(generateDIYPDF({ plan: p, snapshots: {} }).output()).not.toContain("Licensed to");
  });

  it("links to the 3D guide and to building another plan, never to a paid upgrade", async () => {
    const p = await plan("H4x4wt");
    const out = generateDIYPDF({
      plan: p,
      snapshots: {},
      links: {
        guideUrl: "https://x.test/plans/build?token=t&guide=1",
        buildAnotherUrl: "https://x.test/plans/checkout?member=t",
      },
    }).output();
    expect(out).toContain("guide=1");
    expect(out).toContain("https://x.test/plans/checkout?member=t");
    expect(out).not.toContain("Upgrade my plan");
    expect(out).not.toContain("$10");

    expect(generateDIYPDF({ plan: p, snapshots: {} }).output()).not.toContain("/plans/build");
  });

  it("carries affiliate links, the disclosure, the ladder jig callout and My Builds", async () => {
    const p = await plan("H4x4wt");
    const out = generateDIYPDF({
      plan: p,
      snapshots: {},
      links: {
        guideUrl: "https://x.test/plans/build?token=t&guide=1",
        libraryUrl: "https://x.test/plans/library?token=t",
        jigUrl: "https://x.test/plans/jig?owner=t",
      },
    }).output();
    expect(out).toContain("https://amzn.to/4rPMxf6");
    expect(out).toContain("Amazon Associate");
    expect(out).toContain("https://x.test/plans/jig?owner=t");
    expect(out).toContain("$5 for plan owners");
    expect(out).toContain("https://x.test/plans/library?token=t");
  });
});

describe("groupBoards", () => {
  it("collapses identical boards and keeps first-seen order", () => {
    const board = (cuts: number[]) => ({
      cuts: cuts.map((length) => ({ length, label: length > 80 ? "A Plate" : "A Post" })),
      remainder: 96 - cuts.reduce((a, b) => a + b, 0),
    });
    const groups = groupBoards([board([86.5]), board([86.5]), board([64]), board([64]), board([64])]);
    expect(groups.map((g) => [g.count, g.board.cuts[0].length])).toEqual([
      [2, 86.5],
      [3, 64],
    ]);
  });
});

describe("pdfText", () => {
  it("maps build-engine symbols the PDF font can't encode", () => {
    expect(pdfText('1 ⅝" screws → frame')).toBe('1 5/8" screws -> frame');
    expect(pdfText('2×4 — 86-1/2"')).toBe('2×4 — 86-1/2"');
    expect(pdfText("ok ✓")).toBe("ok ");
  });
});
