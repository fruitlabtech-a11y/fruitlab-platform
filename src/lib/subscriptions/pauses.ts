// Pauses a subscription for chosen dates. SERVER ONLY: `db` is the admin client.
// The database checks the person, the cutoff (8 PM the evening before) and overlapping dates
// (supabase/migrations/0006_pauses.sql). Every action is safe to repeat.
// `actor` is the login id of the signed-in person. Take it from the session, never from the browser's data.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { databaseError } from "../rule-error";
import type { Pause } from "../schedule/calendar";

const date = z.iso.date("Choose a date");

const pauseSchema = z
  .strictObject({
    subscriptionId: z.uuid(),
    startDate: date,
    /** The first day delivered again; null means until the customer chooses to restart. */
    returnDate: date.nullable(),
    reason: z.string().trim().max(200).optional(),
  })
  .refine((p) => p.returnDate === null || p.returnDate > p.startDate, {
    message: "The return date must be after the pause starts",
  });
const changeSchema = z.strictObject({ pauseId: z.uuid(), returnDate: date.nullable() });
const cancelSchema = z.strictObject({ pauseId: z.uuid() });

async function call<T>(db: SupabaseClient, name: string, args: object, result: z.ZodType<T>): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw databaseError(`${name} failed`, error);
  return result.parse(data);
}

/** Returns the pause id. Sending the same dates again returns the same pause. */
export async function pauseSubscription(db: SupabaseClient, actor: string, input: unknown): Promise<string> {
  const p = pauseSchema.parse(input);
  return call(
    db,
    "pause_subscription",
    {
      p_subscription_id: p.subscriptionId,
      p_start: p.startDate,
      p_resume: p.returnDate,
      p_reason: p.reason || null,
      p_actor: actor,
    },
    z.string(),
  );
}

/** Comes back earlier or later. Returns false if the date was already this one. */
export async function changeReturnDate(db: SupabaseClient, actor: string, input: unknown): Promise<boolean> {
  const p = changeSchema.parse(input);
  return call(db, "change_pause", { p_pause_id: p.pauseId, p_resume: p.returnDate, p_actor: actor }, z.boolean());
}

/** Cancels a pause that has not started. Returns false if it was already cancelled. */
export async function cancelPause(db: SupabaseClient, actor: string, input: unknown): Promise<boolean> {
  const p = cancelSchema.parse(input);
  return call(db, "cancel_pause", { p_pause_id: p.pauseId, p_actor: actor }, z.boolean());
}

const rows = z.array(z.object({ id: z.string(), start_date: date, resume_date: date.nullable() }));

/** All pauses of a subscription, past and planned, except cancelled ones. */
export async function getPauses(db: SupabaseClient, subscriptionId: string): Promise<(Pause & { id: string })[]> {
  const { data, error } = await db
    .from("subscription_pauses")
    .select("id, start_date, resume_date")
    .eq("subscription_id", subscriptionId)
    .is("cancelled_at", null)
    .order("start_date");
  if (error) throw new Error(`Could not read the pauses: ${error.message}`);
  return rows.parse(data).map((row) => ({ id: row.id, startDate: row.start_date, returnDate: row.resume_date }));
}
