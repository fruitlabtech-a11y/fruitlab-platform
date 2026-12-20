// Orders, gateway messages and refunds. SERVER ONLY: `db` is the admin client.
// The database decides amounts, flags problems and starts the subscription
// (supabase/migrations/0007_payments.sql). Every action is safe to repeat.
// `actor` is the login id of the signed-in person. Take it from the session, never from the browser's data.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { PaymentProvider } from "./provider";

const reason = z.string().trim().min(1).max(500);
const decisionSchema = z.strictObject({ paymentId: z.uuid(), reason });
const orderSchema = z.strictObject({ subscriptionId: z.uuid() });

async function call<T>(db: SupabaseClient, name: string, args: object, result: z.ZodType<T>): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error(`${name} failed: ${error.message}`);
  return result.parse(data);
}

const startResult = z.union([
  z.object({ problem: z.enum(["already_paid", "lapsed", "offer_used"]) }),
  z.object({
    payment_id: z.string(),
    amount_paise: z.int().positive(),
    gateway_order_id: z.string().nullable(),
    expires_at: z.string(),
  }),
]);

/**
 * The order to pay, the same one each time. Other statuses mean it cannot be paid: `lapsed` and
 * `offer_used` need a new subscription order, which is priced again.
 */
export async function createOrder(db: SupabaseClient, provider: PaymentProvider, actor: string, input: unknown) {
  const { subscriptionId } = orderSchema.parse(input);
  const started = await call(
    db,
    "start_payment",
    { p_subscription_id: subscriptionId, p_provider: provider.name, p_actor: actor },
    startResult,
  );
  if ("problem" in started) return { status: started.problem };

  let orderId = started.gateway_order_id;
  if (!orderId) {
    const created = await provider.createOrder({
      reference: started.payment_id,
      amountPaise: started.amount_paise,
    });
    orderId = await call(
      db,
      "set_payment_order",
      { p_payment_id: started.payment_id, p_gateway_order_id: created },
      z.string(),
    );
  }
  return {
    status: "ready" as const,
    paymentId: started.payment_id,
    orderId,
    amountPaise: started.amount_paise,
    expiresAt: started.expires_at,
  };
}

/** The only way a payment is confirmed. `rawBody` must be the exact text received. */
export async function handleWebhook(
  db: SupabaseClient,
  provider: PaymentProvider,
  rawBody: string,
  signature: string | null,
) {
  const event = provider.readWebhook(rawBody, signature);
  return call(
    db,
    "record_payment_event",
    {
      p_provider: provider.name,
      p_event_id: event.eventId,
      p_type: event.type,
      p_order_id: event.orderId,
      p_gateway_payment_id: event.paymentId,
      p_amount_paise: event.amountPaise,
      p_method: event.method,
    },
    z.enum(["activated", "failed", "flagged", "ignored", "unknown_order", "duplicate"]),
  );
}

const paymentRow = z
  .object({
    status: z.enum(["initiated", "failed", "successful", "flagged", "refunded"]),
    expires_at: z.string(),
  })
  .nullable();

/** One word for where a payment stands. An unpaid order that ran out of time has lapsed. */
export function paymentState(payment: z.infer<typeof paymentRow>, at: Date) {
  if (!payment) return "waiting";
  if (payment.status === "successful") return "paid";
  if (payment.status === "flagged") return "being_checked";
  if (payment.status === "refunded") return "refunded";
  if (at >= new Date(payment.expires_at)) return "lapsed";
  return payment.status === "failed" ? "failed" : "waiting";
}

/**
 * What to show a customer who returns to the site. It only reads our own record: coming back is never
 * proof of payment. The caller must check that the subscription belongs to the person.
 */
export async function verifyPayment(db: SupabaseClient, subscriptionId: string, at: Date = new Date()) {
  const { data, error } = await db
    .from("payments")
    .select("status, expires_at")
    .eq("subscription_id", subscriptionId)
    .maybeSingle();
  if (error) throw new Error(`Could not read the payment: ${error.message}`);
  return paymentState(paymentRow.parse(data), at);
}

/** Owner only. Starts the subscription of a flagged payment. Returns false if it was already accepted. */
export async function acceptFlaggedPayment(db: SupabaseClient, actor: string, input: unknown): Promise<boolean> {
  const d = decisionSchema.parse(input);
  return call(
    db,
    "accept_flagged_payment",
    { p_payment_id: d.paymentId, p_reason: d.reason, p_actor: actor },
    z.boolean(),
  );
}

const refundRow = z.object({
  refund_id: z.string(),
  amount_paise: z.int().positive(),
  status: z.enum(["requested", "done"]),
  gateway_payment_id: z.string(),
});

/**
 * Owner only: the full amount, and the remaining servings are cancelled. If the gateway fails, the refund
 * stays requested and can be tried again. Returns false if it had already been paid back.
 */
export async function refund(
  db: SupabaseClient,
  provider: PaymentProvider,
  actor: string,
  input: unknown,
): Promise<boolean> {
  const d = decisionSchema.parse(input);
  const requested = await call(
    db,
    "request_refund",
    { p_payment_id: d.paymentId, p_reason: d.reason, p_actor: actor },
    refundRow,
  );
  if (requested.status === "done") return false;

  const gatewayRefundId = await provider.refund({
    reference: requested.refund_id,
    gatewayPaymentId: requested.gateway_payment_id,
    amountPaise: requested.amount_paise,
  });
  return call(
    db,
    "complete_refund",
    { p_refund_id: requested.refund_id, p_gateway_refund_id: gatewayRefundId },
    z.boolean(),
  );
}
