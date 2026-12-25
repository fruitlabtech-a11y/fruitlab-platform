import { describe, expect, it } from "vitest";
import { fakeDb } from "../testing/fake-db";
import { deliveryText, getOwnSubscriptions } from "./own";

const at = new Date("2026-12-23T10:00:00+05:30");
const ledger = [
  { entry_type: "purchase", quantity: 24 },
  { entry_type: "delivery_consumed", quantity: -1 },
  { entry_type: "delivery_consumed", quantity: -1 },
  { entry_type: "delivery_reversal", quantity: 1 },
];
const subscription = {
  id: "s1",
  plan_id: "p1",
  status: "active",
  total_servings: 24,
  start_date: "2026-12-21",
  subscription_ledger: ledger,
};
const forEndDate = {
  data: {
    status: "active",
    start_date: "2026-12-21",
    activated_at: "2026-12-20T05:00:00+00:00",
    outlet_id: "o1",
    outlets: { daily_cutoff: "20:00:00" },
  },
};
const delivery = {
  id: "d1",
  subscription_id: "s1",
  scheduled_date: "2026-12-22",
  menu_item_id: "m1",
  status: "delivered",
  reason_code: null,
};

function setUp(results: Parameters<typeof fakeDb>[0] = {}) {
  const mine = fakeDb({
    subscriptions: [{ data: [subscription] }, forEndDate],
    deliveries: [{ data: [delivery] }, { data: [] }],
    subscription_pauses: { data: [] },
    subscription_ledger: { data: ledger },
    holidays: { data: [] },
    ...results,
  });
  const db = fakeDb({
    plans: { data: [{ id: "p1", name: "Drink Monthly" }] },
    menu_items: { data: [{ id: "m1", name: "Feel Good" }] },
  });
  return { mine, db, result: getOwnSubscriptions(mine.db, db.db, "c1", at) };
}

describe("getOwnSubscriptions", () => {
  it("shows the plan, the servings left from the ledger, and the deliveries", async () => {
    const [first] = await setUp().result;
    expect(first).toMatchObject({ plan: "Drink Monthly", status: "active", servings: 24, left: 23, pauses: [] });
    expect(first?.lastDay).toMatch(/^2027-01-/);
    expect(first?.deliveries).toEqual([
      { id: "d1", date: "2026-12-22", drink: "Feel Good", title: "Delivered", note: null },
    ]);
  });

  it("reads everything personal as the customer, and only names as the server", async () => {
    const { mine, db, result } = setUp();
    await result;
    expect(mine.calls).toContain('subscriptions.eq("customer_id","c1")');
    expect(new Set(db.calls.map((c) => c.split(".")[0]))).toEqual(new Set(["plans", "menu_items"]));
  });

  it("never asks for notes, reasons in words, staff or prices", async () => {
    const { mine, result } = setUp();
    await result;
    expect(mine.calls.join()).not.toMatch(/status_reason|note|actor|requested_by|price|discount|\breason\b|\*/);
  });

  it("shows a current pause as paused and leaves out one that is over", async () => {
    const pauses = [
      { id: "x1", start_date: "2026-12-01", resume_date: "2026-12-10" },
      { id: "x2", start_date: "2026-12-23", resume_date: "2026-12-28" },
    ];
    const [first] = await setUp({ subscription_pauses: { data: pauses } }).result;
    expect(first).toMatchObject({ status: "paused", pauses: [{ startDate: "2026-12-23", returnDate: "2026-12-28" }] });

    const later = [{ id: "x3", start_date: "2026-12-24", resume_date: null }];
    const [second] = await setUp({ subscription_pauses: { data: later } }).result;
    expect(second).toMatchObject({ status: "active", lastDay: null, pauses: [{ startDate: "2026-12-24", returnDate: null }] });
  });

  it("puts the running subscription first and asks no end date for a finished one", async () => {
    const old = { ...subscription, id: "s0", status: "completed", subscription_ledger: [] };
    const list = await setUp({ subscriptions: [{ data: [old, subscription] }, forEndDate] }).result;
    expect(list.map((s) => [s.id, s.running, s.lastDay === null])).toEqual([
      ["s1", true, false],
      ["s0", false, true],
    ]);
  });

  it("is empty without a paid subscription, and fails on a database error", async () => {
    const { mine, result } = setUp({ subscriptions: { data: [] } });
    await expect(result).resolves.toEqual([]);
    expect(mine.calls).toContain('subscriptions.not("activated_at","is",null)');
    await expect(setUp({ deliveries: { data: null, error: { message: "down" } } }).result).rejects.toThrow(/down/);
  });
});

describe("deliveryText", () => {
  const say = (status: string, date = "2026-12-23", reasonCode: string | null = null) => {
    const { title, note } = deliveryText({ date, status, reasonCode }, "2026-12-23");
    return [title, note].filter(Boolean).join(" ");
  };

  it("says what happened and whether a serving was used", () => {
    expect(say("delivered")).toBe("Delivered");
    expect(say("delivered", "2026-12-23", "customer_unavailable")).toBe("We could not reach you This used one serving.");
    expect(say("failed", "2026-12-23", "spoiled")).toBe("We could not deliver No serving was used.");
    expect(say("skipped")).toBe("Skipped No serving was used.");
  });

  it("does not promise a day that has passed", () => {
    expect(say("scheduled", "2026-12-24")).toBe("Planned");
    expect(say("prepared")).toBe("Planned");
    expect(say("dispatched")).toBe("On its way");
    expect(say("scheduled", "2026-12-22")).toBe("Not confirmed yet");
    expect(say("dispatched", "2026-12-22")).toBe("Not confirmed yet");
  });
});
