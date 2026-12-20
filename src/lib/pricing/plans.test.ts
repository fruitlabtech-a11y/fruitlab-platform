import { describe, expect, it } from "vitest";
import { fakeDb } from "../testing/fake-db";
import {
  NameInUseError,
  PriceInThePastError,
  createGroup,
  createPlan,
  currentAndUpcoming,
  setGroupItems,
  setOnSale,
  setPlanPrice,
} from "./plans";

const groupId = "a3a5cf0e-2f4b-4f9e-8c57-0f6f3f8f1a04";
const planId = "a3a5cf0e-2f4b-4f9e-8c57-0f6f3f8f1a03";
const item = (n: number) => `a3a5cf0e-2f4b-4f9e-8c57-0f6f3f8f1b0${n}`;
const at = new Date("2026-12-21T10:00:00+05:30");
const plan = { groupId, name: "Detox Monthly", duration: "monthly", servings: "24", price: "₹4,056", itemLimit: "" };
const inserts = (calls: string[], table: string) => calls.filter((c) => c.startsWith(`${table}.insert`));

describe("createGroup", () => {
  it("saves the name and who did it", async () => {
    const { db, calls } = fakeDb({ subscription_types: { data: { id: groupId } } });
    await expect(createGroup(db, "owner-1", { name: " Detox " })).resolves.toBe(groupId);
    expect(calls).toContain('subscription_types.insert({"name":"Detox"})');
    expect(inserts(calls, "audit_logs")[0]).toContain('"actor_auth_user_id":"owner-1","action":"group_created"');
  });

  it("explains a name that is already used", async () => {
    const { db } = fakeDb({ subscription_types: { data: null, error: { message: "duplicate", code: "23505" } } });
    await expect(createGroup(db, "o", { name: "Drink" })).rejects.toBeInstanceOf(NameInUseError);
  });
});

describe("setGroupItems", () => {
  const rows = { data: [{ menu_item_id: item(1) }, { menu_item_id: item(2) }] };

  it("adds and removes only what changed", async () => {
    const { db, calls } = fakeDb({ subscription_type_items: rows });
    await setGroupItems(db, "o", { groupId, itemIds: [item(2), item(3)] });
    expect(calls).toContain(
      `subscription_type_items.upsert(${JSON.stringify([{ subscription_type_id: groupId, menu_item_id: item(3) }])},{"ignoreDuplicates":true})`,
    );
    expect(calls).toContain(`subscription_type_items.in("menu_item_id",${JSON.stringify([item(1)])})`);
  });

  it("changes nothing when nothing changed", async () => {
    const { db, calls } = fakeDb({ subscription_type_items: rows });
    await setGroupItems(db, "o", { groupId, itemIds: [item(1), item(2)] });
    expect(calls.some((c) => /upsert|delete|audit/.test(c))).toBe(false);
  });
});

describe("createPlan", () => {
  it("saves the plan, its price in paise and no item limit", async () => {
    const { db, calls } = fakeDb({ plans: { data: { id: planId } } });
    await createPlan(db, "o", plan);
    expect(inserts(calls, "plans")[0]).toContain('"duration_code":"monthly","servings":24,"max_item_price_paise":null');
    expect(calls).toContain(`plan_prices.insert({"plan_id":"${planId}","price_paise":405600})`);
  });

  it("saves an item limit", async () => {
    const { db, calls } = fakeDb({ plans: { data: { id: planId } } });
    await createPlan(db, "o", { ...plan, itemLimit: "169" });
    expect(inserts(calls, "plans")[0]).toContain('"max_item_price_paise":16900');
  });

  it("refuses wrong amounts and details before touching the database", async () => {
    const bad = [
      ...["", "0", "-5", "12.345", "abc", "1e5", "1000001"].map((price) => ({ price })),
      { servings: "0" }, { servings: "2.5" }, { servings: "" }, { duration: "yearly" }, { name: " " }, { itemLimit: "x" }, { active: true },
    ];
    for (const change of bad) {
      const { db, calls } = fakeDb({});
      await expect(createPlan(db, "o", { ...plan, ...change })).rejects.toThrow();
      expect(calls).toEqual([]);
    }
  });
});

describe("setPlanPrice", () => {
  const saved = (price: number, from: string) =>
    `plan_prices.insert({"plan_id":"${planId}","price_paise":${price},"valid_from":"${from}"})`;

  it("starts now when no date, or today, is chosen", async () => {
    for (const startDate of ["", "2026-12-21"]) {
      const { db, calls } = fakeDb({});
      await setPlanPrice(db, "o", { planId, price: "3900", startDate }, at);
      expect(calls).toContain(saved(390000, at.toISOString()));
    }
  });

  it("starts a later day at midnight in India", async () => {
    const { db, calls } = fakeDb({});
    await setPlanPrice(db, "o", { planId, price: "3900.50", startDate: "2027-01-01" }, at);
    expect(calls).toContain(saved(390050, "2026-12-31T18:30:00.000Z"));
  });

  it("replaces a price already set for that day, without changing the old row", async () => {
    const { db, calls } = fakeDb({ plan_prices: [{ data: { valid_from: "2026-12-31T18:30:00+00:00" } }, { data: null }] });
    await setPlanPrice(db, "o", { planId, price: "4000", startDate: "2027-01-01" }, at);
    expect(calls).toContain(saved(400000, "2026-12-31T18:30:01.000Z"));
    expect(calls.some((c) => /plan_prices\.(update|delete|upsert)/.test(c))).toBe(false);
  });

  it("refuses a date in the past", async () => {
    const { db, calls } = fakeDb({});
    await expect(setPlanPrice(db, "o", { planId, price: "1", startDate: "2026-12-20" }, at)).rejects.toBeInstanceOf(
      PriceInThePastError,
    );
    expect(calls).toEqual([]);
  });
});

describe("setOnSale", () => {
  it("changes only the plan or the group that was chosen", async () => {
    const { db, calls } = fakeDb({});
    await setOnSale(db, "o", { kind: "plan", id: planId, onSale: false });
    expect(calls).toContain('plans.update({"active":false})');
    expect(calls).toContain(`plans.eq("id","${planId}")`);
    await setOnSale(db, "o", { kind: "group", id: groupId, onSale: true });
    expect(calls).toContain('subscription_types.update({"active":true})');
  });
});

describe("currentAndUpcoming", () => {
  it("shows the latest price that has started, and the last one set for each later day", () => {
    const rows = [
      { price_paise: 400000, valid_from: "2026-12-31T18:30:01+00:00" },
      { price_paise: 381600, valid_from: "2026-11-30T18:30:00+00:00" },
      { price_paise: 390000, valid_from: "2026-12-31T18:30:00+00:00" },
      { price_paise: 385000, valid_from: at.toISOString() },
    ];
    expect(currentAndUpcoming(rows, at)).toEqual({
      current: 385000,
      upcoming: [{ date: "2027-01-01", pricePaise: 400000 }],
    });
    expect(currentAndUpcoming([], at)).toEqual({ current: null, upcoming: [] });
  });
});
