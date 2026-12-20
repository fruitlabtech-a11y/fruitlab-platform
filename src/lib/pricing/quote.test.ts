import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { PlanNotOnSaleError, quotePlan } from "./quote";

const PLAN_ID = "5f0c2f0e-6a53-4c0e-9d0b-0a4c1c7f3a11";
const at = new Date("2026-12-15T12:00:00+05:30");
const firstPurchase = { isRenewal: false, isNewCustomer: true, at };

const plan = { id: PLAN_ID, name: "Drink Monthly", servings: 24 };
const offerRow = {
  discount_paise: 19100,
  discount_percent: null,
  offers: {
    id: "0d9c7f8a-3f0e-4b63-8a43-1f7f0f3b2c11",
    valid_from: "2026-12-01",
    valid_to: null,
    month_day_from: null,
    month_day_to: null,
    new_customers_only: true,
    combinable: false,
  },
};

/** Stand-in for the database: returns fixed rows per table and records the filters used. */
function fakeDb(rows: Record<string, { data: unknown; error?: { message: string } | null }>) {
  const filters: string[] = [];
  const from = (table: string) => {
    const result = { error: null, ...(rows[table] ?? { data: null }) };
    const query: Record<string, unknown> = {
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
    };
    for (const method of ["select", "eq", "lte", "order", "limit", "maybeSingle"]) {
      query[method] = (...args: unknown[]) => {
        filters.push(`${table}.${method}(${args.map((a) => JSON.stringify(a)).join(",")})`);
        return query;
      };
    }
    return query;
  };
  return { db: { from } as unknown as SupabaseClient, filters };
}

const onSale = {
  plans: { data: plan },
  plan_prices: { data: { price_paise: 381600 } },
  offer_plans: { data: [offerRow] },
};

describe("quotePlan", () => {
  it("returns the price and servings from the database", async () => {
    const { db } = fakeDb(onSale);
    await expect(quotePlan(db, { planId: PLAN_ID }, firstPurchase)).resolves.toEqual({
      planId: PLAN_ID,
      planName: "Drink Monthly",
      servings: 24,
      listPaise: 381600,
      discountPaise: 19100,
      finalPaise: 362500,
      appliedOfferIds: [offerRow.offers.id],
    });
  });

  it("rejects an amount or customer status sent by the browser", async () => {
    const { db } = fakeDb(onSale);
    await expect(quotePlan(db, { planId: PLAN_ID, amount: 1 }, firstPurchase)).rejects.toThrow();
    await expect(quotePlan(db, { planId: PLAN_ID, isNewCustomer: true }, firstPurchase)).rejects.toThrow();
    await expect(quotePlan(db, { planId: "not-an-id" }, firstPurchase)).rejects.toThrow();
  });

  it("asks only for plans on sale, prices already started and active offers", async () => {
    const { db, filters } = fakeDb(onSale);
    await quotePlan(db, { planId: PLAN_ID }, firstPurchase);
    expect(filters).toContain('plans.eq("active",true)');
    expect(filters).toContain('plans.eq("subscription_types.active",true)');
    expect(filters).toContain(`plan_prices.lte("valid_from",${JSON.stringify(at.toISOString())})`);
    expect(filters).toContain('plan_prices.order("valid_from",{"ascending":false})');
    expect(filters).toContain('offer_plans.eq("offers.active",true)');
  });

  it("refuses a plan that is not on sale or has no price yet", async () => {
    const noPlan = fakeDb({ ...onSale, plans: { data: null } });
    await expect(quotePlan(noPlan.db, { planId: PLAN_ID }, firstPurchase)).rejects.toThrow(PlanNotOnSaleError);
    const noPrice = fakeDb({ ...onSale, plan_prices: { data: null } });
    await expect(quotePlan(noPrice.db, { planId: PLAN_ID }, firstPurchase)).rejects.toThrow(PlanNotOnSaleError);
  });

  it("fails instead of guessing when the database has an error", async () => {
    const { db } = fakeDb({ ...onSale, offer_plans: { data: null, error: { message: "down" } } });
    await expect(quotePlan(db, { planId: PLAN_ID }, firstPurchase)).rejects.toThrow(/offers/);
  });
});
