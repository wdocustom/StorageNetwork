import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { vi } from "vitest";
import * as edits from "@/lib/structures/designer/edits";
import StructureDesigner from "@/components/structures/StructureDesigner";

vi.mock("@/lib/structures/designer/edits", async (original) => {
  const real = await original<typeof edits>();
  return { ...real, startCoop: vi.fn(real.startCoop) };
});

describe("the designer's page", () => {
  it("doesn't design the chooser's coops while the chooser is closed", () => {
    // Three whole coops: it was three quarters of the server's work for every visit
    expect(renderToString(createElement(StructureDesigner))).toContain("Shed and coop designer");
    expect(edits.startCoop).not.toHaveBeenCalled();
  });
});
