// What a customer sees about themselves. SERVER ONLY. `mine` acts as the signed-in customer, so the database
// refuses anyone else's records. `db` is the admin client, used only for the names of plans and drinks: those
// are the same for everybody, and must stay readable after something is no longer sold.
// Internal notes, reasons, staff and prices are never read here.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { ledgerRows, servingsLeft } from "../ledger/store";
import { indianDate } from "../pricing/price";
import { getExpectedEndDate } from "../schedule/schedule";
import { getPauses } from "../subscriptions/pauses";

/** The most deliveries the page shows, over all subscriptions. */
export const OWN_DELIVERIES = 100;

const subscriptionRows = z.array(
  z.object({
    id: z.string(),
    plan_id: z.string(),
    status: z.string(),
    total_servings: z.int(),
    start_date: z.string(),
    subscription_ledger: ledgerRows,
  }),
);
const deliveryRows = z.array(
  z.object({
    id: z.string(),
    subscription_id: z.string(),
    scheduled_date: z.string(),
    menu_item_id: z.string().nullable(),
    status: z.string(),
    reason_code: z.string().nullable(),
  }),
);
const nameRows = z.array(z.object({ id: z.string(), name: z.string() }));

type Reply = { data: unknown; error: { message: string } | null };
function read<T>(what: string, { data, error }: Reply, shape: z.ZodType<T>): T {
  if (error) throw new Error(`Could not read the ${what}: ${error.message}`);
  return shape.parse(data);
}

async function names(db: SupabaseClient, table: "plans" | "menu_items", ids: string[]) {
  if (ids.length === 0) return new Map<string, string>();
  const rows = read("names", await db.from(table).select("id, name").in("id", [...new Set(ids)]), nameRows);
  return new Map(rows.map((row) => [row.id, row.name]));
}

/** What happened to a delivery, in words for the customer. `note` says what it did to their servings. */
export function deliveryText(
  d: { date: string; status: string; reasonCode: string | null },
  today: string,
): { title: string; note: string | null } {
  switch (d.status) {
    case "delivered":
      return d.reasonCode === "customer_unavailable"
        ? { title: "We could not reach you", note: "This used one serving." }
        : { title: "Delivered", note: null };
    case "failed":
      return { title: "We could not deliver", note: "No serving was used." };
    case "skipped":
      return { title: "Skipped", note: "No serving was used." };
    case "dispatched":
      return { title: d.date < today ? "Not confirmed yet" : "On its way", note: null };
    default:
      return { title: d.date < today ? "Not confirmed yet" : "Planned", note: null };
  }
}

/** The customer's paid subscriptions, the running ones first, each with its deliveries, newest first. */
export async function getOwnSubscriptions(
  mine: SupabaseClient,
  db: SupabaseClient,
  customerId: string,
  at: Date = new Date(),
) {
  const today = indianDate(at);
  const subscriptions = read(
    "subscriptions",
    await mine
      .from("subscriptions")
      .select("id, plan_id, status, total_servings, start_date, subscription_ledger(entry_type, quantity)")
      .eq("customer_id", customerId) // also when this login could see more
      .not("activated_at", "is", null)
      .order("created_at", { ascending: false }),
    subscriptionRows,
  );
  if (subscriptions.length === 0) return [];

  const [deliveries, plans] = await Promise.all([
    mine
      .from("deliveries")
      .select("id, subscription_id, scheduled_date, menu_item_id, status, reason_code")
      .in("subscription_id", subscriptions.map((s) => s.id))
      .order("scheduled_date", { ascending: false })
      .limit(OWN_DELIVERIES)
      .then((reply) => read("deliveries", reply, deliveryRows)),
    names(db, "plans", subscriptions.map((s) => s.plan_id)),
  ]);
  const drinks = await names(db, "menu_items", deliveries.flatMap((d) => d.menu_item_id ?? []));

  const list = await Promise.all(
    subscriptions.map(async (s) => {
      const running = s.status === "active";
      const [pauses, lastDay] = running
        ? await Promise.all([getPauses(mine, s.id), getExpectedEndDate(mine, s.id, at)])
        : [[], null];
      const coming = pauses.filter((p) => p.returnDate === null || p.returnDate > today);
      return {
        id: s.id,
        plan: plans.get(s.plan_id) ?? "Subscription",
        running,
        // A pause is a matter of dates; the stored status stays active.
        status: running && coming.some((p) => p.startDate <= today) ? "paused" : s.status,
        servings: s.total_servings,
        left: servingsLeft(s.subscription_ledger),
        startDate: s.start_date,
        lastDay,
        pauses: coming.map(({ startDate, returnDate }) => ({ startDate, returnDate })),
        deliveries: deliveries
          .filter((d) => d.subscription_id === s.id)
          .map((d) => ({
            id: d.id,
            date: d.scheduled_date,
            drink: (d.menu_item_id && drinks.get(d.menu_item_id)) || null,
            ...deliveryText({ date: d.scheduled_date, status: d.status, reasonCode: d.reason_code }, today),
          })),
      };
    }),
  );
  return list.sort((a, b) => Number(b.running) - Number(a.running));
}
