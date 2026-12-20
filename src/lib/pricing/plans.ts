// Lets the owner set up subscription groups (the subscription_types table), plans and prices.
// SERVER ONLY: `db` is the admin client, `actor` is the owner's login id from the session.
// A price is never changed or deleted: a new price is a new row with a later start. A subscription keeps the
// price, servings and discount it was bought with, so nothing here can touch existing subscriptions.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { rupeesToPaise } from "../money";
import { addDays } from "../schedule/calendar";
import { indianDate } from "./price";

export class NameInUseError extends Error {
  constructor(name: string) {
    super(`The name "${name}" is already used. Choose another one.`);
  }
}

const name = z.string().trim().min(1, "Enter a name").max(80, "The name is too long");
const MAX_RUPEES = 1_000_000;
const rupees = z.string().transform((text, ctx) => {
  const clean = text.replace(/[₹,\s]/g, "");
  const paise = /^\d{1,7}(\.\d{1,2})?$/.test(clean) ? rupeesToPaise(clean) : 0;
  if (paise > 0 && paise <= MAX_RUPEES * 100) return paise;
  ctx.addIssue({ code: "custom", message: "Enter an amount in rupees, such as 3816" });
  return z.NEVER;
});
const optionalRupees = z.union([z.literal("").transform(() => null), rupees]);

const groupSchema = z.strictObject({ name });
const groupItemsSchema = z.strictObject({ groupId: z.uuid(), itemIds: z.array(z.uuid()).max(1000) });
const planSchema = z.strictObject({
  groupId: z.uuid(),
  name,
  duration: z.enum(["weekly", "half_monthly", "monthly"], "Choose how long the plan is"),
  servings: z.coerce.number("Enter the number of servings").int().min(1, "Enter the number of servings").max(366),
  price: rupees,
  itemLimit: optionalRupees,
});
const priceSchema = z.strictObject({
  planId: z.uuid(),
  price: rupees,
  startDate: z.union([z.literal("").transform(() => null), z.iso.date("Choose a date")]),
});
const onSaleSchema = z.strictObject({ kind: z.enum(["group", "plan"]), id: z.uuid(), onSale: z.boolean() });
const idRow = z.object({ id: z.string() });

type DbError = { message: string; code?: string } | null;
function check(error: DbError, what: string) {
  if (error) throw new Error(`Could not ${what}: ${error.message}`);
}

async function audit(db: SupabaseClient, actor: string, action: string, entity: string, id: string, after: object) {
  const { error } = await db
    .from("audit_logs")
    .insert({ actor_auth_user_id: actor, action, entity, entity_id: id, after_data: after });
  check(error, "write the audit log");
}

/** Returns the new group's id. It sells nothing until it has a plan with a price. */
export async function createGroup(db: SupabaseClient, actor: string, input: unknown): Promise<string> {
  const group = groupSchema.parse(input);
  const { data, error } = await db.from("subscription_types").insert({ name: group.name }).select("id").single();
  if (error?.code === "23505") throw new NameInUseError(group.name);
  check(error, "save the group");
  const { id } = idRow.parse(data);
  await audit(db, actor, "group_created", "subscription_types", id, { name: group.name });
  return id;
}

/** Makes the group cover exactly these menu items. Safe to repeat. */
export async function setGroupItems(db: SupabaseClient, actor: string, input: unknown): Promise<void> {
  const { groupId, itemIds } = groupItemsSchema.parse(input);
  const current = await db.from("subscription_type_items").select("menu_item_id").eq("subscription_type_id", groupId);
  check(current.error, "read the menu items of the group");
  const before = new Set(z.array(z.object({ menu_item_id: z.string() })).parse(current.data).map((r) => r.menu_item_id));
  const wanted = new Set(itemIds);
  const added = [...wanted].filter((id) => !before.has(id));
  const removed = [...before].filter((id) => !wanted.has(id));

  if (added.length > 0) {
    const { error } = await db
      .from("subscription_type_items")
      .upsert(added.map((id) => ({ subscription_type_id: groupId, menu_item_id: id })), { ignoreDuplicates: true });
    check(error, "add the menu items");
  }
  if (removed.length > 0) {
    const { error } = await db
      .from("subscription_type_items")
      .delete()
      .eq("subscription_type_id", groupId)
      .in("menu_item_id", removed);
    check(error, "remove the menu items");
  }
  if (added.length + removed.length > 0) {
    await audit(db, actor, "group_items_changed", "subscription_types", groupId, { added, removed });
  }
}

