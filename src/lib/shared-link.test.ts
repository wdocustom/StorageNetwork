import { expect, it } from "vitest";
import { cleanSharedPath } from "./shared-link";

it("drops invisible characters from the end of a pasted link", () => {
  expect(cleanSharedPath("/p/omaha-totes%E2%81%A0")).toBe("/p/omaha-totes");
  expect(cleanSharedPath("/p/omaha-totes%e2%80%8b%20")).toBe("/p/omaha-totes");
  expect(cleanSharedPath("/p/omaha-totes%EF%BB%BF/")).toBe("/p/omaha-totes/");
});

it("leaves every other path alone", () => {
  for (const p of ["/", "/p/omaha-totes", "/p/caf%C3%A9", "/a%20b/c"]) expect(cleanSharedPath(p)).toBe(p);
});
