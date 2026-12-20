// Moves a delivery through its steps and corrects mistakes. SERVER ONLY: `db` is the admin client.
// The database decides what is allowed and who may do it, and uses or gives back the serving in the
// same step (supabase/migrations/0005_delivery_workflow.sql). Both actions are safe to repeat.
// `actor` is the login id of the signed-in person. Take it from the session, never from the browser's data.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { databaseError } from "../rule-error";

const deliveryId = z.uuid();
const text = z.string().trim().min(1).max(500);

const updateSchema = z.union([
  z.strictObject({ deliveryId, to: z.enum(["prepared", "dispatched"]) }),
  // Customer not available and not paused in time: it counts as delivered (P4).
  z.strictObject({
    deliveryId,
    to: z.literal("delivered"),
    reasonCode: z.literal("customer_unavailable").optional(),
    note: text.optional(),
  }),
  // Fruit Lab's fault: no serving is used.
  z.strictObject({
    deliveryId,
    to: z.literal("failed"),
    reasonCode: z.enum(["late", "wrong_item", "spoiled"]),
    note: text.optional(),
  }),
  z.strictObject({ deliveryId, to: z.literal("failed"), reasonCode: z.literal("other"), note: text }),
  // Owner only (the database checks), for example when a customer phones after the pause cutoff.
  z.strictObject({ deliveryId, to: z.literal("skipped"), note: text }),
]);

const undoSchema = z.strictObject({ deliveryId, reason: text });

/** Returns false if the delivery already had this status (a second tap). A refused step throws. */
export async function updateDelivery(db: SupabaseClient, actor: string, input: unknown): Promise<boolean> {
  const step = updateSchema.parse(input);
  const { data, error } = await db.rpc("update_delivery", {
    p_delivery_id: step.deliveryId,
    p_to: step.to,
    p_reason_code: "reasonCode" in step ? (step.reasonCode ?? null) : null,
    p_note: "note" in step ? (step.note ?? null) : null,
    p_actor: actor,
  });
  if (error) throw databaseError("Could not update the delivery", error);
  return z.boolean().parse(data);
}

/** Owner only. Gives the serving back. Returns false if the delivery had already been undone. */
export async function undoDelivery(db: SupabaseClient, actor: string, input: unknown): Promise<boolean> {
  const { deliveryId: id, reason } = undoSchema.parse(input);
  const { data, error } = await db.rpc("undo_delivery", { p_delivery_id: id, p_reason: reason, p_actor: actor });
  if (error) throw databaseError("Could not undo the delivery", error);
  return z.boolean().parse(data);
}
