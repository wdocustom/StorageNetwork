import { describe, expect, it } from "vitest";
import { PRESETS } from "@/lib/structures/presets";
import { DEFAULT_SPEC, PRECUT_WALL_HEIGHT, SPEC_VERSION, migrate, parseSpec } from "@/lib/structures/spec";

describe("parseSpec", () => {
  it("accepts the default and every preset unchanged", () => {
    expect(parseSpec(DEFAULT_SPEC)).toEqual(DEFAULT_SPEC);
    for (const spec of Object.values(PRESETS)) expect(parseSpec(spec)).toEqual(spec);
  });

  it("reads a JSON string", () => {
    expect(parseSpec(JSON.stringify(DEFAULT_SPEC))).toEqual(DEFAULT_SPEC);
    expect(parseSpec("{not json")).toBeNull();
  });

  it("fills defaults for optional fields", () => {
    const { name: _name, ...rest } = DEFAULT_SPEC;
    const raw = {
      ...rest,
      foundation: { type: "skids" },
      walls: { stud: "2x4", spacing: 16, siding: "t1-11", housewrap: false },
      openings: [{ id: "d", type: "door-prehung", wall: "front", offset: 48, width: 36, height: 80, sill: 0 }],
    };
    const spec = parseSpec(raw);
    expect(spec?.name).toBe("Untitled shed");
    expect(spec?.foundation).toEqual({ type: "skids", skid: "4x6", skidCount: "auto" });
    expect(spec?.walls.corners).toBe("three-stud");
    expect(spec?.openings[0].header).toBe("auto");
    expect(spec?.openings[0].swing).toBe("out");
  });

  it("rejects what it can't trust", () => {
    expect(parseSpec(null)).toBeNull();
    expect(parseSpec({ ...DEFAULT_SPEC, version: 99 })).toBeNull();
    expect(parseSpec({ ...DEFAULT_SPEC, width: 12 })).toBeNull();
    expect(parseSpec({ ...DEFAULT_SPEC, floor: { ...DEFAULT_SPEC.floor, spacing: 20 } })).toBeNull();
    expect(parseSpec({ ...DEFAULT_SPEC, site: { ...DEFAULT_SPEC.site, roofSnowLoadPsf: 25 } })).toBeNull();
    expect(parseSpec({ ...DEFAULT_SPEC, openings: [{ id: "BAD ID", type: "window", wall: "front", offset: 1, width: 24, height: 36, sill: 40 }] })).toBeNull();
  });

  it("drops unknown fields", () => {
    expect(parseSpec({ ...DEFAULT_SPEC, price: 1 })).not.toHaveProperty("price");
  });
});

describe("migrate", () => {
  it("passes the current version through and refuses others", () => {
    expect(migrate({ version: SPEC_VERSION })).toEqual({ version: SPEC_VERSION });
    expect(migrate({ version: 0 })).toBeNull();
    expect(migrate("x")).toBeNull();
  });
});

it("defaults to a wall height a 92-5/8\" precut stud makes", () => {
  expect(PRECUT_WALL_HEIGHT).toBe(97.125);
  expect(DEFAULT_SPEC.wallHeight).toBe(97.125);
});
