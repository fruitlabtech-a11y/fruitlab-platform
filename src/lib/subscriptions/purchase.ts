// Creates a subscription that is waiting for payment. SERVER ONLY: `db` is the admin client.

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { indianDate } from "../pricing/price";
import { PlanNotOnSaleError, quotePlan, quoteRequestSchema, type PlanQuote } from "../pricing/quote";
import { earliestDeliveryDay, isDeliveryDay } from "../schedule/calendar";
import { getClosedDays } from "../schedule/schedule";

/** Everything the browser may send. Extra fields, such as an amount, are rejected. */
const purchaseRequestSchema = quoteRequestSchema.extend({ startDate: z.iso.date() });

/** Facts from the signed-in session, never from the browser's request. */
export interface Buyer {
  customerId: string;
  source: "app" | "admin";
  at?: Date;
}

export class CustomerCannotBuyError extends Error {
  constructor() {
    super("This customer cannot buy a subscription: the account must be active and have an outlet");
  }
}

export class InvalidStartDateError extends Error {
  constructor(readonly earliest: string) {
    super(`Deliveries cannot start on this day; the earliest day is ${earliest}`);
  }
}

const customerRow = z.object({
  status: z.string(),
  outlet_id: z.string().nullable(),
  outlets: z.object({ daily_cutoff: z.string() }).nullable(),
});
const planTypeRow = z.object({ subscription_type_id: z.string() });
const pastPurchaseRows = z.array(z.object({ plans: planTypeRow }));

/**
 * A new customer has never paid for any subscription. A renewal is buying a type they paid for before,
 * even after a gap. A first purchase of another type is neither. (docs/04-policy-decisions.md, P8)
 */
export function purchaseContext(paidTypeIds: readonly string[], typeId: string) {
  return { isNewCustomer: paidTypeIds.length === 0, isRenewal: paidTypeIds.includes(typeId) };
}

/** Who is buying, what they paid for before, and the first day deliveries can start. */
async function readBuyer(db: SupabaseClient, customerId: string, at: Date) {
  const [customerResult, historyResult] = await Promise.all([
    db.from("customers").select("status, outlet_id, outlets(daily_cutoff)").eq("id", customerId).maybeSingle(),
    db
      .from("subscriptions")
      .select("plans!inner(subscription_type_id)")
      .eq("customer_id", customerId)
      .not("activated_at", "is", null),
  ]);
  if (customerResult.error) throw new Error(`Could not read the customer: ${customerResult.error.message}`);
  if (historyResult.error) {
    throw new Error(`Could not read earlier subscriptions: ${historyResult.error.message}`);
  }
  const customer = customerRow.nullable().parse(customerResult.data);
  if (!customer || customer.status !== "active" || !customer.outlet_id || !customer.outlets) {
    throw new CustomerCannotBuyError();
  }
  const closedDays = await getClosedDays(db, customer.outlet_id, indianDate(at));
  return {
    outletId: customer.outlet_id,
    paidTypeIds: pastPurchaseRows.parse(historyResult.data).map((row) => row.plans.subscription_type_id),
    closedDays,
    earliest: earliestDeliveryDay(at, customer.outlets.daily_cutoff, closedDays),
  };
}

/** The plans this customer can buy now, at their own price. Only for showing: buying works it out again. */
export async function purchaseOptions(db: SupabaseClient, customerId: string, at: Date = new Date()) {
  const [buyer, plansResult] = await Promise.all([
    readBuyer(db, customerId, at),
    db.from("plans").select("id, subscription_type_id").eq("active", true).order("name"),
  ]);
  if (plansResult.error) throw new Error(`Could not read the plans: ${plansResult.error.message}`);
  const plans = z.array(planTypeRow.extend({ id: z.string() })).parse(plansResult.data);
  const quotes = await Promise.all(
    plans.map((plan) =>
      quotePlan(db, { planId: plan.id }, { ...purchaseContext(buyer.paidTypeIds, plan.subscription_type_id), at }).catch(
        (error: unknown) => {
          if (error instanceof PlanNotOnSaleError) return null;
          throw error;
        },
      ),
    ),
  );
  return { earliest: buyer.earliest, quotes: quotes.filter((quote) => quote !== null) };
}

/** The price, discount and offers are saved now and never change afterwards. */
export async function createSubscription(
  db: SupabaseClient,
  buyer: Buyer,
  request: unknown,
  newId: () => string = randomUUID,
): Promise<{ subscriptionId: string; quote: PlanQuote }> {
  const { planId, startDate } = purchaseRequestSchema.parse(request);
  const at = buyer.at ?? new Date();

  const [{ outletId, paidTypeIds, closedDays, earliest }, typeResult] = await Promise.all([
    readBuyer(db, buyer.customerId, at),
    db.from("plans").select("subscription_type_id").eq("id", planId).maybeSingle(),
  ]);
  if (typeResult.error) throw new Error(`Could not read the plan: ${typeResult.error.message}`);
  if (!typeResult.data) throw new PlanNotOnSaleError();
  if (startDate < earliest || !isDeliveryDay(startDate, closedDays)) throw new InvalidStartDateError(earliest);

  const context = purchaseContext(paidTypeIds, planTypeRow.parse(typeResult.data).subscription_type_id);
  const quote = await quotePlan(db, { planId }, { ...context, at });

  const subscriptionId = newId();
  const { error } = await db.from("subscriptions").insert({
    id: subscriptionId,
    customer_id: buyer.customerId,
    plan_id: planId,
    outlet_id: outletId,
    total_servings: quote.servings,
    list_price_paise: quote.listPaise,
    discount_paise: quote.discountPaise,
    price_paid_paise: quote.finalPaise,
    applied_offer_ids: quote.appliedOfferIds,
    source: buyer.source,
    start_date: startDate,
  });
  if (error) throw new Error(`Could not save the subscription: ${error.message}`);
  return { subscriptionId, quote };
}