/** Adds a plan and its first price. If the price cannot be saved, the plan stays off sale without one. */
export async function createPlan(db: SupabaseClient, actor: string, input: unknown): Promise<void> {
  const plan = planSchema.parse(input);
  const { data, error } = await db
    .from("plans")
    .insert({
      subscription_type_id: plan.groupId,
      name: plan.name,
      duration_code: plan.duration,
      servings: plan.servings,
      max_item_price_paise: plan.itemLimit,
    })
    .select("id")
    .single();
  if (error?.code === "23505") throw new NameInUseError(plan.name);
  check(error, "save the plan");
  const { id } = idRow.parse(data);
  const saved = await db.from("plan_prices").insert({ plan_id: id, price_paise: plan.price });
  check(saved.error, "save the price");
  await audit(db, actor, "plan_created", "plans", id, {
    name: plan.name,
    servings: plan.servings,
    price_paise: plan.price,
    max_item_price_paise: plan.itemLimit,
  });
}

export class PriceInThePastError extends Error {
  constructor() {
    super("A new price cannot start in the past");
  }
}

/** A new price from now, or from the start of a later day (Indian time). Setting a day again replaces it. */
export async function setPlanPrice(
  db: SupabaseClient,
  actor: string,
  input: unknown,
  at: Date = new Date(),
): Promise<void> {
  const { planId, price, startDate } = priceSchema.parse(input);
  const today = indianDate(at);
  if (startDate && startDate < today) throw new PriceInThePastError();

  let start = at;
  if (startDate && startDate > today) {
    start = new Date(`${startDate}T00:00:00+05:30`);
    // Prices cannot be edited, so a second price for the same day starts one second later and wins.
    const { data, error } = await db
      .from("plan_prices")
      .select("valid_from")
      .eq("plan_id", planId)
      .gte("valid_from", start.toISOString())
      .lt("valid_from", new Date(`${addDays(startDate, 1)}T00:00:00+05:30`).toISOString())
      .order("valid_from", { ascending: false })
      .limit(1)
      .maybeSingle();
    check(error, "read the prices");
    const last = z.object({ valid_from: z.string() }).nullable().parse(data);
    if (last) start = new Date(new Date(last.valid_from).getTime() + 1000);
  }

  const validFrom = start.toISOString();
  const { error } = await db.from("plan_prices").insert({ plan_id: planId, price_paise: price, valid_from: validFrom });
  check(error, "save the price");
  await audit(db, actor, "price_set", "plans", planId, { price_paise: price, valid_from: validFrom });
}

/** Stops or restarts selling a plan or a whole group. Subscriptions already bought carry on. */
export async function setOnSale(db: SupabaseClient, actor: string, input: unknown): Promise<void> {
  const { kind, id, onSale } = onSaleSchema.parse(input);
  const table = kind === "group" ? "subscription_types" : "plans";
  const { error } = await db.from(table).update({ active: onSale }).eq("id", id);
  check(error, "change what is on sale");
  await audit(db, actor, onSale ? "sale_started" : "sale_stopped", table, id, { active: onSale });
}

export interface PriceRow {
  price_paise: number;
  valid_from: string;
}

/**
 * The price in force and the ones to come, one per day. The same rule as quotePlan(): the latest start that
 * has begun wins.
 */
export function currentAndUpcoming(rows: readonly PriceRow[], at: Date) {
  const sorted = [...rows].sort((a, b) => Date.parse(a.valid_from) - Date.parse(b.valid_from));
  const started = sorted.filter((row) => Date.parse(row.valid_from) <= at.getTime());
  const byDay = new Map<string, number>();
  for (const row of sorted.slice(started.length)) byDay.set(indianDate(new Date(row.valid_from)), row.price_paise);
  return {
    current: started.at(-1)?.price_paise ?? null,
    upcoming: [...byDay].map(([date, pricePaise]) => ({ date, pricePaise })),
  };
}
