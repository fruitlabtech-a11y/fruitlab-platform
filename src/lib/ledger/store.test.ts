import { describe, expect, it } from "vitest";
import { fakeDb } from "../testing/fake-db";
import {
  activateSubscription,
  changeSubscriptionStatus,
  consumeDelivery,
  getRemainingServings,
  reverseDelivery,
} from "./store";

const entry = (entry_type: string, quantity: number) => ({ entry_type, quantity });

describe("ledger store", () => {
  it("works out servings left from the saved entries (24 - 10 = 14)", async () => {
    const rows = [entry("purchase", 24), ...Array.from({ length: 10 }, () => entry("delivery_consumed", -1))];
    const { db, calls } = fakeDb({ subscription_ledger: { data: rows } });
    await expect(getRemainingServings(db, "s1")).resolves.toBe(14);
    expect(calls).toContain('subscription_ledger.eq("subscription_id","s1")');
  });

  it("fails instead of showing a wrong balance when the database has an error", async () => {
    const { db } = fakeDb({ subscription_ledger: { data: null, error: { message: "down" } } });
    await expect(getRemainingServings(db, "s1")).rejects.toThrow(/down/);
  });

  it("passes on what the database decided", async () => {
    const { db, calls } = fakeDb({
      activate_subscription: { data: false },
      change_subscription_status: { data: true },
      consume_delivery: { data: "already_consumed" },
      reverse_delivery: { data: "reversed" },
    });
    await expect(activateSubscription(db, "s1")).resolves.toBe(false);
    await expect(changeSubscriptionStatus(db, "s1", "paused", "u1", "Travelling")).resolves.toBe(true);
    await expect(consumeDelivery(db, "s1", "d1", "u1")).resolves.toBe("already_consumed");
    await expect(reverseDelivery(db, "s1", "d1", "u1", "Mistake")).resolves.toBe("reversed");
    expect(calls).toContain(
      'rpc.reverse_delivery({"p_subscription_id":"s1","p_delivery_id":"d1","p_reason":"Mistake","p_actor":"u1"})',
    );
  });

  it("reports a refused change as an error", async () => {
    const { db } = fakeDb({
      change_subscription_status: { data: null, error: { message: "Illegal status change: active to refunded" } },
    });
    await expect(changeSubscriptionStatus(db, "s1", "refunded", "u1", null)).rejects.toThrow(/Illegal status change/);
  });
});
