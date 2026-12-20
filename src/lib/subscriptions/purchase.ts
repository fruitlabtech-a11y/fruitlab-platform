// Creates a subscription that is waiting for payment. SERVER ONLY: `db` is the admin client.

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { PlanNotOnSaleError, quotePlan, quoteRequestSchema, type PlanQuote } from "../pricing/quote";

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

const customerRow = z.object({ status: z.string(), outlet_id: z.string().nullable() });
const planTypeRow = z.object({ subscription_type_id: z.string() });
const pastPurchaseRows = z.array(z.object({ plans: planTypeRow }));

/**
 * A new customer has never paid for any subscription. A renewal is buying a type they paid for before,
 * even after a gap. A first purchase of another type is neither. (docs/04-policy-decisions.md, P8)
 */
export function purchaseContext(paidTypeIds: readonly string[], typeId: string) {
  return { isNewCustomer: paidTypeIds.length === 0, isRenewal: paidTypeIds.includes(typeId) };
}

/** The price, discount and offers are saved now and never change afterwards. */
export async function createSubscription(
  db: SupabaseClient,
  buyer: Buyer,
  request: unknown,
  newId: () => string = randomUUID,
): Promise<{ subscriptionId: string; quote: PlanQuote }> {
  const { planId } = quoteRequestSchema.parse(request);

  const [customerResult, typeResult, historyResult] = await Promise.all([
    db.from("customers").select("status, outlet_id").eq("id", buyer.customerId).maybeSingle(),
    db.from("plans").select("subscription_type_id").eq("id", planId).maybeSingle(),
    db
      .from("subscriptions")
      .select("plans!inner(subscription_type_id)")
      .eq("customer_id", buyer.customerId)
      .not("activated_at", "is", null),
  ]);
  if (customerResult.error) throw new Error(`Could not read the customer: ${customerResult.error.message}`);
  if (typeResult.error) throw new Error(`Could not read the plan: ${typeResult.error.message}`);
  if (historyResult.error) {
    throw new Error(`Could not read earlier subscriptions: ${historyResult.error.message}`);
  }

  const customer = customerRow.nullable().parse(customerResult.data);
  if (!customer || customer.status !== "active" || !customer.outlet_id) throw new CustomerCannotBuyError();
  if (!typeResult.data) throw new PlanNotOnSaleError();

  const paidTypeIds = pastPurchaseRows.parse(historyResult.data).map((row) => row.plans.subscription_type_id);
  const context = purchaseContext(paidTypeIds, planTypeRow.parse(typeResult.data).subscription_type_id);
  const quote = await quotePlan(db, { planId }, { ...context, at: buyer.at });

  const subscriptionId = newId();
  const { error } = await db.from("subscriptions").insert({
    id: subscriptionId,
    customer_id: buyer.customerId,
    plan_id: planId,
    outlet_id: customer.outlet_id,
    total_servings: quote.servings,
    list_price_paise: quote.listPaise,
    discount_paise: quote.discountPaise,
    price_paid_paise: quote.finalPaise,
    applied_offer_ids: quote.appliedOfferIds,
    source: buyer.source,
  });
  if (error) throw new Error(`Could not save the subscription: ${error.message}`);
  return { subscriptionId, quote };
}
