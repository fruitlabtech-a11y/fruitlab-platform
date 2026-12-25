// Which drink each customer gets on each day. SERVER ONLY: `db` is the admin client.
// The database holds the rules: what a plan covers, when a week closes and what is repeated
// (supabase/migrations/0010_drink_choice.sql and 0011). `actor` comes from the session, never from the browser's data.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { databaseError } from "../rule-error";
import { addDays } from "../schedule/calendar";

const date = z.iso.date("Choose a date");

const chooseSchema = z.strictObject({
  subscriptionId: z.uuid(),
  /** Day to menu item. Days that are left out stay as they are. */
  choices: z
    .record(date, z.uuid("Choose a drink"))
    .refine((c) => Object.keys(c).length > 0, "Choose at least one drink")
    .refine((c) => Object.keys(c).length <= 6, "Choose one week at a time"),
});
const changeSchema = z.strictObject({
  deliveryId: z.uuid(),
  itemId: z.uuid("Choose a drink"),
  reason: z.string().trim().max(200, "The reason is too long").optional(),
});

async function call<T>(db: SupabaseClient, name: string, args: object, result: z.ZodType<T>): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw databaseError(`${name} failed`, error);
  return result.parse(data);
}

/** Saves all the days or none. Returns how many days changed, so a repeat returns 0. */
export async function chooseDrinks(db: SupabaseClient, actor: string, input: unknown): Promise<number> {
  const { subscriptionId, choices } = chooseSchema.parse(input);
  return call(
    db,
    "choose_drinks",
    { p_subscription_id: subscriptionId, p_choices: choices, p_actor: actor },
    z.int().nonnegative(),
  );
}

/** Sets or swaps the drink of a delivery that is on a list. A swap needs a reason. False after a second tap. */
export async function setDeliveryDrink(db: SupabaseClient, actor: string, input: unknown): Promise<boolean> {
  const { deliveryId, itemId, reason } = changeSchema.parse(input);
  return call(
    db,
    "set_delivery_drink",
    { p_delivery_id: deliveryId, p_menu_item_id: itemId, p_reason: reason || null, p_actor: actor },
    z.boolean(),
  );
}

const items = z.array(z.object({ id: z.string(), category: z.string(), name: z.string() }));
export type CoveredItem = z.infer<typeof items>[number];

/** The drinks each plan covers, by plan id. */
export async function getCoveredItems(db: SupabaseClient): Promise<Map<string, CoveredItem[]>> {
  return new Map(Object.entries(await call(db, "covered_items", {}, z.record(z.string(), items))));
}

const weekRows = z.array(
  z.object({
    subscription_id: z.string(),
    plan_id: z.string(),
    plan: z.string(),
    customer_id: z.string(),
    customer: z.string(),
    closes_at: z.string(),
    days: z.array(
      z.object({
        date,
        /** off: nothing will be delivered. missing: Fruit Lab must choose. */
        state: z.enum(["listed", "off", "chosen", "repeat", "missing"]),
        status: z.string().nullable(),
        item_id: z.string().nullable(),
        item: z.string().nullable(),
        can_change: z.boolean(),
      }),
    ),
  }),
);
export type DrinkWeek = z.infer<typeof weekRows>[number];

/** The week that starts on `monday`, for every running subscription of an outlet or for one subscription. */
export async function getDrinkWeek(
  db: SupabaseClient,
  of: { outletId: string } | { subscriptionId: string },
  monday: string,
): Promise<DrinkWeek[]> {
  return call(
    db,
    "drink_week",
    {
      p_outlet_id: "outletId" in of ? of.outletId : null,
      p_subscription_id: "subscriptionId" in of ? of.subscriptionId : null,
      p_monday: date.parse(monday),
    },
    weekRows,
  );
}

/** The Mondays of the week being delivered and the one after. On a Sunday that is the coming week. */
export function currentMondays(today: string): [string, string] {
  const tomorrow = addDays(today, 1);
  const monday = addDays(tomorrow, -((new Date(`${tomorrow}T00:00:00Z`).getUTCDay() + 6) % 7));
  // On a Saturday "tomorrow" is a Sunday, which still belongs to the week that began on Monday.
  return [monday, addDays(monday, 7)];
}

/** needed: Fruit Lab must choose. repeats: at least one day repeats last week. */
export function weekState(week: Pick<DrinkWeek, "days">): "needed" | "repeats" | "chosen" | "none" {
  const has = (state: string) => week.days.some((d) => d.state === state);
  if (has("missing") || week.days.some((d) => d.status === "scheduled" && !d.item)) return "needed";
  if (has("repeat")) return "repeats";
  return week.days.some((d) => d.item) ? "chosen" : "none";
}

/** What the kitchen still has to make: each drink with how many, most first. A null name has no drink yet. */
export function stillToMake(list: readonly { status: string; itemName: string | null }[]) {
  const counts = new Map<string | null, number>();
  for (const { status, itemName } of list) {
    if (status === "scheduled") counts.set(itemName, (counts.get(itemName) ?? 0) + 1);
  }
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || (a.name ?? "").localeCompare(b.name ?? ""));
}
