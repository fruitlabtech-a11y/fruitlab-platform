// The "Paid" and "Failed" buttons of the prototype. They send a signed message through the same path as a
// real gateway. getFakeProvider() refuses unless PAYMENTS_MODE=fake, so they cannot work in production.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createOrder, handleWebhook } from "./payments";
import { getFakeProvider } from "./provider";

const requestSchema = z.strictObject({ subscriptionId: z.uuid(), result: z.enum(["paid", "failed"]) });

/** Safe to press twice: the second message has the same number, so it changes nothing. */
export async function simulatePayment(db: SupabaseClient, actor: string, input: unknown) {
  const { subscriptionId, result } = requestSchema.parse(input);
  const provider = getFakeProvider();
  const order = await createOrder(db, provider, actor, { subscriptionId });
  if (order.status !== "ready") return order.status;

  const { body, signature } = provider.sign({
    eventId: `fake_${result}_${order.orderId}`,
    type: result,
    orderId: order.orderId,
    paymentId: `fake_payment_${result}_${order.orderId}`,
    amountPaise: order.amountPaise,
    method: "pretend",
  });
  return handleWebhook(db, provider, body, signature);
}
