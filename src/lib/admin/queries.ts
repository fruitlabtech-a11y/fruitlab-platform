// What the owner's screens show. Reads only. SERVER ONLY: `db` is the admin client.
// Drinks left always come from balance.ts, and a payment's state from paymentState().

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { ledgerRows, servingsLeft } from "../ledger/store";
import { messageSchema, messageText } from "../messaging/templates";
import { paymentState } from "../payments/payments";
import { currentAndUpcoming } from "../pricing/plans";

/** The most rows a list shows. The screen says so when there are more. */
export const LIST_LIMIT = 500;

const outletRow = z.object({ id: z.string(), name: z.string() });
const customerRow = z.object({
  id: z.string(),
  full_name: z.string(),
  mobile: z.string(),
  status: z.string(),
  outlets: z.object({ name: z.string() }).nullable(),
});
export const paymentRow = z.object({
  status: z.enum(["initiated", "failed", "successful", "flagged", "refunded"]),
  problem: z.string().nullable(),
  expires_at: z.string(),
  paid_at: z.string().nullable(),
  refunds: z.object({ status: z.enum(["requested", "done"]) }).nullish(),
});
const subscriptionRow = z.object({
  id: z.string(),
  status: z.string(),
  total_servings: z.int(),
  price_paid_paise: z.int(),
  discount_paise: z.int(),
  start_date: z.string(),
  created_at: z.string(),
  plans: z.object({ name: z.string() }),
  payments: paymentRow.extend({ id: z.string() }).nullable(),
  subscription_ledger: ledgerRows,
});
const paymentListRow = paymentRow.extend({
  id: z.string(),
  customer_id: z.string(),
  amount_paise: z.int(),
  created_at: z.string(),
  customers: z.object({ full_name: z.string() }),
  subscriptions: z.object({ plans: z.object({ name: z.string() }) }),
});

/** A refund settles every problem except a second payment, which must still be returned. */
export const openProblem = (p: { status: string; problem: string | null }) =>
  p.status === "refunded" && p.problem !== "paid_twice" ? null : p.problem;

type Reply = { data: unknown; error: { message: string } | null };

function read<T>(what: string, { data, error }: Reply, shape: z.ZodType<T>): T {
  if (error) throw new Error(`Could not read the ${what}: ${error.message}`);
  return shape.parse(data);
}

export async function listOutlets(db: SupabaseClient) {
  return read(
    "outlets",
    await db.from("outlets").select("id, name").eq("active", true).order("name"),
    z.array(outletRow),
  );
}

export async function listCustomers(db: SupabaseClient) {
  const rows = read(
    "customers",
    await db.from("customers").select("id, full_name, mobile, status, outlets(name)").order("full_name").limit(LIST_LIMIT),
    z.array(customerRow),
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.full_name,
    mobile: row.mobile,
    status: row.status,
    outlet: row.outlets?.name ?? "No outlet",
  }));
}

/** One customer with all their subscriptions, newest first. Null if there is no such customer. */
export async function getCustomer(db: SupabaseClient, customerId: string, at: Date = new Date()) {
  const [customerReply, subscriptionsReply] = await Promise.all([
    db.from("customers").select("id, full_name, mobile, status, outlets(name)").eq("id", customerId).maybeSingle(),
    db
      .from("subscriptions")
      .select(
        "id, status, total_servings, price_paid_paise, discount_paise, start_date, created_at, plans(name), " +
          "payments(id, status, problem, expires_at, paid_at, refunds(status)), subscription_ledger(entry_type, quantity)",
      )
      .eq("customer_id", customerId)
      .order("created_at", { ascending: false }),
  ]);
  const customer = read("customer", customerReply, customerRow.nullable());
  if (!customer) return null;
  return {
    id: customer.id,
    name: customer.full_name,
    mobile: customer.mobile,
    status: customer.status,
    outlet: customer.outlets?.name ?? "No outlet",
    subscriptions: read("subscriptions", subscriptionsReply, z.array(subscriptionRow)).map((row) => ({
      id: row.id,
      plan: row.plans.name,
      status: row.status,
      servings: row.total_servings,
      left: servingsLeft(row.subscription_ledger),
      pricePaise: row.price_paid_paise,
      discountPaise: row.discount_paise,
      startDate: row.start_date,
      paymentId: row.payments?.id ?? null,
      payment: paymentState(row.payments, at),
      problem: row.payments && openProblem(row.payments),
    })),
  };
}

const paymentListColumns =
  "id, customer_id, amount_paise, status, problem, expires_at, paid_at, created_at, " +
  "customers(full_name), subscriptions(plans(name))";

/** The latest orders first. */
export async function listPayments(db: SupabaseClient, at: Date = new Date()) {
  const reply = await db
    .from("payments")
    .select(`${paymentListColumns}, refunds(status)`)
    .order("created_at", { ascending: false })
    .limit(LIST_LIMIT);
  return paymentList(reply, at);
}

/** Payments that wait for the owner, however old: a decision, a second payment, or an unfinished refund. */
export async function listOpenPayments(db: SupabaseClient, at: Date = new Date()) {
  const [flagged, refunds] = await Promise.all([
    db
      .from("payments")
      .select(`${paymentListColumns}, refunds(status)`)
      .or("status.eq.flagged,problem.eq.paid_twice")
      .order("created_at"),
    db
      .from("payments")
      .select(`${paymentListColumns}, refunds!inner(status)`)
      .eq("refunds.status", "requested")
      .order("created_at"),
  ]);
  const all = [...paymentList(flagged, at), ...paymentList(refunds, at)];
  return [...new Map(all.map((payment) => [payment.id, payment])).values()];
}

