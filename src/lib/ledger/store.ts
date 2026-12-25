// Reads and changes the servings ledger in the database. SERVER ONLY: `db` is the admin client.
// The database enforces the rules (supabase/migrations/0003_subscriptions_ledger.sql), and every
// change here is safe to repeat. The balance itself is always calculated by balance.ts.
// Servings are used and given back only by src/lib/deliveries/workflow.ts, and a subscription is started
// only by a verified payment in src/lib/payments/payments.ts.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import * as balance from "./balance";

/** Entries as the database returns them. */
export const ledgerRows = z.array(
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

const entries = (rows: z.infer<typeof ledgerRows>) =>
  rows.map((row) => ({ type: row.entry_type, quantity: row.quantity }));

export const servingsLeft = (rows: z.infer<typeof ledgerRows>) => balance.remainingServings(entries(rows));
export const deliveredServings = (rows: z.infer<typeof ledgerRows>) => balance.deliveredServings(entries(rows));

export async function getRemainingServings(db: SupabaseClient, subscriptionId: string): Promise<number> {
  const { data, error } = await db
    .from("subscription_ledger")
    .select("entry_type, quantity")
    .eq("subscription_id", subscriptionId);
  if (error) throw new Error(`Could not read the servings: ${error.message}`);
  return servingsLeft(ledgerRows.parse(data));
}

async function call<T>(db: SupabaseClient, name: string, args: object, result: z.ZodType<T>): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error(`${name} failed: ${error.message}`);
  return result.parse(data);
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
