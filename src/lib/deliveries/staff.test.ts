import { describe, expect, it } from "vitest";
import { fakeDb } from "../testing/fake-db";
import { updateOwnDelivery } from "./staff";

const deliveryId = "5b0c1d52-7a0e-4c7e-9a53-0d1f6f1f2a11";
const staff = { actor: "staff-1", outlet: { id: "outlet-a" } };
const at = new Date("2026-12-28T09:00:00+05:30");
const attempt = (date: string | null, step: object) => {
  const { db, calls } = fakeDb({
    deliveries: { data: date && { scheduled_date: date } },
    update_delivery: { data: true },
  });
  return { result: updateOwnDelivery(db, staff, { deliveryId, ...step }, at), calls };
};
const changed = (calls: string[]) => calls.some((c) => c.startsWith("rpc."));

describe("updateOwnDelivery", () => {
  it("changes today's delivery of their own outlet, as themselves", async () => {
    const { result, calls } = attempt("2026-12-28", { to: "delivered" });
    await expect(result).resolves.toBe(true);
    expect(calls).toContain('deliveries.eq("outlet_id","outlet-a")');
    expect(calls.at(-1)).toContain('"p_actor":"staff-1"');
  });

  it("only prepares tomorrow's", async () => {
    await expect(attempt("2026-12-29", { to: "prepared" }).result).resolves.toBe(true);
    const early = attempt("2026-12-29", { to: "dispatched" });
    await expect(early.result).rejects.toThrow(/Ask the owner/);
    expect(changed(early.calls)).toBe(false);
  });

  it.each([
    ["another outlet's or an unknown delivery", null],
    ["yesterday's", "2026-12-27"],
    ["a later day's", "2026-12-30"],
  ])("refuses %s", async (_name, date) => {
    const { result, calls } = attempt(date, { to: "prepared" });
    await expect(result).rejects.toThrow(/Ask the owner/);
    expect(changed(calls)).toBe(false);
  });

  it.each([{ to: "skipped", note: "x" }, { to: "failed" }, { to: "failed", reasonCode: "other" }])(
    "refuses %j",
    async (step) => {
      const { result, calls } = attempt("2026-12-28", step);
      await expect(result).rejects.toThrow();
      expect(changed(calls)).toBe(false);
    },
  );
});
