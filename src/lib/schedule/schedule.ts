// The daily delivery lists, closed days and expected end dates. SERVER ONLY: `db` is the admin client.
// The database decides who is on a list (supabase/migrations/0004_delivery_schedule.sql).

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getRemainingServings } from "../ledger/store";
import { indianDate } from "../pricing/price";
import { databaseError } from "../rule-error";
import { getPauses } from "../subscriptions/pauses";
import { addDays, earliestDeliveryDay, expectedEndDate } from "./calendar";

const dateSchema = z.iso.date("Choose a date");
const reasonSchema = z.string().trim().min(1, "Write a reason").max(200, "The reason is too long");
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

/** Makes one outlet's list. Returns how many deliveries were added, so a repeat returns 0. */
export async function makeDailyList(db: SupabaseClient, outletId: string, date: string): Promise<number> {
  const { data, error } = await db.rpc("generate_deliveries", { p_outlet_id: outletId, p_date: dateSchema.parse(date) });
  if (error) throw databaseError("Could not make the delivery list", error);
  return count.parse(data);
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
    p_reason: reasonSchema.parse(reason),
    p_actor: actor,
  });
  if (error) throw databaseError("Could not close the day", error);
  return count.parse(data);
}

/**
 * Owner only. Undoes closeDay() for the same outlet, or for all when outletId is null. Returns how many
 * deliveries went back on the list. Safe to repeat.
 */
export async function reopenDay(
  db: SupabaseClient,
  outletId: string | null,
  date: string,
  actor: string,
): Promise<number> {
  const { data, error } = await db.rpc("reopen_day", {
    p_outlet_id: outletId,
    p_date: dateSchema.parse(date),
    p_actor: actor,
  });
  if (error) throw databaseError("Could not reopen the day", error);
  return count.parse(data);
}

const named = z.object({ name: z.string() });
const listRows = z.array(
  z.object({
    id: z.string(),
    status: z.string(),
    reason_code: z.string().nullable(),
    status_reason: z.string().nullable(),
    menu_item_id: z.string().nullable(),
    menu_items: named.nullable(),
    delivery_status_history: z.array(
      z.object({
        from_status: z.string(),
        to_status: z.string(),
        note: z.string().nullable(),
        actor_auth_user_id: z.string().nullable(),
        created_at: z.string(),
      }),
    ),
    subscriptions: z.object({
      plans: named.extend({ id: z.string() }),
      customers: z.object({
        id: z.string(),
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
      "id, status, reason_code, status_reason, menu_item_id, menu_items(name), delivery_status_history(from_status, to_status, note, actor_auth_user_id, created_at), subscriptions!subscription_id(plans(id, name), customers(id, full_name, mobile, address_line, area, landmark, pincode))",
    )
    .eq("outlet_id", outletId)
    .eq("scheduled_date", dateSchema.parse(date));
  if (error) throw new Error(`Could not read the delivery list: ${error.message}`);

  return listRows
    .parse(data)
    .map(({ id, status, reason_code, status_reason, menu_item_id, menu_items, delivery_status_history, subscriptions }) => {
      const { plans, customers: c } = subscriptions;
      const history = [...delivery_status_history].sort((a, b) => b.created_at.localeCompare(a.created_at));
      const last = history[0];
      // The same status twice means that only the drink changed (0010_drink_choice.sql).
      const drinkStep = history.find((h) => h.from_status === h.to_status);
      return {
      deliveryId: id,
      status,
      reasonCode: reason_code,
      note: status_reason,
      customerId: c.id,
      customerName: c.full_name,
      mobile: c.mobile,
      address: [c.address_line, c.area, c.landmark, c.pincode].filter(Boolean).join(", "),
      planId: plans.id,
      planName: plans.name,
      itemId: menu_item_id,
      itemName: menu_items?.name ?? null,
      drinkNote: drinkStep?.note ?? null,
      lastStep: last ? { actor: last.actor_auth_user_id, at: last.created_at } : null,
    };
    })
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
