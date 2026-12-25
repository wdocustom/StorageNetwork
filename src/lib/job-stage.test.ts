import { describe, expect, it } from "vitest";
import { jobStage, money, quoteActivity, stageLine } from "./job-stage";

const today = "2026-12-25";
const job = (over = {}) => ({ status: "open", deposit_paid: true, scheduled_at: null as string | null, ...over });

describe("jobStage", () => {
  it.each([
    [{}, "needs_date"],
    [{ scheduled_at: "2026-12-24T00:00:00+00:00" }, "overdue"],
    [{ scheduled_at: "2026-12-25T00:00:00+00:00" }, "today"],
    [{ scheduled_at: "2026-12-26T00:00:00+00:00" }, "scheduled"],
    // Finished and unpaid stays in sight, with or without a deposit
    [{ status: "payment_pending", scheduled_at: "2026-12-20T00:00:00+00:00" }, "payment"],
    [{ status: "payment_pending", deposit_paid: false }, "payment"],
    [{ status: "paid" }, "paid"],
    [{ status: "pending_payment", deposit_paid: false }, "quote"],
    [{ status: "expired", deposit_paid: false }, "expired"],
    [{ status: "waitlisted", deposit_paid: false }, "waitlisted"],
    [{ status: "cancelled" }, "closed"],
  ])("%o is %s", (over, stage) => {
    expect(jobStage(job(over), today)).toBe(stage);
  });

  it("says it in plain words", () => {
    expect(stageLine({ ...job({ scheduled_at: "2026-12-25T00:00:00+00:00" }), time_preference: "morning" }, today)).toBe("Installing this morning");
    expect(stageLine(job(), today)).toBe("Needs an install date");
  });
});

it("says what a customer did with a quote", () => {
  expect(quoteActivity({})).toBe("Not opened yet");
  expect(quoteActivity({ viewed_at: "x", view_count: 3 })).toBe("Opened 3 times");
  expect(quoteActivity({ viewed_at: "x", last_step_reached: "payment" })).toBe("Got as far as paying");
});

it("drops the cents when there are none", () => {
  expect([money(816), money(816.5), money(1200, "cad")]).toEqual(["$816", "$816.50", "CA$1,200"]);
});
