import express from "express";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import { it, expect, vi, afterEach } from "vitest";
import { razorWebhook } from "../src/routes/razorpay";
import { errorHandler } from "../src/middleware/errorHandler";
import { checkout } from "../src/services/checkout";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("../src/services/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("../src/middleware/authMiddleware", () => ({
  authMiddleware: vi.fn(),
  requireUser: vi.fn(),
  invalidateAuthCache: vi.fn()
}));
afterEach(() => {
  vi.unstubAllEnvs();
  rpc.mockReset();
});
it("rejects tampering, accepts signed INR pass and renewal events and ignores unverified client claims", async () => {
  vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "webhook-test");
  const app = express();
  app.post("/", ...razorWebhook);
  app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error("no server");
    const send = (event: string, tampered = false) => {
      const json = JSON.stringify({
        event,
        created_at: 1800000000,
        payload: {
          payment: { entity: { id: "pay_1", amount: 49900, currency: "INR", status: "captured" } },
          payment_link: { entity: { id: "plink_2", status: "paid" } },
          subscription: { entity: { id: "sub_3", current_end: 1802600000 } }
        }
      });
      const signature = createHmac("sha256", "webhook-test").update(json).digest("hex");
      return fetch("http://127.0.0.1:" + addr.port, {
        method: "POST",
        body: tampered ? json + " " : json,
        headers: { "Content-Type": "application/json", "X-Razorpay-Signature": signature }
      });
    };
    expect((await send("payment_link.paid", true)).status).toBe(400);
    expect((await send("subscription.authenticated")).status).toBe(200);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: "user" });
    expect((await send("payment_link.paid")).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith(
      "capture_checkout",
      expect.objectContaining({ remote: "plink_2", price: 49900, period_end: null })
    );
    expect((await send("subscription.charged")).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith(
      "capture_checkout",
      expect.objectContaining({ remote: "sub_3", period_end: new Date(1802600000000).toISOString() })
    );
  } finally {
    server.close();
  }
});
it("blocks overlapping gateway checkouts and reuses existing links", async () => {
  const create = vi.fn();
  rpc
    .mockResolvedValueOnce({ data: { pending: true } })
    .mockResolvedValueOnce({ data: { url: "https://rzp.io/example" } });
  await expect(checkout("uid", "stripe", "once", create)).rejects.toThrow(/pending/);
  await expect(checkout("uid", "razorpay", "once", create)).resolves.toEqual({
    url: "https://rzp.io/example"
  });
  expect(create).not.toHaveBeenCalled();
});
