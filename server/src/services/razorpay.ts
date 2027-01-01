import { ApiError } from "../middleware/errorHandler";
import { createHmac, timingSafeEqual } from "node:crypto";

export function verifySignature(raw: Buffer, signature: string, secret: string) {
  if (!secret || !Buffer.isBuffer(raw) || !/^[a-f\d]{64}$/i.test(signature)) return false;
  return timingSafeEqual(createHmac("sha256", secret).update(raw).digest(), Buffer.from(signature, "hex"));
}
export const razorReady = () =>
  Boolean(
    process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET && process.env.RAZORPAY_WEBHOOK_SECRET
  );

export async function razorRequest(path: string, body?: object) {
  const { RAZORPAY_KEY_ID: key, RAZORPAY_KEY_SECRET: secret } = process.env;
  if (!key || !secret) throw new ApiError(503, "Razorpay unavailable");
  const result = await fetch("https://api.razorpay.com/v1/" + path, {
    method: body ? "POST" : "GET",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
    headers: {
      Authorization: "Basic " + Buffer.from(key + ":" + secret).toString("base64"),
      "Content-Type": "application/json"
    },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!result.ok) throw new ApiError(502, "Razorpay could not process the request");
  return (await result.json()) as {
    id: string;
    short_url: string;
    status: string;
    period: string;
    interval: number;
    item?: { amount: number; currency: string };
    amount: number;
    amount_refunded: number;
    currency: string;
    has_scheduled_changes?: boolean;
  };
}
export async function cancelRazor(id: string, immediate = false) {
  const path = "subscriptions/" + encodeURIComponent(id);
  const sub = await razorRequest(path);
  if (["cancelled", "completed", "expired"].includes(sub.status) || (!immediate && sub.has_scheduled_changes))
    return;
  await razorRequest(path + "/cancel", { cancel_at_cycle_end: !immediate && sub.status === "active" });
}
