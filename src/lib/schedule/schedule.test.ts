import { describe, expect, it } from "vitest";
import { fakeDb } from "../testing/fake-db";
import { RuleError } from "../rule-error";
import {
  closeDay,
  generateDailyLists,
  getDeliveryList,
  getExpectedEndDate,
  makeDailyList,
  reopenDay,
} from "./schedule";

const now = new Date("2026-12-21T10:00:00+05:30"); // a Monday
const subscription = {
  status: "active",
  start_date: "2026-12-21",
  activated_at: "2026-12-19T06:00:00+00:00",
  outlet_id: "o1",
  outlets: { daily_cutoff: "20:00:00" },
};
const endDateDb = (over: object = {}, openToday: unknown[] = [], quantity = 6, pauses: unknown[] = []) =>
  fakeDb({
    subscriptions: { data: { ...subscription, ...over } },
    subscription_ledger: { data: [{ entry_type: "purchase", quantity }] },
    deliveries: { data: openToday },
    holidays: { data: [] },
    subscription_pauses: { data: pauses },
  }).db;

describe("generateDailyLists", () => {
  it("makes the list for every outlet and reports how many were added", async () => {
    const { db, calls } = fakeDb({
      outlets: { data: [{ id: "o1", name: "Puppalaguda" }, { id: "o2", name: "Kompally" }] },
      generate_deliveries: { data: 3 },
    });
    await expect(generateDailyLists(db, "2026-12-22")).resolves.toEqual([
      { outlet: "Puppalaguda", created: 3 },
      { outlet: "Kompally", created: 3 },
    ]);
    expect(calls).toContain('rpc.generate_deliveries({"p_outlet_id":"o2","p_date":"2026-12-22"})');
  });

  it("still tries every outlet when one fails, then reports which", async () => {
    const { db, calls } = fakeDb({
      outlets: { data: [{ id: "o1", name: "Puppalaguda" }, { id: "o2", name: "Kompally" }] },
      generate_deliveries: { data: null, error: { message: "Too early" } },
    });
    await expect(generateDailyLists(db, "2026-12-22")).rejects.toThrow(/Puppalaguda: Too early.*Kompally: Too early/);
    expect(calls.filter((c) => c.startsWith("rpc."))).toHaveLength(2);
  });

  it("rejects something that is not a date", async () => {
    await expect(generateDailyLists(fakeDb({}).db, "tomorrow")).rejects.toThrow();
  });
});

describe("getDeliveryList", () => {
  it("shows who gets a delivery and from which plan, with the drink and who changed it", async () => {
    const row = {
      id: "d1",
      status: "scheduled",
      reason_code: null,
      status_reason: null,
      menu_item_id: "i1",
      menu_items: { name: "Melon" },
      delivery_status_history: [
        { from_status: "scheduled", to_status: "scheduled", note: "Drink changed from Mango to Melon: No mango", actor_auth_user_id: "staff-1", created_at: "2026-12-22T03:00:00+00:00" },
        { from_status: "scheduled", to_status: "prepared", note: null, actor_auth_user_id: "staff-2", created_at: "2026-12-22T04:00:00+00:00" },
      ],
      subscriptions: {
        plans: { id: "p1", name: "Drink Monthly" },
        customers: {
          id: "c1",
          full_name: "Test Person",
          mobile: "+919876543210",
          address_line: "1 Test Street",
          area: null,
          landmark: null,
          pincode: "500089",
        },
      },
    };
    const { db, calls } = fakeDb({ deliveries: { data: [row] } });
    await expect(getDeliveryList(db, "o1", "2026-12-22")).resolves.toEqual([
      {
        deliveryId: "d1",
        status: "scheduled",
        reasonCode: null,
        note: null,
        customerId: "c1",
        customerName: "Test Person",
        mobile: "+919876543210",
        address: "1 Test Street, 500089",
        planId: "p1",
        planName: "Drink Monthly",
        itemId: "i1",
        itemName: "Melon",
        drinkNote: "Drink changed from Mango to Melon: No mango",
        lastStep: { actor: "staff-2", at: "2026-12-22T04:00:00+00:00" },
      },
    ]);
    expect(calls).toContain('deliveries.eq("outlet_id","o1")');
    expect(calls).toContain('deliveries.eq("scheduled_date","2026-12-22")');
  });
});

