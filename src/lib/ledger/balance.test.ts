import { describe, expect, it } from "vitest";
import {
  LedgerRuleError,
  appendEntry,
  planConsumption,
  planReversal,
  remainingServings,
  type LedgerEntry,
} from "@/lib/ledger/balance";

const purchase24: LedgerEntry = { type: "purchase", quantity: 24 };

function withDeliveries(count: number): LedgerEntry[] {
  let entries: LedgerEntry[] = [purchase24];
  for (let i = 1; i <= count; i++) {
    const plan = planConsumption(entries, `d${i}`);
    if (plan.outcome !== "consume") throw new Error("setup failed");
    entries = appendEntry(entries, plan.entry);
  }
  return entries;
}

describe("subscription balance", () => {
  it("starts at the purchased number of servings (scenario 6)", () => {
    expect(remainingServings([purchase24])).toBe(24);
  });

  it("24 purchased and 10 delivered leaves 14 (spec example)", () => {
    expect(remainingServings(withDeliveries(10))).toBe(14);
  });

  it("a confirmed delivery reduces the balance by one (scenario 7)", () => {
    const before = [purchase24];
    const plan = planConsumption(before, "d1");
    expect(plan.outcome).toBe("consume");
    if (plan.outcome === "consume") {
      expect(remainingServings(appendEntry(before, plan.entry))).toBe(23);
    }
  });

  it("confirming the same delivery twice consumes only once (scenario 10)", () => {
    const entries = withDeliveries(1);
    expect(planConsumption(entries, "d1")).toEqual({ outcome: "already_consumed" });
    expect(remainingServings(entries)).toBe(23);
  });

  it("rejects consumption when no servings remain", () => {
    const entries = withDeliveries(24);
    expect(remainingServings(entries)).toBe(0);
    expect(planConsumption(entries, "d25")).toEqual({ outcome: "no_balance" });
  });

  it("never lets the balance go below zero", () => {
    expect(() =>
      appendEntry([purchase24], { type: "refund", quantity: -25 }),
    ).toThrow(LedgerRuleError);
  });

  it("a delivery that was never confirmed has no ledger entry (failed or skipped, scenarios 8 and 9)", () => {
    // Failed, skipped and scheduled deliveries simply never call planConsumption.
    expect(remainingServings([purchase24])).toBe(24);
  });
});

describe("corrections", () => {
  it("a reversal restores exactly one serving and needs a reason", () => {
    const entries = withDeliveries(3);
    const plan = planReversal(entries, "d2", "Marked delivered by mistake", "owner");
    expect(plan.outcome).toBe("reverse");
    if (plan.outcome === "reverse") {
      expect(remainingServings(appendEntry(entries, plan.entry))).toBe(22);
    }
  });

  it("rejects a reversal without a reason", () => {
    const entries = withDeliveries(1);
    expect(() =>
      appendEntry(entries, { type: "delivery_reversal", quantity: 1, deliveryId: "d1" }),
    ).toThrow(LedgerRuleError);
  });

  it("cannot reverse a delivery that was not consumed", () => {
    expect(planReversal([purchase24], "d9", "mistake")).toEqual({ outcome: "not_consumed" });
  });

  it("cannot reverse the same delivery twice", () => {
    let entries = withDeliveries(1);
    const first = planReversal(entries, "d1", "mistake");
    if (first.outcome !== "reverse") throw new Error("setup failed");
    entries = appendEntry(entries, first.entry);
    expect(planReversal(entries, "d1", "mistake again")).toEqual({ outcome: "already_reversed" });
  });

  it("a reversed delivery cannot be consumed again under the same id", () => {
    let entries = withDeliveries(1);
    const rev = planReversal(entries, "d1", "mistake");
    if (rev.outcome !== "reverse") throw new Error("setup failed");
    entries = appendEntry(entries, rev.entry);
    expect(planConsumption(entries, "d1")).toEqual({ outcome: "already_consumed" });
  });
});

describe("entry rules", () => {
  it("an adjustment needs a reason", () => {
    expect(() => appendEntry([purchase24], { type: "adjustment", quantity: 2 })).toThrow(
      LedgerRuleError,
    );
    expect(
      remainingServings(
        appendEntry([purchase24], { type: "adjustment", quantity: 2, reason: "Goodwill" }),
      ),
    ).toBe(26);
  });

  it("a consumed delivery must carry a delivery id and consume exactly one", () => {
    expect(() => appendEntry([purchase24], { type: "delivery_consumed", quantity: -1 })).toThrow(
      LedgerRuleError,
    );
    expect(() =>
      appendEntry([purchase24], { type: "delivery_consumed", quantity: -2, deliveryId: "d1" }),
    ).toThrow(LedgerRuleError);
  });

  it("rejects fractional or zero quantities", () => {
    expect(() => appendEntry([], { type: "purchase", quantity: 1.5 })).toThrow(LedgerRuleError);
    expect(() => appendEntry([], { type: "purchase", quantity: 0 })).toThrow(LedgerRuleError);
  });
});
