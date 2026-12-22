import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "../testing/fake-db";

const subscriptionId = "5b0c1d52-7a0e-4c7e-9a53-0d1f6f1f2a11";
const started = {
  payment_id: "c1a1f5c8-91c5-4d0e-8f0e-2b7b5a3d4e10",
  amount_paise: 362500,
  gateway_order_id: "order_1",
  expires_at: "2026-12-21T05:00:00+00:00",
};

describe("simulatePayment", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_ANON_KEY", "anon-test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-test");
    vi.stubEnv("APP_ENV", "staging");
    vi.stubEnv("PAYMENTS_MODE", "fake");
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each(["paid", "failed"])("sends a verified '%s' message with the server's amount, the same each time", async (result) => {
    const { simulatePayment } = await import("./simulate");
    const { db, calls } = fakeDb({ start_payment: { data: started }, record_payment_event: { data: "activated" } });
    await expect(simulatePayment(db, "owner-1", { subscriptionId, result })).resolves.toBe("activated");
    await simulatePayment(db, "owner-1", { subscriptionId, result });
    const messages = calls.filter((c) => c.startsWith("rpc.record_payment_event"));
    expect(messages).toHaveLength(2);
    expect(messages[0]).toBe(messages[1]);
    expect(messages[0]).toContain(`"p_type":"${result}"`);
    expect(messages[0]).toContain('"p_amount_paise":362500');
  });

  it("sends an amount that does not match for 'wrong_amount'", async () => {
    const { simulatePayment } = await import("./simulate");
    const { db, calls } = fakeDb({ start_payment: { data: started }, record_payment_event: { data: "flagged" } });
    await expect(simulatePayment(db, "o", { subscriptionId, result: "wrong_amount" })).resolves.toBe("flagged");
    expect(calls[1]).toContain('"p_type":"paid"');
    expect(calls[1]).toContain('"p_amount_paise":362600');
  });

  it("pays a second time only after the first", async () => {
    const { simulatePayment } = await import("./simulate");
    const order = { gateway_order_id: "order_1", amount_paise: 362500, status: "successful" };
    const paid = fakeDb({ payments: { data: order }, record_payment_event: { data: "flagged" } });
    await expect(simulatePayment(paid.db, "o", { subscriptionId, result: "paid_again" })).resolves.toBe("flagged");
    expect(paid.calls.at(-1)).toContain('"p_gateway_payment_id":"fake_payment_paid_again_order_1"');
    const waiting = fakeDb({ payments: { data: { ...order, status: "initiated" } } });
    await expect(simulatePayment(waiting.db, "o", { subscriptionId, result: "paid_again" })).resolves.toBe("not_paid_yet");
    expect(waiting.calls.some((c) => c.startsWith("rpc."))).toBe(false);
    const outletOnly = fakeDb({ payments: { data: { ...order, gateway_order_id: null } } });
    await expect(simulatePayment(outletOnly.db, "o", { subscriptionId, result: "paid_again" })).resolves.toBe("no_online_order");
  });

  it.each(["already_paid", "lapsed", "offer_used"])("sends nothing when the order cannot be paid: %s", async (problem) => {
    const { simulatePayment } = await import("./simulate");
    const { db, calls } = fakeDb({ start_payment: { data: { problem } } });
    await expect(simulatePayment(db, "owner-1", { subscriptionId, result: "paid" })).resolves.toBe(problem);
    expect(calls).toHaveLength(1);
  });

  it.each([
    ["real test payments", { PAYMENTS_MODE: "razorpay_test" }],
    ["production", { APP_ENV: "production", PAYMENTS_MODE: "razorpay_live", MESSAGING_MODE: "live" }],
    ["production set up wrongly", { APP_ENV: "production", PAYMENTS_MODE: "fake", MESSAGING_MODE: "live" }],
  ])("does nothing with %s", async (_name, settings) => {
    for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
    const { simulatePayment } = await import("./simulate");
    const { db, calls } = fakeDb({ start_payment: { data: started } });
    await expect(simulatePayment(db, "owner-1", { subscriptionId, result: "paid" })).rejects.toThrow();
    expect(calls).toEqual([]);
  });

  it("refuses an amount from the browser", async () => {
    const { simulatePayment } = await import("./simulate");
    const { db, calls } = fakeDb({});
    await expect(simulatePayment(db, "o", { subscriptionId, result: "paid", amountPaise: 1 })).rejects.toThrow();
    expect(calls).toEqual([]);
  });
});
