import { describe, expect, it } from "vitest";
import { fakeDb } from "@/lib/testing/fake-db";
import { parseFilter, readFile, recordDownload, type Filter } from "./files";

const outlet = "c1a1f5c8-91c5-4d0e-8f0e-2b7b5a3d4e10";
const filter: Filter = { outlet: null, from: "2026-12-01", to: "2026-12-25" };
const at = new Date("2026-12-25T12:00:00+05:30");
const kompally = { name: "Kompally" };
const plan = { name: "Drink Monthly" };
const asha = { full_name: "Demo Asha" };

/** Answers with these pages, then with nothing, like the database. */
const pages = (table: string, ...data: unknown[][]) =>
  fakeDb({ [table]: [...data.map((rows) => ({ data: rows })), { data: [] }] });

const customer = (id: string) => ({
  id,
  full_name: `Demo ${id}`,
  mobile: "+919000000001",
  status: "active",
  address_line: "1 Test Street",
  area: null,
  landmark: null,
  pincode: "500089",
  registered_at: "2026-12-20T20:00:00+00:00",
  outlets: null,
});

describe("parseFilter", () => {
  it("starts with this month so far, by the Indian date", () => {
    const night = new Date("2026-12-31T20:00:00Z");
    expect(parseFilter({}, night).data).toEqual({ outlet: null, from: "2027-01-01", to: "2027-01-01" });
  });

  it.each([
    { outlet: "x" },
    { from: "yesterday" },
    { from: "" },
    { from: "2026-12-05", to: "2026-12-04" },
    { from: ["2026-12-01", "2026-12-02"] },
  ])("refuses %j", (query) => {
    expect(parseFilter(query, at).success).toBe(false);
  });
});

describe("reading every row", () => {
  it("keeps asking after the last row until nothing is left", async () => {
    const { db, calls } = pages("customers", [customer("a"), customer("b")], [customer("c")]);
    const file = await readFile(db, "customers", { ...filter, outlet });
    expect(file.rows).toHaveLength(3);
    expect(file.totals).toEqual([["Customers", "3"]]);
    expect(calls).toContain('customers.gt("id","b")');
    expect(calls).toContain('customers.gt("id","c")');
    expect(calls.filter((c) => c === `customers.eq("outlet_id","${outlet}")`)).toHaveLength(3);
  });

  it("gives no file at all when a later part cannot be read", async () => {
    const { db } = fakeDb({
      customers: [{ data: [customer("a")] }, { data: null, error: { message: "down" } }],
    });
    await expect(readFile(db, "customers", filter)).rejects.toThrow(/down/);
  });
});

describe("the files", () => {
  it("customers: a mobile number Excel can show, and the Indian date", async () => {
    const { rows } = await readFile(pages("customers", [customer("a")]).db, "customers", filter);
    expect(rows).toEqual([
      ["Demo a", "9000000001", "No outlet", "active", "1 Test Street", null, null, "500089", "2026-12-21"],
    ]);
  });

  it("subscriptions: servings from the ledger, prices in rupees", async () => {
    const row = {
      id: "s1",
      status: "active",
      total_servings: 24,
      list_price_paise: 381600,
      discount_paise: 19050,
      price_paid_paise: 362550,
      start_date: "2026-12-21",
      customers: asha,
      outlets: kompally,
      plans: plan,
      subscription_ledger: [
        { entry_type: "purchase", quantity: 24 },
        { entry_type: "delivery_consumed", quantity: -1 },
        { entry_type: "delivery_consumed", quantity: -1 },
        { entry_type: "delivery_reversal", quantity: 1 },
        { entry_type: "adjustment", quantity: 2 },
      ],
    };
    const file = await readFile(pages("subscriptions", [row]).db, "subscriptions", filter);
    expect(file.rows).toEqual([
      ["Demo Asha", "Kompally", "Drink Monthly", "Running", "2026-12-21", 24, 1, 25, 3816, 190.5, 3625.5],
    ]);
    expect(file.totals).toEqual([
      ["Subscriptions", "1"],
      ["Running", "1"],
      ["Servings delivered", "1"],
      ["Servings left", "25"],
    ]);
  });

  it("deliveries: only the chosen days", async () => {
    const row = {
      id: "d1",
      scheduled_date: "2026-12-22",
      status: "failed",
      reason_code: "late",
      status_reason: "Rain",
      menu_items: { name: "Mango" },
      outlets: kompally,
      subscriptions: { customers: asha, plans: plan },
    };
    const { db, calls } = pages("deliveries", [row]);
    const file = await readFile(db, "deliveries", filter);
    expect(file.rows).toEqual([["2026-12-22", "Kompally", "Demo Asha", "Drink Monthly", "Mango", "Failed", "Too late", "Rain"]]);
    expect(file.totals).toContainEqual(["Failed", "1"]);
    expect(calls).toContain('deliveries.gte("scheduled_date","2026-12-01")');
    expect(calls).toContain('deliveries.lte("scheduled_date","2026-12-25")');
  });

  it("payments: by the Indian day of payment, with money received and refunded", async () => {
    const paid = {
      id: "p1",
      amount_paise: 381600,
      amount_received_paise: 381600,
      method: "upi",
      gateway_payment_id: "outlet_upi_012345678901",
      taken_at_outlet: true,
      status: "refunded",
      problem: null,
      expires_at: "2026-11-30T19:00:00+00:00",
      paid_at: "2026-11-30T19:00:00+00:00", // 1 December in India
      created_at: "2026-11-30T10:00:00+00:00",
      customers: asha,
      outlets: kompally,
      subscriptions: { plans: plan },
      refunds: { status: "done", amount_paise: 100050 },
    };
    const unpaid = { ...paid, id: "p2", status: "initiated", amount_received_paise: null, method: null, gateway_payment_id: null, paid_at: null, refunds: null };
    const tooOld = { ...paid, id: "p3", paid_at: "2026-11-30T18:00:00+00:00" };
    const lapsed = { ...unpaid, id: "p4", created_at: "2026-12-10T10:00:00+00:00" };
    const file = await readFile(pages("payments", [paid, unpaid, tooOld, lapsed]).db, "payments", filter, at);
    expect(file.rows).toEqual([
      ["2026-12-01", "Demo Asha", "Kompally", "Drink Monthly", 3816, 3816, "UPI at the outlet", "UPI 012345678901", "Refunded", 1000.5, null],
      ["2026-12-10", "Demo Asha", "Kompally", "Drink Monthly", 3816, null, null, null, "Order ran out of time", null, null],
    ]);
    expect(file.totals).toEqual([
      ["Orders", "2"],
      ["Received", "₹3,816.00"],
      ["Refunds, also those on their way", "₹1,000.50"],
    ]);
  });

  it("only the customers file has mobile numbers or addresses", async () => {
    for (const name of ["subscriptions", "deliveries", "payments"] as const) {
      const { db, calls } = pages(name);
      const { header } = await readFile(db, name, filter);
      expect([...header, ...calls].join()).not.toMatch(/mobile|address|landmark|pincode/i);
    }
  });
});

describe("recordDownload", () => {
  it("notes who, which file and how much, and fails when it cannot", async () => {
    const { db, calls } = fakeDb({ audit_logs: { data: null } });
    await recordDownload(db, "owner-1", "payments", filter, 7);
    expect(calls[0]).toContain('"actor_auth_user_id":"owner-1"');
    expect(calls[0]).toContain('"rows":7');
    const down = fakeDb({ audit_logs: { data: null, error: { message: "down" } } });
    await expect(recordDownload(down.db, "owner-1", "payments", filter, 7)).rejects.toThrow(/down/);
  });
});
