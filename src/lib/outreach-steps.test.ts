import { expect, it } from "vitest";
import { stepCounts, stepOf } from "./outreach-steps";

type P = Parameters<typeof stepOf>[0];
const at = "2027-01-10T12:00:00Z";
const sent = { intro: null, saidYes: null, link: null, checkIn: null, declined: null };
const p = (o: Partial<P> = {}): P => ({ status: "ready", pack: { url: "u", leads: 10, views: 0, clicks: 0, signedUp: null }, sent, ...o });
const pack = (o: object) => ({ url: "u", leads: 10, views: 0, clicks: 0, signedUp: null, ...o });

it("follows a prospect from first message to signed up", () => {
  expect(stepOf(p())).toBe("new");
  expect(stepOf(p({ status: "queued", pack: null }))).toBe("new");
  expect(stepOf(p({ sent: { ...sent, intro: at } }))).toBe("offered");
  expect(stepOf(p({ sent: { ...sent, intro: at, saidYes: at } }))).toBe("yes");
  expect(stepOf(p({ sent: { ...sent, intro: at, link: at }, pack: pack({ views: 2 }) }))).toBe("opened");
  expect(stepOf(p({ pack: pack({ views: 2, signedUp: "omaha-totes" }) }))).toBe("joined");
});

it("closes the ones that said no, were skipped or didn't build", () => {
  expect(stepOf(p({ sent: { ...sent, intro: at, declined: at }, pack: pack({ views: 3 }) }))).toBe("closed");
  expect(stepOf(p({ status: "skipped", pack: null }))).toBe("closed");
  expect(stepOf(p({ status: "failed", pack: null }))).toBe("closed");
});

it("counts every step", () => {
  expect(stepCounts([p(), p(), p({ status: "skipped" })])).toEqual({ new: 2, offered: 0, yes: 0, opened: 0, joined: 0, closed: 1 });
});
