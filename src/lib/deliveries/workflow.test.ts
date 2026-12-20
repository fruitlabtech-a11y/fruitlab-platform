import { describe, expect, it } from "vitest";
import { fakeDb } from "../testing/fake-db";
import { undoDelivery, updateDelivery } from "./workflow";

const deliveryId = "5b0c1d52-7a0e-4c7e-9a53-0d1f6f1f2a11";
const actor = "0f8f7c1e-3f5b-4c56-8a39-6a1f0f6f9b22";

describe("updateDelivery", () => {
  it.each([
    [{ to: "prepared" }, null, null],
    [{ to: "dispatched" }, null, null],
    [{ to: "delivered" }, null, null],
    [{ to: "delivered", reasonCode: "customer_unavailable" }, "customer_unavailable", null],
    [{ to: "failed", reasonCode: "late" }, "late", null],
    [{ to: "failed", reasonCode: "other", note: " Bike broke down " }, "other", "Bike broke down"],
    [{ to: "skipped", note: "Customer asked by phone" }, null, "Customer asked by phone"],
  ])("sends %j to the database", async (step, reason, note) => {
    const { db, calls } = fakeDb({ update_delivery: { data: true } });
    await expect(updateDelivery(db, actor, { deliveryId, ...step })).resolves.toBe(true);
    expect(calls).toEqual([
      `rpc.update_delivery(${JSON.stringify({
        p_delivery_id: deliveryId,
        p_to: step.to,
        p_reason_code: reason,
        p_note: note,
        p_actor: actor,
      })})`,
    ]);
  });

  it.each([
    ["a failure without a reason", { to: "failed" }],
    ["a failure with an unknown reason", { to: "failed", reasonCode: "rain" }],
    ["customer unavailable as a failure", { to: "failed", reasonCode: "customer_unavailable" }],
    ["reason 'other' without an explanation", { to: "failed", reasonCode: "other", note: "  " }],
    ["a skip without a note", { to: "skipped" }],
    ["Fruit Lab's fault on a delivered order", { to: "delivered", reasonCode: "late" }],
    ["going back to scheduled", { to: "scheduled" }],
    ["a bad delivery id", { to: "prepared", deliveryId: "1; drop table" }],
    ["a person sent by the browser", { to: "prepared", actor: "someone-else" }],
  ])("refuses %s before reaching the database", async (_name, step) => {
    const { db, calls } = fakeDb({ update_delivery: { data: true } });
    await expect(updateDelivery(db, actor, { deliveryId, ...step })).rejects.toThrow();
    expect(calls).toEqual([]);
  });

  it("reports a second tap as no change", async () => {
    const { db } = fakeDb({ update_delivery: { data: false } });
    await expect(updateDelivery(db, actor, { deliveryId, to: "delivered" })).resolves.toBe(false);
  });

  it("reports a refused step as an error", async () => {
    const { db } = fakeDb({
      update_delivery: { data: null, error: { message: "No servings left on this subscription" } },
    });
    await expect(updateDelivery(db, actor, { deliveryId, to: "delivered" })).rejects.toThrow(/No servings left/);
  });
});

describe("undoDelivery", () => {
  it("passes the reason and the person to the database", async () => {
    const { db, calls } = fakeDb({ undo_delivery: { data: true } });
    await expect(undoDelivery(db, actor, { deliveryId, reason: " Wrong customer " })).resolves.toBe(true);
    expect(calls).toEqual([
      `rpc.undo_delivery(${JSON.stringify({ p_delivery_id: deliveryId, p_reason: "Wrong customer", p_actor: actor })})`,
    ]);
  });

  it("needs a reason", async () => {
    const { db, calls } = fakeDb({});
    await expect(undoDelivery(db, actor, { deliveryId, reason: " " })).rejects.toThrow();
    expect(calls).toEqual([]);
  });

  it("reports a refusal as an error", async () => {
    const { db } = fakeDb({
      undo_delivery: { data: null, error: { message: "Only the owner can undo a delivery" } },
    });
    await expect(undoDelivery(db, actor, { deliveryId, reason: "Mistake" })).rejects.toThrow(/Only the owner/);
  });
});
