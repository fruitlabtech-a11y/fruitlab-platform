// What outlet staff may do with a delivery. SERVER ONLY: `db` is the admin client. `staff` comes from
// requireStaff(), never from the browser. The database checks the outlet again and refuses skipping.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { indianDate } from "../pricing/price";
import { RuleError } from "../rule-error";
import { addDays } from "../schedule/calendar";
import { updateDelivery } from "./workflow";

const stepSchema = z.looseObject({
  deliveryId: z.uuid(),
  to: z.enum(["prepared", "dispatched", "delivered", "failed"]),
});
const deliveryRow = z.object({ scheduled_date: z.string() }).nullable();

/** Only a delivery of their own outlet, today's, or preparing tomorrow's. False after a second tap. */
export async function updateOwnDelivery(
  db: SupabaseClient,
  staff: { actor: string; outlet: { id: string } },
  input: unknown,
  at: Date = new Date(),
): Promise<boolean> {
  const step = stepSchema.parse(input);
  const { data, error } = await db
    .from("deliveries")
    .select("scheduled_date")
    .eq("id", step.deliveryId)
    .eq("outlet_id", staff.outlet.id)
    .maybeSingle();
  if (error) throw new Error(`Could not read the delivery: ${error.message}`);

  const today = indianDate(at);
  const date = deliveryRow.parse(data)?.scheduled_date;
  if (date !== today && !(date === addDays(today, 1) && step.to === "prepared")) {
    throw new RuleError("This delivery cannot be changed here. Ask the owner.");
  }
  return updateDelivery(db, staff.actor, step);
}
