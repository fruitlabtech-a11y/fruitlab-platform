// The pretend payment buttons of the prototype. They send a signed message through the same path as a
// real gateway. getFakeProvider() refuses unless PAYMENTS_MODE=fake, so they cannot work in production.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createOrder, handleWebhook } from "./payments";
import { getFakeProvider } from "./provider";

const requestSchema = z.strictObject({ subscriptionId: z.uuid(), result: z.enum(["paid", "failed", "wrong_amount", "paid_again"]) });
const paidOrder = z
  .object({ gateway_order_id: z.string().nullable(), amount_paise: z.int(), status: z.string() })
  .nullable();

/** Safe to press twice: the second message has the same number, so it changes nothing. */
export async function simulatePayment(db: SupabaseClient, actor: string, input: unknown) {
  const { subscriptionId, result } = requestSchema.parse(input);
  const provider = getFakeProvider();
  if (result === "paid_again") return payAgain(db, provider, subscriptionId);
  const order = await createOrder(db, provider, actor, { subscriptionId });
  if (order.status !== "ready") return order.status;

  const { body, signature } = provider.sign({
    eventId: `fake_${result}_${order.orderId}`,
    type: result === "failed" ? "failed" : "paid",
    orderId: order.orderId,
    paymentId: `fake_payment_${result}_${order.orderId}`,
    amountPaise: order.amountPaise + (result === "wrong_amount" ? 100 : 0),
    method: "pretend",
  });
  return handleWebhook(db, provider, body, signature);
}

/** A second payment of an order that was already paid, to practise sorting it out. */
async function payAgain(db: SupabaseClient, provider: ReturnType<typeof getFakeProvider>, subscriptionId: string) {
  const { data, error } = await db
    .from("payments")
    .select("gateway_order_id, amount_paise, status")
    .eq("subscription_id", subscriptionId)
    .maybeSingle();
  if (error) throw new Error(`Could not read the payment: ${error.message}`);
  const order = paidOrder.parse(data);
  if (order?.status !== "successful") return "not_paid_yet";
  if (!order.gateway_order_id) return "no_online_order";
  const { body, signature } = provider.sign({
    eventId: `fake_paid_again_${order.gateway_order_id}`,
    type: "paid",
    orderId: order.gateway_order_id,
    paymentId: `fake_payment_paid_again_${order.gateway_order_id}`,
    amountPaise: order.amount_paise,
    method: "pretend",
  });
  return handleWebhook(db, provider, body, signature);
}
