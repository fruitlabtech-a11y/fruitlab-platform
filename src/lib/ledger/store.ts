// Reads and changes the servings ledger in the database. SERVER ONLY: `db` is the admin client.
// The database enforces the rules (supabase/migrations/0003_subscriptions_ledger.sql), and every
// change here is safe to repeat. The balance itself is always calculated by balance.ts.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { remainingServings } from "./balance";

const ledgerRows = z.array(
  z.object({
    entry_type: z.enum([
      "purchase",
      "delivery_consumed",
      "delivery_reversal",
      "adjustment",
      "forfeit",
      "refund",
    ]),
    quantity: z.int(),
  }),
);

export type SubscriptionStatus =
  | "active"
  | "paused"
  | "completed"
  | "expired"
  | "cancelled"
  | "refund_pending"
  | "refunded";

export async function getRemainingServings(db: SupabaseClient, subscriptionId: string): Promise<number> {
  const { data, error } = await db
    .from("subscription_ledger")
    .select("entry_type, quantity")
    .eq("subscription_id", subscriptionId);
  if (error) throw new Error(`Could not read the servings: ${error.message}`);
  return remainingServings(
    ledgerRows.parse(data).map((row) => ({ type: row.entry_type, quantity: row.quantity })),
  );
}

async function call<T>(db: SupabaseClient, name: string, args: object, result: z.ZodType<T>): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error(`${name} failed: ${error.message}`);
  return result.parse(data);
}

/**
 * Call ONLY after the server has verified the payment (session 1.8), never because the customer
 * returned to the site. Returns false if the subscription had already been activated.
 */
export function activateSubscription(db: SupabaseClient, subscriptionId: string): Promise<boolean> {
  return call(db, "activate_subscription", { p_subscription_id: subscriptionId }, z.boolean());
}

/** Returns false if the subscription already has this status. Illegal steps throw. */
export function changeSubscriptionStatus(
  db: SupabaseClient,
  subscriptionId: string,
  to: SubscriptionStatus,
  actor: string | null,
  reason: string | null,
): Promise<boolean> {
  return call(
    db,
    "change_subscription_status",
    { p_subscription_id: subscriptionId, p_to: to, p_reason: reason, p_actor: actor },
    z.boolean(),
  );
}

/** Uses one serving. Only the delivery-confirmation code (session 1.6) may call this. */
export function consumeDelivery(
  db: SupabaseClient,
  subscriptionId: string,
  deliveryId: string,
  actor: string | null,
): Promise<"consumed" | "already_consumed" | "no_balance"> {
  return call(
    db,
    "consume_delivery",
    { p_subscription_id: subscriptionId, p_delivery_id: deliveryId, p_actor: actor },
    z.enum(["consumed", "already_consumed", "no_balance"]),
  );
}

/** Gives back the serving of a delivery confirmed by mistake. Needs a person and a reason. */
export function reverseDelivery(
  db: SupabaseClient,
  subscriptionId: string,
  deliveryId: string,
  actor: string,
  reason: string,
): Promise<"reversed" | "already_reversed" | "not_consumed"> {
  return call(
    db,
    "reverse_delivery",
    { p_subscription_id: subscriptionId, p_delivery_id: deliveryId, p_reason: reason, p_actor: actor },
    z.enum(["reversed", "already_reversed", "not_consumed"]),
  );
}
