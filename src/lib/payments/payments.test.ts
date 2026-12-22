import { describe, expect, it } from "vitest";
import { fakeDb } from "../testing/fake-db";
import { createFakeProvider } from "./fake";
import {
  acceptFlaggedPayment,
  clearPaidTwice,
  confirmOutletRefund,
  createOrder,
  handleWebhook,
  paymentState,
  recordOutletPayment,
  refund,
  verifyPayment,
} from "./payments";
import { InvalidSignatureError } from "./provider";

const subscriptionId = "5b0c1d52-7a0e-4c7e-9a53-0d1f6f1f2a11";
const paymentId = "c1a1f5c8-91c5-4d0e-8f0e-2b7b5a3d4e10";
const refundId = "d2b2f5c8-91c5-4d0e-8f0e-2b7b5a3d4e11";
const actor = "0f8f7c1e-3f5b-4c56-8a39-6a1f0f6f9b22";
const provider = createFakeProvider();
const order = {
  payment_id: paymentId,
  amount_paise: 362500,
  gateway_order_id: null,
  expires_at: "2026-12-21T05:00:00+00:00",
};

describe("createOrder", () => {
  it("uses the amount saved by the server", async () => {
    const orderId = `fake_order_${paymentId}`;
    const { db, calls } = fakeDb({ start_payment: { data: order }, set_payment_order: { data: orderId } });
    await expect(createOrder(db, provider, actor, { subscriptionId })).resolves.toEqual({
      status: "ready",
      paymentId,
      orderId,
      amountPaise: 362500,
      expiresAt: order.expires_at,
    });
    expect(calls).toEqual([
      `rpc.start_payment(${JSON.stringify({ p_subscription_id: subscriptionId, p_provider: "fake", p_actor: actor })})`,
      `rpc.set_payment_order(${JSON.stringify({ p_payment_id: paymentId, p_gateway_order_id: orderId })})`,
    ]);
  });

  it("refuses an amount sent by the browser", async () => {
    const { db, calls } = fakeDb({});
    await expect(createOrder(db, provider, actor, { subscriptionId, amountPaise: 1 })).rejects.toThrow();
    expect(calls).toEqual([]);
  });

  it("gives the same order again without asking the gateway for a new one", async () => {
    const { db, calls } = fakeDb({ start_payment: { data: { ...order, gateway_order_id: "order_1" } } });
    await expect(createOrder(db, provider, actor, { subscriptionId })).resolves.toMatchObject({ orderId: "order_1" });
    expect(calls).toHaveLength(1);
  });

  it.each(["already_paid", "lapsed", "offer_used"])("stops before payment: %s", async (problem) => {
    const { db, calls } = fakeDb({ start_payment: { data: { problem } } });
    await expect(createOrder(db, provider, actor, { subscriptionId })).resolves.toEqual({ status: problem });
    expect(calls).toHaveLength(1);
  });
});

describe("handleWebhook", () => {
  const event = { eventId: "e1", type: "paid", orderId: "order_1", paymentId: "pay_1", amountPaise: 362500, method: "upi" } as const;

  it("passes a signed message to the database", async () => {
    const { db, calls } = fakeDb({ record_payment_event: { data: "activated" } });
    const { body, signature } = provider.sign(event);
    await expect(handleWebhook(db, provider, body, signature)).resolves.toBe("activated");
    expect(calls).toEqual([
      `rpc.record_payment_event(${JSON.stringify({
        p_provider: "fake",
        p_event_id: "e1",
        p_type: "paid",
        p_order_id: "order_1",
        p_gateway_payment_id: "pay_1",
        p_amount_paise: 362500,
        p_method: "upi",
      })})`,
    ]);
  });

  it("changes nothing when the signature is missing, wrong, or for another message", async () => {
    const { db, calls } = fakeDb({ record_payment_event: { data: "activated" } });
    const { body, signature } = provider.sign(event);
    const changed = body.replace("362500", "100");
    const otherSecret = createFakeProvider().sign(event).signature;
    for (const [text, sign] of [[body, null], [body, ""], [body, "abc"], [changed, signature], [body, otherSecret]] as const) {
      await expect(handleWebhook(db, provider, text, sign)).rejects.toBeInstanceOf(InvalidSignatureError);
    }
    expect(calls).toEqual([]);
  });

  it("refuses a signed message with a wrong shape", async () => {
    const { db, calls } = fakeDb({});
    const { body, signature } = provider.sign({ ...event, amountPaise: 3625.5 });
    await expect(handleWebhook(db, provider, body, signature)).rejects.toThrow();
    expect(calls).toEqual([]);
  });

  it("reports a database error, so that the gateway sends the message again", async () => {
    const { db } = fakeDb({ record_payment_event: { data: null, error: { message: "down" } } });
    const { body, signature } = provider.sign(event);
    await expect(handleWebhook(db, provider, body, signature)).rejects.toThrow(/down/);
  });
});

