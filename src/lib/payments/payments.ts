// Orders, gateway messages and refunds. SERVER ONLY: `db` is the admin client.
// The database decides amounts, flags problems and starts the subscription
// (supabase/migrations/0007_payments.sql and 0009_outlet_payments.sql). Every action is safe to repeat.
// `actor` is the login id of the signed-in person. Take it from the session, never from the browser's data.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { databaseError } from "../rule-error";
import type { PaymentProvider } from "./provider";

const reason = z.string().trim().min(1, "Write a reason").max(500, "The reason is too long");
const decisionSchema = z.strictObject({ paymentId: z.uuid(), reason });
const orderSchema = z.strictObject({ subscriptionId: z.uuid() });

async function call<T>(db: SupabaseClient, name: string, args: object, result: z.ZodType<T>): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw databaseError(`${name} failed`, error);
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

/** The only way an online payment is confirmed. `rawBody` must be the exact text received. */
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
    refunds: z.object({ status: z.enum(["requested", "done"]) }).nullish(),
  })
  .nullable();

/** One word for where a payment stands. An unpaid order that ran out of time has lapsed. */
export function paymentState(payment: z.infer<typeof paymentRow>, at: Date) {
  if (!payment) return "waiting";
  if (payment.refunds?.status === "requested") return "refund_open";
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

const outletSchema = z.discriminatedUnion("method", [
  z.strictObject({ subscriptionId: z.uuid(), method: z.literal("cash") }),
  z.strictObject({
    subscriptionId: z.uuid(),
    method: z.literal("upi"),
    reference: z
      .string()
      .transform((text) => text.replace(/\s/g, ""))
      .pipe(z.string().regex(/^\d{12}$/, "A UPI reference number has 12 digits")),
  }),
], "Choose cash or UPI");

/**
 * Owner only. The full price, taken as cash or UPI at the outlet. The one exception to "only the gateway
 * confirms a payment" (docs/04), so it is saved with the owner's login. There is no amount to send.
 */
export async function recordOutletPayment(
  db: SupabaseClient,
  provider: PaymentProvider,
  actor: string,
  input: unknown,
) {
  const p = outletSchema.parse(input);
  return call(
    db,
    "record_outlet_payment",
    {
      p_subscription_id: p.subscriptionId,
      p_provider: provider.name,
      p_method: p.method,
      p_reference: p.method === "upi" ? p.reference : null,
      p_actor: actor,
    },
    z.enum(["activated", "already_paid", "lapsed", "offer_used"]),
  );
}

/** Owner only, after returning the extra payment in the gateway's own dashboard. False if nothing to clear. */
export async function clearPaidTwice(db: SupabaseClient, actor: string, input: unknown): Promise<boolean> {
  const d = decisionSchema.parse(input);
  return call(db, "clear_paid_twice", { p_payment_id: d.paymentId, p_note: d.reason, p_actor: actor }, z.boolean());
}

/** Owner only, after handing back money taken at the outlet. False if that was already recorded. */
export async function confirmOutletRefund(db: SupabaseClient, actor: string, input: unknown): Promise<boolean> {
  const { paymentId } = z.strictObject({ paymentId: z.uuid() }).parse(input);
  return call(db, "confirm_outlet_refund", { p_payment_id: paymentId, p_actor: actor }, z.boolean());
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
 * stays requested and can be tried again. Money taken at the outlet is returned by hand: the refund then
 * waits for confirmOutletRefund().
 */
export async function refund(
  db: SupabaseClient,
  provider: PaymentProvider,
  actor: string,
  input: unknown,
): Promise<"paid_back" | "already_paid_back" | "return_by_hand"> {
  const d = decisionSchema.parse(input);
  const requested = await call(
    db,
    "request_refund",
    { p_payment_id: d.paymentId, p_reason: d.reason, p_actor: actor },
    refundRow,
  );
  if (requested.status === "done") return "already_paid_back";

  // Read after the request, because how a payment was made cannot change from then on.
  const { data, error } = await db
    .from("payments")
    .select("provider, taken_at_outlet")
    .eq("id", d.paymentId)
    .single();
  if (error) throw new Error(`Could not read the payment: ${error.message}`);
  const paid = z.object({ provider: z.string(), taken_at_outlet: z.boolean() }).parse(data);
  if (paid.taken_at_outlet) return "return_by_hand";
  if (paid.provider !== provider.name) throw new Error("This payment was made with another payment provider");

  const gatewayRefundId = await provider.refund({
    reference: requested.refund_id,
    gatewayPaymentId: requested.gateway_payment_id,
    amountPaise: requested.amount_paise,
  });
  const recorded = await call(
    db,
    "complete_refund",
    { p_refund_id: requested.refund_id, p_gateway_refund_id: gatewayRefundId },
    z.boolean(),
  );
  return recorded ? "paid_back" : "already_paid_back";
}
