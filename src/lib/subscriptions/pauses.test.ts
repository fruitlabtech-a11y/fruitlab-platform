import { describe, expect, it } from "vitest";
import { fakeDb } from "../testing/fake-db";
import { cancelPause, changeReturnDate, getPauses, pauseSubscription } from "./pauses";

const subscriptionId = "5b0c1d52-7a0e-4c7e-9a53-0d1f6f1f2a11";
const pauseId = "c1a1f5c8-91c5-4d0e-8f0e-2b7b5a3d4e10";
const actor = "0f8f7c1e-3f5b-4c56-8a39-6a1f0f6f9b22";

describe("pauseSubscription", () => {
  it.each([
    ["with a return date", { startDate: "2026-12-22", returnDate: "2026-12-24", reason: " Travelling " }, "2026-12-24", "Travelling"],
    ["until further notice", { startDate: "2026-12-22", returnDate: null }, null, null],
  ])("pauses %s", async (_name, dates, resume, reason) => {
    const { db, calls } = fakeDb({ pause_subscription: { data: pauseId } });
    await expect(pauseSubscription(db, actor, { subscriptionId, ...dates })).resolves.toBe(pauseId);
    expect(calls).toEqual([
      `rpc.pause_subscription(${JSON.stringify({
        p_subscription_id: subscriptionId,
        p_start: "2026-12-22",
        p_resume: resume,
        p_reason: reason,
        p_actor: actor,
      })})`,
    ]);
  });

  it.each([
    ["no choice about the return date", { startDate: "2026-12-22" }],
    ["a date that does not exist", { startDate: "2026-02-30", returnDate: null }],
    ["a return on the day the pause starts", { startDate: "2026-12-22", returnDate: "2026-12-22" }],
    ["a person sent by the browser", { startDate: "2026-12-22", returnDate: null, actor: "someone-else" }],
    ["a time sent by the browser", { startDate: "2026-12-22", returnDate: null, now: "2026-12-01" }],
  ])("refuses %s before reaching the database", async (_name, dates) => {
    const { db, calls } = fakeDb({});
    await expect(pauseSubscription(db, actor, { subscriptionId, ...dates })).rejects.toThrow();
    expect(calls).toEqual([]);
  });

  it("reports a pause after 8 PM as an error", async () => {
    const { db } = fakeDb({ pause_subscription: { data: null, error: { message: "Too late: the first day" } } });
    await expect(
      pauseSubscription(db, actor, { subscriptionId, startDate: "2026-12-22", returnDate: null }),
    ).rejects.toThrow(/Too late/);
  });
});

describe("changing a pause", () => {
  it("moves the return date, or removes it", async () => {
    const { db, calls } = fakeDb({ change_pause: { data: true } });
    await expect(changeReturnDate(db, actor, { pauseId, returnDate: "2026-12-23" })).resolves.toBe(true);
    await expect(changeReturnDate(db, actor, { pauseId, returnDate: null })).resolves.toBe(true);
    expect(calls).toEqual([
      `rpc.change_pause(${JSON.stringify({ p_pause_id: pauseId, p_resume: "2026-12-23", p_actor: actor })})`,
      `rpc.change_pause(${JSON.stringify({ p_pause_id: pauseId, p_resume: null, p_actor: actor })})`,
    ]);
  });

  it("cancels, and reports a second tap as no change", async () => {
    const { db, calls } = fakeDb({ cancel_pause: { data: false } });
    await expect(cancelPause(db, actor, { pauseId })).resolves.toBe(false);
    expect(calls).toEqual([`rpc.cancel_pause(${JSON.stringify({ p_pause_id: pauseId, p_actor: actor })})`]);
  });

  it("reports a refusal as an error", async () => {
    const { db } = fakeDb({ cancel_pause: { data: null, error: { message: "Too late to cancel" } } });
    await expect(cancelPause(db, actor, { pauseId })).rejects.toThrow(/Too late to cancel/);
  });
});

describe("getPauses", () => {
  it("returns the pauses that were not cancelled", async () => {
    const { db, calls } = fakeDb({
      subscription_pauses: { data: [{ id: pauseId, start_date: "2026-12-22", resume_date: null }] },
    });
    await expect(getPauses(db, "s1")).resolves.toEqual([
      { id: pauseId, startDate: "2026-12-22", returnDate: null },
    ]);
    expect(calls).toContain('subscription_pauses.eq("subscription_id","s1")');
    expect(calls).toContain('subscription_pauses.is("cancelled_at",null)');
  });

  it("fails instead of hiding a pause when the database has an error", async () => {
    const { db } = fakeDb({ subscription_pauses: { data: null, error: { message: "down" } } });
    await expect(getPauses(db, "s1")).rejects.toThrow(/down/);
  });
});