describe("closeDay", () => {
  it("returns how many deliveries were skipped", async () => {
    const { db } = fakeDb({ close_day: { data: 4 } });
    await expect(closeDay(db, null, "2026-12-25", "Christmas", "u1")).resolves.toBe(4);
  });

  it("needs a reason", async () => {
    const { db, calls } = fakeDb({});
    await expect(closeDay(db, null, "2026-12-25", "  ", "u1")).rejects.toThrow(/reason/);
    expect(calls).toEqual([]);
  });
});

describe("reopenDay", () => {
  it("passes on who asked and returns how many deliveries came back", async () => {
    const { db, calls } = fakeDb({ reopen_day: { data: 2 } });
    await expect(reopenDay(db, "o1", "2026-12-25", "u1")).resolves.toBe(2);
    expect(calls).toEqual(['rpc.reopen_day({"p_outlet_id":"o1","p_date":"2026-12-25","p_actor":"u1"})']);
  });
});

describe("makeDailyList", () => {
  it("tells the owner why a list cannot be made yet, but hides other faults", async () => {
    const early = fakeDb({ generate_deliveries: { data: null, error: { message: "Too early", code: "P0001" } } });
    await expect(makeDailyList(early.db, "o1", "2026-12-25")).rejects.toThrow(new RuleError("Too early"));
    const down = fakeDb({ generate_deliveries: { data: null, error: { message: "down", code: "57P01" } } });
    const fault = await makeDailyList(down.db, "o1", "2026-12-25").catch((e: unknown) => e);
    expect(fault).not.toBeInstanceOf(RuleError);
  });
});

describe("getExpectedEndDate", () => {
  it("counts today while today's delivery is still open", async () => {
    await expect(getExpectedEndDate(endDateDb({}, [{ id: "d1" }]), "s1", now)).resolves.toBe("2026-12-26");
  });

  it("counts from tomorrow once today is done or was missed", async () => {
    await expect(getExpectedEndDate(endDateDb({}, [], 5), "s1", now)).resolves.toBe("2026-12-26");
    await expect(getExpectedEndDate(endDateDb(), "s1", now)).resolves.toBe("2026-12-28");
  });

  it("waits for the start date", async () => {
    await expect(getExpectedEndDate(endDateDb({ start_date: "2026-12-28" }), "s1", now)).resolves.toBe("2027-01-02");
  });

  it("starts after a late payment", async () => {
    const late = { activated_at: "2026-12-21T15:00:00+00:00" }; // 8:30 PM in India
    const evening = new Date("2026-12-21T21:00:00+05:30");
    await expect(getExpectedEndDate(endDateDb(late), "s1", evening)).resolves.toBe("2026-12-29");
  });

  it("moves for a pause, and is unknown until a return date is chosen", async () => {
    const pause = (resume_date: string | null) => [{ id: "p1", start_date: "2026-12-22", resume_date }];
    await expect(getExpectedEndDate(endDateDb({}, [], 5, pause("2026-12-24")), "s1", now)).resolves.toBe("2026-12-29");
    await expect(getExpectedEndDate(endDateDb({}, [], 5, pause(null)), "s1", now)).resolves.toBeNull();
  });

  it("is unknown when not active", async () => {
    await expect(getExpectedEndDate(endDateDb({ status: "paused" }), "s1", now)).resolves.toBeNull();
    await expect(
      getExpectedEndDate(endDateDb({ status: "pending_payment", activated_at: null }), "s1", now),
    ).resolves.toBeNull();
  });
});
