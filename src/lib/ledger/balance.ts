// Subscription balance logic (pure functions, no database).
// Rules come from docs/01-development-charter.md (money and balance) and the
// fruitlab-balance-ledger skill. This module is the ONLY place that calculates a balance.
//
// STARTING POINT: the database must enforce the same rules (unique consumption per delivery,
// append-only rows, non-negative sum). Review with the second-AI checklist before go-live.

export type LedgerEntryType =
  | "purchase"
  | "delivery_consumed"
  | "delivery_reversal"
  | "adjustment"
  | "forfeit"
  | "refund";

export interface LedgerEntry {
  type: LedgerEntryType;
  /** Signed number of servings: purchase +N, consumed -1, reversal +1, forfeit/refund -N, adjustment +-N. */
  quantity: number;
  /** Required for delivery_consumed and delivery_reversal. */
  deliveryId?: string | null;
  /** Required for adjustment and delivery_reversal. */
  reason?: string | null;
  /** Who made the entry (staff user or system). */
  actor?: string | null;
}

export class LedgerRuleError extends Error {}

/** Remaining servings = sum of all ledger quantities. */
export function remainingServings(entries: readonly LedgerEntry[]): number {
  return entries.reduce((sum, e) => sum + e.quantity, 0);
}

/** Servings used by deliveries, without the ones that were given back. */
export function deliveredServings(entries: readonly LedgerEntry[]): number {
  return entries.reduce((sum, e) => (e.type.startsWith("delivery_") ? sum - e.quantity : sum), 0);
}

/** Checks one entry against the entry rules. Throws LedgerRuleError if invalid. */
export function assertEntryValid(entry: LedgerEntry): void {
  if (!Number.isInteger(entry.quantity) || entry.quantity === 0) {
    throw new LedgerRuleError("Quantity must be a non-zero whole number");
  }
  switch (entry.type) {
    case "purchase":
      if (entry.quantity <= 0) throw new LedgerRuleError("A purchase must add servings");
      break;
    case "delivery_consumed":
      if (entry.quantity !== -1) throw new LedgerRuleError("A delivery consumes exactly one serving");
      if (!entry.deliveryId) throw new LedgerRuleError("A consumed delivery needs a delivery id");
      break;
    case "delivery_reversal":
      if (entry.quantity !== 1) throw new LedgerRuleError("A reversal restores exactly one serving");
      if (!entry.deliveryId) throw new LedgerRuleError("A reversal needs a delivery id");
      if (!entry.reason) throw new LedgerRuleError("A reversal needs a reason");
      break;
    case "adjustment":
      if (!entry.reason) throw new LedgerRuleError("An adjustment needs a reason");
      break;
    case "forfeit":
    case "refund":
      if (entry.quantity >= 0) throw new LedgerRuleError(`A ${entry.type} must remove servings`);
      break;
  }
}

/** Returns a new list with the entry added. Rejects invalid entries and any that would make the balance negative. */
export function appendEntry(
  entries: readonly LedgerEntry[],
  entry: LedgerEntry,
): LedgerEntry[] {
  assertEntryValid(entry);
  if (remainingServings(entries) + entry.quantity < 0) {
    throw new LedgerRuleError("The balance cannot go below zero");
  }
  return [...entries, entry];
}

export type ConsumptionPlan =
  | { outcome: "consume"; entry: LedgerEntry }
  | { outcome: "already_consumed" }
  | { outcome: "no_balance" };

/**
 * Decides what to do when a delivery is confirmed as delivered.
 * Safe to call twice for the same delivery: the second call returns "already_consumed" and changes nothing.
 * A delivery that was consumed and then reversed cannot be consumed again; create a new delivery instead
 * (this matches the database rule of one consumption entry per delivery).
 */
export function planConsumption(
  entries: readonly LedgerEntry[],
  deliveryId: string,
  actor?: string,
): ConsumptionPlan {
  const alreadyConsumed = entries.some(
    (e) => e.type === "delivery_consumed" && e.deliveryId === deliveryId,
  );
  if (alreadyConsumed) return { outcome: "already_consumed" };
  if (remainingServings(entries) < 1) return { outcome: "no_balance" };
  return {
    outcome: "consume",
    entry: { type: "delivery_consumed", quantity: -1, deliveryId, actor: actor ?? null },
  };
}

export type ReversalPlan =
  | { outcome: "reverse"; entry: LedgerEntry }
  | { outcome: "not_consumed" }
  | { outcome: "already_reversed" };

/** Decides whether a wrongly confirmed delivery can be reversed. A reason is required. */
export function planReversal(
  entries: readonly LedgerEntry[],
  deliveryId: string,
  reason: string,
  actor?: string,
): ReversalPlan {
  const consumed = entries.some(
    (e) => e.type === "delivery_consumed" && e.deliveryId === deliveryId,
  );
  if (!consumed) return { outcome: "not_consumed" };
  const reversed = entries.some(
    (e) => e.type === "delivery_reversal" && e.deliveryId === deliveryId,
  );
  if (reversed) return { outcome: "already_reversed" };
  const entry: LedgerEntry = {
    type: "delivery_reversal",
    quantity: 1,
    deliveryId,
    reason,
    actor: actor ?? null,
  };
  assertEntryValid(entry);
  return { outcome: "reverse", entry };
}