describe("verifyPayment (what to show a customer who returns to the site)", () => {
  const now = new Date("2026-12-21T10:00:00+05:30");
  const check = (status: string, expires_at = "2026-12-21T05:00:00+00:00") =>
    verifyPayment(fakeDb({ payments: { data: { status, expires_at } } }).db, subscriptionId, now);

  it("reads our own record and never trusts the visit", async () => {
    await expect(check("initiated")).resolves.toBe("waiting");
    await expect(check("failed")).resolves.toBe("failed");
    await expect(check("successful")).resolves.toBe("paid");
    await expect(check("flagged")).resolves.toBe("being_checked");
    await expect(check("refunded")).resolves.toBe("refunded");
  });

  it("shows an unpaid order as lapsed after its time", async () => {
    await expect(check("initiated", "2026-12-21T04:30:00+00:00")).resolves.toBe("lapsed");
    await expect(check("failed", "2026-12-21T04:30:00+00:00")).resolves.toBe("lapsed");
    await expect(check("successful", "2026-12-21T04:30:00+00:00")).resolves.toBe("paid");
  });

  it("is waiting when no order was made yet", async () => {
    await expect(verifyPayment(fakeDb({ payments: { data: null } }).db, subscriptionId, now)).resolves.toBe("waiting");
  });
});

describe("refund", () => {
  const requested = { refund_id: refundId, amount_paise: 362500, status: "requested", gateway_payment_id: "pay_1" };

  it("records the request, asks the gateway, then records the result", async () => {
    const { db, calls } = fakeDb({
      request_refund: { data: requested },
      payments: { data: { provider: "fake", taken_at_outlet: false } },
      complete_refund: { data: true },
    });
    await expect(refund(db, provider, actor, { paymentId, reason: " Moving away " })).resolves.toBe("paid_back");
    expect(calls.filter((c) => c.startsWith("rpc."))).toEqual([
      `rpc.request_refund(${JSON.stringify({ p_payment_id: paymentId, p_reason: "Moving away", p_actor: actor })})`,
      `rpc.complete_refund(${JSON.stringify({ p_refund_id: refundId, p_gateway_refund_id: `fake_refund_${refundId}` })})`,
    ]);
  });

  it("does not pay back twice", async () => {
    const { db, calls } = fakeDb({ request_refund: { data: { ...requested, status: "done" } } });
    await expect(refund(db, provider, actor, { paymentId, reason: "Moving away" })).resolves.toBe("already_paid_back");
    expect(calls).toHaveLength(1);
  });

  it("never asks the gateway to return outlet money, or another provider's payment", async () => {
    const asked: unknown[] = [];
    const watched = { ...provider, refund: async (r: unknown) => String(asked.push(r)) };
    const outlet = { provider: "fake", taken_at_outlet: true };
    const { db, calls } = fakeDb({ request_refund: { data: requested }, payments: { data: outlet } });
    await expect(refund(db, watched, actor, { paymentId, reason: "x" })).resolves.toBe("return_by_hand");
    expect(calls.some((c) => c.startsWith("rpc.complete_refund"))).toBe(false);
    const other = fakeDb({
      request_refund: { data: requested },
      payments: { data: { provider: "razorpay", taken_at_outlet: false } },
    });
    await expect(refund(other.db, watched, actor, { paymentId, reason: "x" })).rejects.toThrow(/another payment provider/);
    expect(asked).toEqual([]);
  });

  it("refuses a missing reason or an amount", async () => {
    const { db, calls } = fakeDb({});
    await expect(refund(db, provider, actor, { paymentId, reason: " " })).rejects.toThrow();
    await expect(refund(db, provider, actor, { paymentId, reason: "x", amountPaise: 5 })).rejects.toThrow();
    expect(calls).toEqual([]);
  });
});

