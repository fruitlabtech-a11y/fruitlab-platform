// Looks up a plan's price in the database and applies offers. SERVER ONLY.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { calculatePrice, type PriceResult } from "./price";

/** Everything the browser may send. Extra fields, such as an amount, are rejected. */
export const quoteRequestSchema = z.strictObject({ planId: z.uuid() });

/** Facts the server must find out for itself. Never fill these from the browser's request. */
export interface QuoteContext {
  isRenewal: boolean;
  isNewCustomer: boolean;
  at?: Date;
}

export interface PlanQuote extends PriceResult {
  planId: string;
  planName: string;
  servings: number;
}

export class PlanNotOnSaleError extends Error {
  constructor() {
    super("This plan is not on sale");
  }
}

const planRow = z.object({ id: z.string(), name: z.string(), servings: z.int().positive() });
const priceRow = z.object({ price_paise: z.int().positive() });
const offerRow = z.object({
  discount_paise: z.int().nullable(),
  discount_percent: z.int().nullable(),
  offers: z.object({
    id: z.string(),
    valid_from: z.iso.date(),
    valid_to: z.iso.date().nullable(),
    month_day_from: z.int().nullable(),
    month_day_to: z.int().nullable(),
    new_customers_only: z.boolean(),
    combinable: z.boolean(),
  }),
});

/** `db` must be the server's admin client, because customers cannot read offers. */
export async function quotePlan(
  db: SupabaseClient,
  request: unknown,
  context: QuoteContext,
): Promise<PlanQuote> {
  const { planId } = quoteRequestSchema.parse(request);
  const at = context.at ?? new Date();

  const [planResult, priceResult, offersResult] = await Promise.all([
    db
      .from("plans")
      .select("id, name, servings, subscription_types!inner(active)")
      .eq("id", planId)
      .eq("active", true)
      .eq("subscription_types.active", true)
      .maybeSingle(),
    db
      .from("plan_prices")
      .select("price_paise")
      .eq("plan_id", planId)
      .lte("valid_from", at.toISOString())
      .order("valid_from", { ascending: false })
      .limit(1)
      .maybeSingle(),
    db
      .from("offer_plans")
      .select(
        "discount_paise, discount_percent, offers!inner(id, valid_from, valid_to, month_day_from, month_day_to, new_customers_only, combinable)",
      )
      .eq("plan_id", planId)
      .eq("offers.active", true),
  ]);

  if (planResult.error) throw new Error(`Could not read the plan: ${planResult.error.message}`);
  if (priceResult.error) throw new Error(`Could not read the price: ${priceResult.error.message}`);
  if (offersResult.error) throw new Error(`Could not read the offers: ${offersResult.error.message}`);
  if (!planResult.data || !priceResult.data) throw new PlanNotOnSaleError();

  const plan = planRow.parse(planResult.data);
  const offers = z.array(offerRow).parse(offersResult.data);

  const price = calculatePrice({
    listPaise: priceRow.parse(priceResult.data).price_paise,
    offers: offers.map((row) => ({
      id: row.offers.id,
      validFrom: row.offers.valid_from,
      validTo: row.offers.valid_to,
      monthDayFrom: row.offers.month_day_from,
      monthDayTo: row.offers.month_day_to,
      newCustomersOnly: row.offers.new_customers_only,
      combinable: row.offers.combinable,
      discountPaise: row.discount_paise,
      discountPercent: row.discount_percent,
    })),
    at,
    isRenewal: context.isRenewal,
    isNewCustomer: context.isNewCustomer,
  });

  return { planId: plan.id, planName: plan.name, servings: plan.servings, ...price };
}
