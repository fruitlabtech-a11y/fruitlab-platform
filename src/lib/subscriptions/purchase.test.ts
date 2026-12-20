import { describe, expect, it } from "vitest";
import { PlanNotOnSaleError } from "../pricing/quote";
import { fakeDb } from "../testing/fake-db";
import { CustomerCannotBuyError, InvalidStartDateError, createSubscription, purchaseContext, purchaseOptions } from "./purchase";

const CUSTOMER_ID = "a3a5cf0e-2f4b-4f9e-8c57-0f6f3f8f1a01";
const OUTLET_ID = "a3a5cf0e-2f4b-4f9e-8c57-0f6f3f8f1a02";
const PLAN_ID = "a3a5cf0e-2f4b-4f9e-8c57-0f6f3f8f1a03";
const DRINK = "a3a5cf0e-2f4b-4f9e-8c57-0f6f3f8f1a04";
const FRUIT_BOWL = "a3a5cf0e-2f4b-4f9e-8c57-0f6f3f8f1a05";
const NEW_MEMBER = "a3a5cf0e-2f4b-4f9e-8c57-0f6f3f8f1a06";
const PAYDAY = "a3a5cf0e-2f4b-4f9e-8c57-0f6f3f8f1a07";
const SUBSCRIPTION_ID = "a3a5cf0e-2f4b-4f9e-8c57-0f6f3f8f1a08";
const at = new Date("2026-12-28T12:00:00+05:30"); // a Monday inside the payday window
const REQUEST = { planId: PLAN_ID, startDate: "2026-12-29" };

const offer = (id: string, discountPaise: number, newOnly: boolean, window: [number, number] | null) => ({
  discount_paise: discountPaise,
  discount_percent: null,
  offers: {
    id,
    valid_from: "2026-12-01",
    valid_to: null,
    month_day_from: window?.[0] ?? null,
    month_day_to: window?.[1] ?? null,
    new_customers_only: newOnly,
    combinable: false,
  },
});

/** A customer buying Drink Monthly; `paidTypes` are the types of subscription they paid for before. */
function setup(paidTypes: string[], overrides: Parameters<typeof fakeDb>[0] = {}) {
  const pastPurchases = paidTypes.map((type) => ({ plans: { subscription_type_id: type } }));
  return fakeDb({
    customers: { data: { status: "active", outlet_id: OUTLET_ID, outlets: { daily_cutoff: "20:00:00" } } },
    holidays: { data: [{ holiday_date: "2026-12-31" }] },
    plans: { data: { id: PLAN_ID, name: "Drink Monthly", servings: 24, subscription_type_id: DRINK } },
    plan_prices: { data: { price_paise: 381600 } },
    offer_plans: { data: [offer(NEW_MEMBER, 19100, true, null), offer(PAYDAY, 10000, false, [26, 5])] },
    subscriptions: { data: pastPurchases },
    ...overrides,
  });
}

describe("purchaseContext (who counts as new, and what counts as a renewal)", () => {
  it("someone who never paid for a subscription is new", () => {
    expect(purchaseContext([], DRINK)).toEqual({ isNewCustomer: true, isRenewal: false });
  });

  it("buying the same type again is a renewal", () => {
    expect(purchaseContext([FRUIT_BOWL, DRINK], DRINK)).toEqual({ isNewCustomer: false, isRenewal: true });
  });

  it("a first purchase of another type is neither new nor a renewal", () => {
    expect(purchaseContext([DRINK], FRUIT_BOWL)).toEqual({ isNewCustomer: false, isRenewal: false });
  });
});

describe("purchaseOptions", () => {
  const plan = { data: { id: PLAN_ID, name: "Drink Monthly", servings: 24, subscription_type_id: DRINK } };
  const plans = [{ data: [{ id: PLAN_ID, subscription_type_id: DRINK }] }, plan];

  it("shows the price this customer would really pay, and the first possible day", async () => {
    const newMember = await purchaseOptions(setup([], { plans: [...plans] }).db, CUSTOMER_ID, at);
    expect(newMember.earliest).toBe("2026-12-29");
    expect(newMember.quotes).toMatchObject([{ planId: PLAN_ID, finalPaise: 362500 }]);
    const renewal = await purchaseOptions(setup([DRINK], { plans: [...plans] }).db, CUSTOMER_ID, at);
    expect(renewal.quotes).toMatchObject([{ finalPaise: 381600 }]);
  });

  it("leaves out a plan that has no price yet", async () => {
    const { db } = setup([], { plans: [...plans], plan_prices: { data: null } });
    expect((await purchaseOptions(db, CUSTOMER_ID, at)).quotes).toEqual([]);
  });
});