function paymentList(reply: Reply, at: Date) {
  return read("payments", reply, z.array(paymentListRow)).map((row) => ({
    id: row.id,
    customerId: row.customer_id,
    customer: row.customers.full_name,
    plan: row.subscriptions.plans.name,
    amountPaise: row.amount_paise,
    state: paymentState(row, at),
    problem: openProblem(row),
    when: row.paid_at ?? row.created_at,
  }));
}

/** The UPI number the owner typed for a payment at the outlet, without what we store in front of it. */
export const upiReference = (p: { gateway_payment_id: string | null }) =>
  /^outlet_upi_(\d{12})$/.exec(p.gateway_payment_id ?? "")?.[1] ?? null;

const paymentDetailRow = paymentListRow.extend({
  amount_received_paise: z.int().nullable(),
  method: z.string().nullable(),
  gateway_payment_id: z.string().nullable(),
  taken_at_outlet: z.boolean(),
  subscriptions: z.object({ status: z.string(), plans: z.object({ name: z.string() }) }),
  refunds: z.object({ status: z.enum(["requested", "done"]), reason: z.string(), amount_paise: z.int() }).nullable(),
});

/** One payment with everything needed to decide about it. Null if there is no such payment. */
export async function getPayment(db: SupabaseClient, paymentId: string, at: Date = new Date()) {
  const row = read(
    "payment",
    await db
      .from("payments")
      .select(
        "id, customer_id, amount_paise, amount_received_paise, method, gateway_payment_id, taken_at_outlet, status, problem, expires_at, " +
          "paid_at, created_at, customers(full_name), subscriptions(status, plans(name)), refunds(status, reason, amount_paise)",
      )
      .eq("id", paymentId)
      .maybeSingle(),
    paymentDetailRow.nullable(),
  );
  if (!row) return null;
  return {
    id: row.id,
    customerId: row.customer_id,
    customer: row.customers.full_name,
    plan: row.subscriptions.plans.name,
    subscriptionStatus: row.subscriptions.status,
    duePaise: row.amount_paise,
    receivedPaise: row.amount_received_paise,
    method: row.method,
    upiReference: upiReference(row),
    atOutlet: row.taken_at_outlet,
    state: paymentState(row, at),
    problem: openProblem(row),
    orderedAt: row.created_at,
    paidAt: row.paid_at,
    refund: row.refunds && { reason: row.refunds.reason, amountPaise: row.refunds.amount_paise },
  };
}

const messageRow = z
  .object({
    id: z.string(),
    customer_id: z.string(),
    created_at: z.string(),
    customers: z.object({ full_name: z.string() }),
  })
  .and(messageSchema);

/** The latest messages first, in the words the customer would read. */
export async function listMessages(db: SupabaseClient) {
  const rows = read(
    "messages",
    await db
      .from("notifications")
      .select("id, customer_id, event, facts, created_at, customers(full_name)")
      .order("created_at", { ascending: false })
      .limit(LIST_LIMIT),
    z.array(messageRow),
  );
  return rows.map((row) => ({
    id: row.id,
    customerId: row.customer_id,
    customer: row.customers.full_name,
    text: messageText(row, row.customers.full_name, new Date(row.created_at)),
    when: row.created_at,
  }));
}

const groupRow = z.object({
  id: z.string(),
  name: z.string(),
  active: z.boolean(),
  subscription_type_items: z.array(z.object({ menu_item_id: z.string() })),
  plans: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      servings: z.int(),
      max_item_price_paise: z.int().nullable(),
      active: z.boolean(),
      plan_prices: z.array(z.object({ price_paise: z.int(), valid_from: z.string() })),
    }),
  ),
});
const menuItemRow = z.object({ id: z.string(), category: z.string(), name: z.string(), price_paise: z.int(), active: z.boolean() });

/** Every subscription group with its plans and prices, also the ones that are not on sale. */
export async function listGroups(db: SupabaseClient, at: Date = new Date()) {
  const rows = read(
    "plans",
    await db
      .from("subscription_types")
      .select(
        "id, name, active, subscription_type_items(menu_item_id), " +
          "plans(id, name, servings, max_item_price_paise, active, plan_prices(price_paise, valid_from))",
      )
      .order("name"),
    z.array(groupRow),
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    onSale: row.active,
    itemIds: row.subscription_type_items.map((item) => item.menu_item_id),
    plans: row.plans
      .map((plan) => ({
        id: plan.id,
        name: plan.name,
        servings: plan.servings,
        itemLimitPaise: plan.max_item_price_paise,
        onSale: plan.active,
        ...currentAndUpcoming(plan.plan_prices, at),
      }))
      .sort((a, b) => a.servings - b.servings || a.name.localeCompare(b.name)),
  }));
}

export async function listMenuItems(db: SupabaseClient) {
  return read(
    "menu",
    await db.from("menu_items").select("id, category, name, price_paise, active").order("category").order("name"),
    z.array(menuItemRow),
  );
}

const closedRow = z.object({
  id: z.string(),
  outlet_id: z.string().nullable(),
  holiday_date: z.string(),
  reason: z.string(),
  outlets: z.object({ name: z.string() }).nullable(),
});

/** Closed days from a date onwards. outletId is null when every outlet is closed. */
export async function listClosedDays(db: SupabaseClient, from: string) {
  const rows = read(
    "closed days",
    await db
      .from("holidays")
      .select("id, outlet_id, holiday_date, reason, outlets(name)")
      .gte("holiday_date", from)
      .order("holiday_date")
      .limit(LIST_LIMIT),
    z.array(closedRow),
  );
  return rows.map((row) => ({
    id: row.id,
    outletId: row.outlet_id,
    outlet: row.outlets?.name ?? "All outlets",
    date: row.holiday_date,
    reason: row.reason,
  }));
}
