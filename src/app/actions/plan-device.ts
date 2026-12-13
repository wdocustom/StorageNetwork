"use server";

// "Confirm it's you" for DIY plan links opened on a new device. The token
// only says which buyer — any kind of purchase link (lib/server/plan-buyer)
// — and the code goes to that buyer's email. See @/lib/server/plan-device.

import { enforceActionRateLimit, RateLimitError } from "@/lib/server/action-rate-limit";
import {
  sendPlanDeviceCode,
  verifyPlanDeviceCode,
  type SendCodeResult,
  type VerifyCodeResult,
} from "@/lib/server/plan-device";
import { recordPlanActivity } from "@/lib/server/plan-activity";
import { buyerByToken } from "@/lib/server/plan-buyer";

const INVALID = "This link is invalid or has expired.";

async function limited(action: string, limit: number): Promise<string | null> {
  try {
    await enforceActionRateLimit({ action, limit, window: "10 m", identify: "ip" });
    return null;
  } catch (err) {
    if (err instanceof RateLimitError) return err.message;
    throw err;
  }
}

export async function requestPlanDeviceCode(token: string): Promise<SendCodeResult> {
  const slow = await limited("plan-device-code", 10);
  if (slow) return { ok: false, error: slow };
  const buyer = await buyerByToken(token);
  if (!buyer) return { ok: false, error: INVALID };
  const res = await sendPlanDeviceCode(buyer.email);
  if (res.ok && buyer.owner) await recordPlanActivity(buyer.owner, "code_sent");
  return res;
}

export async function confirmPlanDeviceCode(token: string, code: string): Promise<VerifyCodeResult> {
  const slow = await limited("plan-device-verify", 20);
  if (slow) return { ok: false, error: slow };
  const buyer = await buyerByToken(token);
  if (!buyer) return { ok: false, error: INVALID };
  const res = await verifyPlanDeviceCode(buyer.email, code);
  if (buyer.owner) await recordPlanActivity(buyer.owner, res.ok ? "code_verified" : "code_rejected");
  return res;
}