describe("acceptFlaggedPayment", () => {
  it("passes the reason and the person to the database", async () => {
    const { db, calls } = fakeDb({ accept_flagged_payment: { data: true } });
    await expect(acceptFlaggedPayment(db, actor, { paymentId, reason: "Goodwill" })).resolves.toBe(true);
    expect(calls).toEqual([
      `rpc.accept_flagged_payment(${JSON.stringify({ p_payment_id: paymentId, p_reason: "Goodwill", p_actor: actor })})`,
    ]);
  });
});

describe("recordOutletPayment", () => {
  const sent = (method: string, reference: string | null) =>
    `rpc.record_outlet_payment(${JSON.stringify({ p_subscription_id: subscriptionId, p_provider: "fake", p_method: method, p_reference: reference, p_actor: actor })})`;

  it("sends cash without a number, and UPI with its 12 digits", async () => {
    const { db, calls } = fakeDb({ record_outlet_payment: { data: "activated" } });
    await expect(recordOutletPayment(db, provider, actor, { subscriptionId, method: "cash" })).resolves.toBe("activated");
    await recordOutletPayment(db, provider, actor, { subscriptionId, method: "upi", reference: " 1234 5678 9012 " });
    expect(calls).toEqual([sent("cash", null), sent("upi", "123456789012")]);
  });

  it.each([
    { method: "upi" },
    { method: "upi", reference: "12345" },
    { method: "upi", reference: "12345678901x" },
    { method: "card" },
    { method: "cash", amountPaise: 1 },
  ])("refuses %j", async (payment) => {
    const { db, calls } = fakeDb({});
    await expect(recordOutletPayment(db, provider, actor, { subscriptionId, ...payment })).rejects.toThrow();
    expect(calls).toEqual([]);
  });
});

describe("clearPaidTwice and confirmOutletRefund", () => {
  it("pass on who decided", async () => {
    const { db, calls } = fakeDb({ clear_paid_twice: { data: true }, confirm_outlet_refund: { data: false } });
    await expect(clearPaidTwice(db, actor, { paymentId, reason: "Returned" })).resolves.toBe(true);
    await expect(confirmOutletRefund(db, actor, { paymentId })).resolves.toBe(false);
    expect(calls).toEqual([
      `rpc.clear_paid_twice(${JSON.stringify({ p_payment_id: paymentId, p_note: "Returned", p_actor: actor })})`,
      `rpc.confirm_outlet_refund(${JSON.stringify({ p_payment_id: paymentId, p_actor: actor })})`,
    ]);
    await expect(clearPaidTwice(db, actor, { paymentId, reason: " " })).rejects.toThrow();
  });
});

describe("paymentState", () => {
  it("shows a refund that is not finished, also for a flagged payment", () => {
    const at = new Date();
    const row = { expires_at: "2026-12-21T05:00:00+00:00", refunds: { status: "requested" as const } };
    expect(paymentState({ ...row, status: "successful" }, at)).toBe("refund_open");
    expect(paymentState({ ...row, status: "flagged" }, at)).toBe("refund_open");
    expect(paymentState({ ...row, status: "refunded", refunds: { status: "done" } }, at)).toBe("refunded");
  });
});
