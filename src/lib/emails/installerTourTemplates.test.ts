import { expect, it } from "vitest";
import { TOUR_COME_BACK_SUBJECT, TOUR_SELL_MORE_SUBJECT, tourComeBackHtml, tourSellMoreHtml } from "./installerTourTemplates";

it("never mentions AI to installers", () => {
  const d = { firstName: "Pat", unsubscribeUrl: "https://x.co/u" };
  expect([TOUR_SELL_MORE_SUBJECT, tourSellMoreHtml(d), TOUR_COME_BACK_SUBJECT, tourComeBackHtml(d)].join(" ")).not.toMatch(/\bAI\b/);
});
