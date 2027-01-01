import { ApiError } from "../middleware/errorHandler";
import { invalidateAuthCache } from "../middleware/authMiddleware";
import { supabase } from "./supabase/client";

export type Term = "once" | "monthly" | "annual";
export const priceFor = (term: Term) => (term === "annual" ? 499000 : 49900);

export async function checkout(
  uid: string,
  provider: "stripe" | "razorpay",
  term: Term,
  create: (id: string, expires: number) => Promise<{ id: string; url: string | null }>
) {
  const { data, error } = await supabase.rpc("reserve_checkout", {
    uid,
    provider,
    billing_term: term,
    price: priceFor(term)
  });
  if (error || !data) throw new ApiError(503, "Checkout is unavailable. Please try again later.");
  if (data.blocked) throw new ApiError(409, "You already have a plan. Manage it in Settings.");
  if (data.pending)
    throw new ApiError(409, "Another checkout is pending. Resume the same option or wait up to 36 minutes.");
  if (data.url) return { url: String(data.url) };
  const id = String(data.id);
  let session;
  try {
    session = await create(id, Math.floor(Date.now() / 1000) + 35 * 60);
  } catch (error) {
    // No URL has been returned to the customer. Release an unused reservation.
    await supabase.from("billing_checkouts").delete().eq("id", id).is("remote_id", null);
    throw error;
  }
  if (!session.id || !session.url || !session.url.startsWith("https://"))
    throw new ApiError(502, "Checkout unavailable");
  const saved = await supabase
    .from("billing_checkouts")
    .update({ remote_id: session.id, checkout_url: session.url })
    .eq("id", id)
    .select("id")
    .single();
  if (saved.error || !saved.data) throw new ApiError(503, "Unable to save checkout");
  return { url: session.url };
}

export async function capture(
  provider: "stripe" | "razorpay",
  remote: string,
  payment: string,
  price: number,
  at: number,
  periodEnd?: number
) {
  const { data, error } = await supabase.rpc("capture_checkout", {
    provider,
    remote,
    payment,
    price,
    paid_time: new Date(at * 1000).toISOString(),
    period_end: periodEnd === undefined ? null : new Date(periodEnd * 1000).toISOString()
  });
  if (error) throw new ApiError(500, "Payment reconciliation failed");
  if (data) invalidateAuthCache(undefined, String(data));
}

export async function revokePayment(ref: string) {
  const { data, error } = await supabase
    .from("profiles")
    .update({ plan: "free", paid_until: null, last_payment_ref: null })
    .eq("last_payment_ref", ref)
    .select("id");
  if (error) throw new ApiError(500, "Refund reconciliation failed");
  for (const row of data ?? []) invalidateAuthCache(undefined, row.id);
}
