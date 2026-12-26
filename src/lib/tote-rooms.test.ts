import { describe, expect, it } from "vitest";
import { cleanRoom, roomChoices, roomsOf } from "./tote-rooms";

describe("rooms in a packing list", () => {
  it("counts the totes going to each", () => {
    expect(roomsOf([{ room: "Kitchen" }, { room: "Emma's room" }, { room: null }, { room: "Emma's room" }])).toEqual([
      { name: "Emma's room", count: 2 },
      { name: "Kitchen", count: 1 },
    ]);
  });
  it("offers their own rooms first, and Bedroom again for the next one", () => {
    const c = roomChoices([{ name: "Emma's room", count: 2 }, { name: "kitchen", count: 1 }], "Max's room");
    expect(c.slice(0, 3)).toEqual(["Max's room", "Emma's room", "kitchen"]);
    expect(c).toContain("Bedroom");
    expect(c).not.toContain("Kitchen");
  });
  it("tidies a typed name", () => {
    expect(cleanRoom("  Emma's   room ")).toBe("Emma's room");
    expect(cleanRoom("x".repeat(60))).toHaveLength(40);
  });
});
