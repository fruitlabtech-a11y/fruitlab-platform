// The daily delivery lists, closed days and expected end dates. SERVER ONLY: `db` is the admin client.
// The database decides who is on a list (supabase/migrations/0004_delivery_schedule.sql).

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getRemainingServings } from "../ledger/store";
import { indianDate } from "../pricing/price";
import { getPauses } from "../subscriptions/pauses";
import { addDays, earliestDeliveryDay, expectedEndDate } from "./calendar";

const dateSchema = z.iso.date();
const count = z.int().nonnegative();

/** Closed days from a date onwards, for one outlet including those that apply to every outlet. */
export async function getClosedDays(db: SupabaseClient, outletId: string, from: string): Promise<Set<string>> {
  const { data, error } = await db
    .from("holidays")
    .select("holiday_date")
    .gte("holiday_date", from)
    .or(`outlet_id.is.null,outlet_id.eq.${outletId}`);
  if (error) throw new Error(`Could not read the closed days: ${error.message}`);
  return new Set(z.array(z.object({ holiday_date: dateSchema })).parse(data).map((row) => row.holiday_date));
}

/**
 * Makes the delivery list of every outlet for one day. Run it after the cutoff the evening before.
 * Safe to repeat. If an outlet fails, the others are still made and the error names the failed ones.
 */
export async function generateDailyLists(db: SupabaseClient, date: string) {
  dateSchema.parse(date);
  const { data, error } = await db.from("outlets").select("id, name").order("name");
  if (error) throw new Error(`Could not read the outlets: ${error.message}`);

  const made: { outlet: string; created: number }[] = [];
  const failed: string[] = [];
  for (const outlet of z.array(z.object({ id: z.string(), name: z.string() })).parse(data)) {
    const result = await db.rpc("generate_deliveries", { p_outlet_id: outlet.id, p_date: date });
    if (result.error) failed.push(`${outlet.name}: ${result.error.message}`);
    else made.push({ outlet: outlet.name, created: count.parse(result.data) });
  }
  if (failed.length > 0) throw new Error(`Delivery list for ${date} failed for ${failed.join("; ")}`);
  return made;
}

/** Closes a day for one outlet, or all when outletId is null. Returns how many deliveries were skipped. */
export async function closeDay(
  db: SupabaseClient,
  outletId: string | null,
  date: string,
  reason: string,
  actor: string,
): Promise<number> {
  const { data, error } = await db.rpc("close_day", {
    p_outlet_id: outletId,
    p_date: dateSchema.parse(date),
    p_reason: reason,
    p_actor: actor,
  });
  if (error) throw new Error(`Could not close the day: ${error.message}`);
  return count.parse(data);
}

const named = z.object({ name: z.string() });
const listRows = z.array(
  z.object({
    id: z.string(),
    status: z.string(),
    menu_items: named.nullable(),
    subscriptions: z.object({
      plans: named,
      customers: z.object({
        full_name: z.string(),
        mobile: z.string(),
        address_line: z.string().nullable(),
        area: z.string().nullable(),
        landmark: z.string().nullable(),
        pincode: z.string().nullable(),
      }),
    }),
  }),
);

/** One outlet's list for one day. The caller must check that the person may see this outlet. */
export async function getDeliveryList(db: SupabaseClient, outletId: string, date: string) {
  const { data, error } = await db
    .from("deliveries")
    .select(
      "id, status, menu_items(name), subscriptions!subscription_id(plans(name), customers(full_name, mobile, address_line, area, landmark, pincode))",
    )
    .eq("outlet_id", outletId)
    .eq("scheduled_date", dateSchema.parse(date));
  if (error) throw new Error(`Could not read the delivery list: ${error.message}`);

  return listRows
    .parse(data)
    .map(({ id, status, menu_items, subscriptions: { plans, customers: c } }) => ({
      deliveryId: id,
      status,
      customerName: c.full_name,
      mobile: c.mobile,
      address: [c.address_line, c.area, c.landmark, c.pincode].filter(Boolean).join(", "),
      planName: plans.name,
      itemName: menu_items?.name ?? null,
    }))
    .sort((a, b) => a.customerName.localeCompare(b.customerName));
}

const subscriptionRow = z.object({
  status: z.string(),
  start_date: dateSchema,
  activated_at: z.string().nullable(),
  outlet_id: z.string(),
  outlets: z.object({ daily_cutoff: z.string() }),
});

/**
 * The day the last serving should arrive, if nothing is missed. It is worked out each time, so closed,
 * paused and missed days move it. Null when it cannot be known: not active, no servings left, or paused
 * with no return date.
 */
export async function getExpectedEndDate(
  db: SupabaseClient,
  subscriptionId: string,
  at: Date = new Date(),
): Promise<string | null> {
  const { data, error } = await db
    .from("subscriptions")
    .select("status, start_date, activated_at, outlet_id, outlets(daily_cutoff)")
    .eq("id", subscriptionId)
    .single();
  if (error) throw new Error(`Could not read the subscription: ${error.message}`);
  const subscription = subscriptionRow.parse(data);
  if (subscription.status !== "active" || !subscription.activated_at) return null;

  const today = indianDate(at);
  const [servingsLeft, closedDays, pauses, openToday] = await Promise.all([
    getRemainingServings(db, subscriptionId),
    getClosedDays(db, subscription.outlet_id, today),
    getPauses(db, subscriptionId),
    db
      .from("deliveries")
      .select("id")
      .eq("subscription_id", subscriptionId)
      .eq("scheduled_date", today)
      .in("status", ["scheduled", "prepared", "dispatched"]),
  ]);
  if (openToday.error) throw new Error(`Could not read today's delivery: ${openToday.error.message}`);

  const stillToday = (openToday.data ?? []).length > 0;
  const firstDay = [
    subscription.start_date,
    earliestDeliveryDay(new Date(subscription.activated_at), subscription.outlets.daily_cutoff, closedDays),
    stillToday ? today : addDays(today, 1),
  ].reduce((latest, day) => (day > latest ? day : latest));
  return expectedEndDate(servingsLeft, firstDay, closedDays, pauses);
}
