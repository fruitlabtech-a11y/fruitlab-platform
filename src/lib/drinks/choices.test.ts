import { describe, expect, it } from "vitest";
import { RuleError } from "../rule-error";
import { fakeDb } from "../testing/fake-db";
import {
  chooseDrinks,
  currentMondays,
  getCoveredItems,
  getDrinkWeek,
  setDeliveryDrink,
  stillToMake,
  weekState,
} from "./choices";

const subscriptionId = "5b0c1d52-7a0e-4c7e-9a53-0d1f6f1f2a11";
const itemId = "c1a1f5c8-91c5-4d0e-8f0e-2b7b5a3d4e10";
const actor = "0f8f7c1e-3f5b-4c56-8a39-6a1f0f6f9b22";
const day = (state: string, item: string | null = null, status: string | null = null) => ({
  date: "2026-12-28",
  state: state as "listed",
  status,
  item_id: item && itemId,
  item,
  can_change: true,
});

describe("chooseDrinks", () => {
  it("passes on the days and returns how many changed", async () => {
    const { db, calls } = fakeDb({ choose_drinks: { data: 1 } });
    await expect(chooseDrinks(db, actor, { subscriptionId, choices: { "2026-12-28": itemId } })).resolves.toBe(1);
    expect(calls).toEqual([
      `rpc.choose_drinks(${JSON.stringify({ p_subscription_id: subscriptionId, p_choices: { "2026-12-28": itemId }, p_actor: actor })})`,
    ]);
  });

  it.each([
    ["no days", { choices: {} }],
    ["a day that does not exist", { choices: { "2026-02-30": itemId } }],
    ["something that is not a menu item", { choices: { "2026-12-28": "Mango" } }],
    ["more than a week", { choices: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [`2026-12-0${n}`, itemId])) }],
    ["a person sent by the browser", { choices: { "2026-12-28": itemId }, actor: "someone-else" }],
  ])("refuses %s before reaching the database", async (_name, input) => {
    const { db, calls } = fakeDb({});
    await expect(chooseDrinks(db, actor, { subscriptionId, ...input })).rejects.toThrow();
    expect(calls).toEqual([]);
  });

  it("tells the owner that the week has closed", async () => {
    const { db } = fakeDb({ choose_drinks: { data: null, error: { message: "Too late", code: "P0001" } } });
    await expect(chooseDrinks(db, actor, { subscriptionId, choices: { "2026-12-28": itemId } })).rejects.toThrow(
      new RuleError("Too late"),
    );
  });
});

describe("setDeliveryDrink", () => {
  it("sends an empty reason as none, and reports a second tap as no change", async () => {
    const { db, calls } = fakeDb({ set_delivery_drink: { data: false } });
    await expect(setDeliveryDrink(db, actor, { deliveryId: subscriptionId, itemId, reason: "  " })).resolves.toBe(false);
    expect(calls[0]).toContain('"p_reason":null');
    expect(calls[0]).toContain(`"p_actor":"${actor}"`);
  });
});

describe("reading", () => {
  it("asks for one outlet or one subscription", async () => {
    const { db, calls } = fakeDb({ drink_week: { data: [] } });
    await getDrinkWeek(db, { outletId: "o1" }, "2026-12-28");
    await getDrinkWeek(db, { subscriptionId: "s1" }, "2026-12-28");
    expect(calls).toEqual([
      'rpc.drink_week({"p_outlet_id":"o1","p_subscription_id":null,"p_monday":"2026-12-28"})',
      'rpc.drink_week({"p_outlet_id":null,"p_subscription_id":"s1","p_monday":"2026-12-28"})',
    ]);
  });

  it("gives the drinks by plan", async () => {
    const mango = { id: itemId, category: "Juices", name: "Mango" };
    const covered = await getCoveredItems(fakeDb({ covered_items: { data: { plan1: [mango] } } }).db);
    expect(covered.get("plan1")).toEqual([mango]);
  });
});

describe("currentMondays", () => {
  it.each([
    ["Monday", "2026-12-21", "2026-12-21"],
    ["Friday", "2026-12-25", "2026-12-21"],
    ["Saturday", "2026-12-26", "2026-12-21"],
    ["Sunday", "2026-12-27", "2026-12-28"],
  ])("on a %s", (_name, today, monday) => {
    expect(currentMondays(today)[0]).toBe(monday);
  });

  it("adds the week after, also over the new year", () => {
    expect(currentMondays("2026-12-29")).toEqual(["2026-12-28", "2027-01-04"]);
  });
});

describe("weekState", () => {
  it.each([
    ["needed", [day("chosen", "Mango"), day("missing")]],
    ["needed", [day("listed", null, "scheduled")]],
    ["repeats", [day("chosen", "Mango"), day("repeat", "Mango")]],
    ["chosen", [day("off"), day("chosen", "Mango")]],
    ["none", [day("off"), day("listed", null, "delivered")]],
  ])("%s", (state, days) => {
    expect(weekState({ days })).toBe(state);
  });
});

it("stillToMake counts only what is not prepared yet, most first", () => {
  const d = (status: string, itemName: string | null) => ({ status, itemName });
  expect(
    stillToMake([d("scheduled", null), d("scheduled", "Mango"), d("scheduled", "Mango"), d("prepared", "Mango"), d("skipped", "Melon")]),
  ).toEqual([
    { name: "Mango", count: 2 },
    { name: null, count: 1 },
  ]);
});
