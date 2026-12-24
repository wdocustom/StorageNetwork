import { expect, it } from "vitest";
import { landingFor } from "./login-landing";

it("keeps the tab and setting an email linked to", () => {
  expect(landingFor("/rentals/dashboard?tab=settings#payments")).toBe("/rentals/dashboard?tab=settings#payments");
  expect(landingFor("/rentals/dashboard?tab=bookings")).toBe("/rentals/dashboard?tab=bookings");
});
it("lets the account pick for a plain dashboard link", () => {
  expect(landingFor("/rentals/dashboard")).toBe("/dashboard");
  expect(landingFor("/dashboard/leads")).toBe("/dashboard");
  expect(landingFor(null)).toBe("/dashboard");
});
it("opens one specific record", () => {
  expect(landingFor("/dashboard/leads/abc")).toBe("/dashboard/leads/abc");
});
it("never leaves the site", () => {
  for (const r of ["https://example.com", "//example.com", "/\\example.com", "/\t/example.com", "javascript:alert(1)"]) expect(landingFor(r)).toBe("/dashboard");
});