describe("createSubscription", () => {
  const buy = (db: ReturnType<typeof setup>["db"], request: unknown = REQUEST) =>
    createSubscription(db, { customerId: CUSTOMER_ID, source: "app", at }, request, () => SUBSCRIPTION_ID);

  it("saves a new member's price, servings and offer, waiting for payment", async () => {
    const { db, calls } = setup([]);
    const result = await buy(db);
    expect(result.subscriptionId).toBe(SUBSCRIPTION_ID);
    expect(result.quote.finalPaise).toBe(362500);
    const saved = {
      id: SUBSCRIPTION_ID,
      customer_id: CUSTOMER_ID,
      plan_id: PLAN_ID,
      outlet_id: OUTLET_ID,
      total_servings: 24,
      list_price_paise: 381600,
      discount_paise: 19100,
      price_paid_paise: 362500,
      applied_offer_ids: [NEW_MEMBER],
      source: "app",
      start_date: "2026-12-29",
    };
    expect(calls).toContain(`subscriptions.insert(${JSON.stringify(saved)})`);
  });

  it("gives no offer on a renewal, even during payday", async () => {
    const { db } = setup([DRINK]);
    expect((await buy(db)).quote).toMatchObject({ finalPaise: 381600, appliedOfferIds: [] });
  });

  it("gives payday but not the new-member price on a first purchase of another type", async () => {
    const { db } = setup([FRUIT_BOWL]);
    expect((await buy(db)).quote).toMatchObject({ finalPaise: 371600, appliedOfferIds: [PAYDAY] });
  });

  it("counts only subscriptions that were paid for, and only this customer's", async () => {
    const { db, calls } = setup([]);
    await buy(db);
    expect(calls).toContain('subscriptions.not("activated_at","is",null)');
    expect(calls).toContain(`subscriptions.eq("customer_id","${CUSTOMER_ID}")`);
  });

  it("never activates the subscription", async () => {
    const { db, calls } = setup([]);
    await buy(db);
    expect(calls.filter((c) => c.startsWith("rpc."))).toEqual([]);
  });

  it("rejects an amount, customer or status sent by the browser", async () => {
    for (const extra of [{ amount: 1 }, { customerId: CUSTOMER_ID }, { status: "active" }]) {
      const { db, calls } = setup([]);
      await expect(buy(db, { ...REQUEST, ...extra })).rejects.toThrow();
      expect(calls.some((c) => c.startsWith("subscriptions.insert"))).toBe(false);
    }
  });

  it("refuses a customer who is unknown, blocked or has no outlet", async () => {
    const outlets = { daily_cutoff: "20:00:00" };
    for (const customer of [
      null,
      { status: "blocked", outlet_id: OUTLET_ID, outlets },
      { status: "active", outlet_id: null, outlets: null },
    ]) {
      const { db } = setup([], { customers: { data: customer } });
      await expect(buy(db)).rejects.toThrow(CustomerCannotBuyError);
    }
  });

  it("refuses a start date that is too early, a Sunday or a closed day", async () => {
    for (const startDate of ["2026-12-28", "2027-01-03", "2026-12-31"]) {
      const { db, calls } = setup([]);
      await expect(buy(db, { planId: PLAN_ID, startDate })).rejects.toThrow(InvalidStartDateError);
      expect(calls.some((c) => c.startsWith("subscriptions.insert"))).toBe(false);
    }
  });

  it("refuses a plan that is not on sale", async () => {
    const { db } = setup([], { plans: { data: null } });
    await expect(buy(db)).rejects.toThrow(PlanNotOnSaleError);
  });

  it("fails instead of guessing when the purchase history cannot be read", async () => {
    const { db } = setup([], { subscriptions: { data: null, error: { message: "down" } } });
    await expect(buy(db)).rejects.toThrow(/earlier subscriptions/);
  });
});
