import { describe, expect, it } from "vitest";
import { calculateNetPurchaseList, EMPTY_INVENTORY, type RawJobNeeds } from "@/utils/inventoryManager";
import { addMonths, monthGrid, weekLine } from "./schedule";
import { groupLeftovers, shoppingFor, ungroupLeftovers, type StockJob } from "./stock";

const none: RawJobNeeds = { screws_1_5_8: 0, screws_3: 0, screws_1: 0, plywood_strips: 0, plywood_strips_mini: 0, plywood_top_sheets: 0, plywood_shelving_sheets: 0, plywood_addon_sheets: 0, lumber_boards: 0, totes: 0, wheel_kits: 0 };
const job = (id: string, needs: Partial<RawJobNeeds>): StockJob => ({ id, name: id, date: null, needs: { ...none, ...needs } });

describe("one list for several jobs", () => {
  it("counts the shelf once", () => {
    const jobs = [job("a", { wheel_kits: 2, screws_3: 100 }), job("b", { wheel_kits: 2, screws_3: 100 })];
    const stock = { ...EMPTY_INVENTORY, caster_kits: 2, screws_3: 100 };
    // On its own, each job looks covered
    expect(shoppingFor([jobs[0]], stock).items.every((i) => i.covered)).toBe(true);
    const buy = shoppingFor(jobs, stock).items.filter((i) => !i.covered);
    expect(buy.map((i) => [i.name, i.qty])).toEqual([["Caster Kit (4pk)", 2], ['3" Screws', "1 Box"]]);
  });
  it("cuts boards across jobs", () => {
    const jobs = ["a", "b"].map((id) => job(id, { lumber_boards: 1, lumber_part_lengths: [40] }));
    expect(shoppingFor(jobs, EMPTY_INVENTORY).items[0].qty).toBe(1);
  });
  it("is empty with no jobs", () => expect(shoppingFor([], EMPTY_INVENTORY).items).toEqual([]));
});

describe("boards ripped for 2×4 rails", () => {
  const needs = { ...none, lumber_boards: 5, lumber_part_lengths: [90, 90], rails_2x4_pieces: 18, rails_2x4_boards: 3 };
  it("are on the list with the frame boards", () => {
    expect(calculateNetPurchaseList(needs, EMPTY_INVENTORY).items[0].qty).toBe(5);
  });
  it("come off the shelf first, and ready rails count", () => {
    const { items, inventoryAfter } = calculateNetPurchaseList(needs, { ...EMPTY_INVENTORY, lumber_2x4_full: 3, rails_2x4_pieces: 6 });
    expect(items[0].qty).toBe(1); // 2 for the frame and 2 to rip, 3 on hand
    expect([inventoryAfter.lumber_2x4_full, inventoryAfter.rails_2x4_pieces]).toEqual([0, 0]);
  });
});

describe("plywood strips left after a job", () => {
  it("doesn't count standard strips as mini ones too", () => {
    const after = calculateNetPurchaseList({ ...none, plywood_strips: 20 }, EMPTY_INVENTORY).inventoryAfter;
    expect([after.plywood_strips, after.plywood_strips_mini]).toEqual([52, 0]);
  });
  it("cuts down standard strips when the mini ones run out, and takes them off", () => {
    const after = calculateNetPurchaseList({ ...none, plywood_strips_mini: 12 }, { ...EMPTY_INVENTORY, plywood_strips: 30, plywood_strips_mini: 5 }).inventoryAfter;
    expect([after.plywood_strips, after.plywood_strips_mini]).toEqual([23, 0]);
  });
  it("keeps what's left of a sheet bought for mini rails", () => {
    const { items, inventoryAfter } = calculateNetPurchaseList({ ...none, plywood_strips_mini: 100 }, { ...EMPTY_INVENTORY, plywood_strips: 10 });
    expect(items[0].qty).toBe(1);
    expect([inventoryAfter.plywood_strips, inventoryAfter.plywood_strips_mini]).toEqual([0, 204]);
  });
});

it("groups leftovers by length and back", () => {
  const groups = groupLeftovers([{ length: 30 }, { length: 48 }, { length: 48.001 }]);
  expect(groups).toEqual([{ length: 48, count: 2 }, { length: 30, count: 1 }]);
  expect(ungroupLeftovers(groups)).toEqual([{ length: 48 }, { length: 48 }, { length: 30 }]);
});

describe("calendar", () => {
  it("lays out a month from Sunday", () => {
    const g = monthGrid("2027-02"); // starts on a Monday
    expect(g.slice(0, 2)).toEqual([null, "2027-02-01"]);
    expect(g.filter(Boolean)).toHaveLength(28);
    expect(g.length % 7).toBe(0);
    expect(monthGrid("2027-02", "2027-02-10")[0]).toBe("2027-02-07"); // weeks gone by are left out
    expect(monthGrid("2027-02", "2027-01-10")).toEqual(g);
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
  });
  it("says the week the way people do", () => {
    expect(weekLine(["Fri", "Mon", "Wed", "Tue", "Thu"])).toBe("Mon to Fri");
    expect(weekLine(["Sat", "Sun"])).toBe("Sat and Sun");
    expect(weekLine(["Mon", "Wed", "Fri"])).toBe("Mon, Wed and Fri");
    expect(weekLine(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"])).toBe("every day");
  });
});
