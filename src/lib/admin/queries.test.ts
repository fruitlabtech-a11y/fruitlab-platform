import { describe, expect, it } from "vitest";
import { fakeDb } from "../testing/fake-db";
import { getCustomer, getPayment, listMessages, listOpenPayments, listPayments, upiReference } from "./queries";

const at = new Date("2026-12-21T10:00:00+05:30");
const customer = { id: "c1", full_name: "Demo Person", mobile: "+919000000001", status: "active", outlets: { name: "Kompally" } };
const payment = { status: "initiated", problem: null, expires_at: "2026-12-21T05:00:00+00:00", paid_at: null };
const subscription = {
  id: "s1",
  status: "active",
  total_servings: 24,
  price_paid_paise: 362500,
  discount_paise: 19100,
  start_date: "2026-12-22",
  created_at: "2026-12-21T04:00:00+00:00",
  plans: { name: "Drink Monthly" },
  payments: { ...payment, id: "p1", status: "successful", paid_at: "2026-12-21T04:10:00+00:00" },
  subscription_ledger: [
    { entry_type: "purchase", quantity: 24 },
    { entry_type: "delivery_consumed", quantity: -1 },
  ],
};

describe("listMessages", () => {
  const row = {
    id: "m1",
    customer_id: "c1",
    event: "delivered",
    facts: { day: "2026-12-21", drink: "Mango", left: 23 },
    created_at: "2026-12-21T04:10:00+00:00",
    customers: { full_name: "Demo Person" },
  };

  it("shows the text of each message, newest first", async () => {
    const { db, calls } = fakeDb({ notifications: { data: [row] } });
    await expect(listMessages(db)).resolves.toEqual([
      {
        id: "m1",
        customerId: "c1",
        customer: "Demo Person",
        text: "Hi Demo, your Mango was delivered. 23 servings left.",
        when: row.created_at,
      },
    ]);
    expect(calls).toContain('notifications.order("created_at",{"ascending":false})');
  });

  it("fails on a message with a missing fact instead of showing a gap", async () => {
    const { db } = fakeDb({ notifications: { data: [{ ...row, facts: { day: "2026-12-21", drink: "Mango" } }] } });
    await expect(listMessages(db)).rejects.toThrow();
  });
});

describe("getCustomer", () => {
  it("shows each subscription with the drinks left from the ledger", async () => {
    const { db, calls } = fakeDb({ customers: { data: customer }, subscriptions: { data: [subscription] } });
    const result = await getCustomer(db, "c1", at);
    expect(result).toMatchObject({ name: "Demo Person", outlet: "Kompally" });
    expect(result?.subscriptions[0]).toMatchObject({ plan: "Drink Monthly", left: 23, servings: 24, payment: "paid", paymentId: "p1" });
    expect(calls).toContain('subscriptions.eq("customer_id","c1")');
  });

  it("returns null for an unknown customer, and fails on a database error", async () => {
    const unknown = fakeDb({ customers: { data: null }, subscriptions: { data: [] } });
    await expect(getCustomer(unknown.db, "c1", at)).resolves.toBeNull();
    const broken = fakeDb({ customers: { data: customer }, subscriptions: { data: null, error: { message: "down" } } });
    await expect(getCustomer(broken.db, "c1", at)).rejects.toThrow(/down/);
  });
});

describe("listPayments", () => {
  it("shows the state, and the problem of a flagged payment", async () => {
    const row = {
      ...payment,
      id: "p1",
      customer_id: "c1",
      amount_paise: 362500,
      created_at: "2026-12-21T04:00:00+00:00",
      customers: { full_name: "Demo Person" },
      subscriptions: { plans: { name: "Drink Monthly" } },
    };
    const { db } = fakeDb({
      payments: {
        data: [row, { ...row, expires_at: "2026-12-21T04:30:00+00:00" }, { ...row, status: "flagged", problem: "amount_mismatch" }],
      },
    });
    const list = await listPayments(db, at);
    expect(list.map((p) => [p.state, p.problem])).toEqual([
      ["waiting", null],
      ["lapsed", null],
      ["being_checked", "amount_mismatch"],
    ]);
  });
});

const listed = {
  ...payment,
  id: "p1",
  customer_id: "c1",
  amount_paise: 362500,
  created_at: "2026-12-21T04:00:00+00:00",
  customers: { full_name: "Demo Person" },
  subscriptions: { status: "active", plans: { name: "Drink Monthly" } },
};

describe("listOpenPayments", () => {
  it("lists decisions and unfinished refunds, each payment once", async () => {
    const both = { ...listed, status: "flagged", problem: "amount_mismatch", refunds: { status: "requested" } };
    const refunding = { ...listed, id: "p2", status: "successful", refunds: { status: "requested" } };
    const { db, calls } = fakeDb({ payments: [{ data: [both] }, { data: [both, refunding] }] });
    const list = await listOpenPayments(db, at);
    expect(list.map((p) => [p.id, p.state])).toEqual([
      ["p1", "refund_open"],
      ["p2", "refund_open"],
    ]);
    expect(calls).toContain('payments.or("status.eq.flagged,problem.eq.paid_twice")');
    expect(calls.some((c) => c.startsWith("payments.limit"))).toBe(false);
  });
});

it("has a UPI number only for UPI taken at the outlet", () => {
  for (const other of ["outlet_cash_p1", "pay_123456789012", null]) {
    expect(upiReference({ gateway_payment_id: other })).toBeNull();
  }
});

describe("getPayment", () => {
  it("after a refund, shows only a second payment as a problem", async () => {
    const row = { ...listed, status: "refunded", amount_received_paise: 1, method: "upi", gateway_payment_id: "pay_1", taken_at_outlet: false, refunds: null };
    const problemOf = async (problem: string) =>
      (await getPayment(fakeDb({ payments: { data: { ...row, problem } } }).db, "p1", at))?.problem;
    await expect(problemOf("amount_mismatch")).resolves.toBeNull();
    await expect(problemOf("paid_twice")).resolves.toBe("paid_twice");
  });

  it("shows what was due, received and refunded, and null for an unknown payment", async () => {
    const row = {
      ...listed,
      status: "successful",
      paid_at: "2026-12-21T04:10:00+00:00",
      amount_received_paise: 362500,
      method: "upi",
      gateway_payment_id: "outlet_upi_012345678901",
      taken_at_outlet: true,
      refunds: { status: "requested", reason: "Moving away", amount_paise: 362500 },
    };
    await expect(getPayment(fakeDb({ payments: { data: row } }).db, "p1", at)).resolves.toMatchObject({
      state: "refund_open",
      duePaise: 362500,
      receivedPaise: 362500,
      atOutlet: true,
      upiReference: "012345678901",
      subscriptionStatus: "active",
      refund: { reason: "Moving away", amountPaise: 362500 },
    });
    await expect(getPayment(fakeDb({ payments: { data: null } }).db, "p9", at)).resolves.toBeNull();
  });
});
