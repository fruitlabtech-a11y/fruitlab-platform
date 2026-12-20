// Delivery days and dates (pure functions, no database). Dates are Indian dates, YYYY-MM-DD.
// Rules: docs/04-policy-decisions.md, P1, P3 and P6.

import { indianDate } from "../pricing/price";

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Monday to Saturday, except closed days. The same rule as is_delivery_day() in the database. */
export function isDeliveryDay(date: string, closedDays: ReadonlySet<string>): boolean {
  return new Date(`${date}T00:00:00Z`).getUTCDay() !== 0 && !closedDays.has(date);
}

/** The given day if deliveries run on it, otherwise the next day they do. */
export function nextDeliveryDay(from: string, closedDays: ReadonlySet<string>): string {
  let day = from;
  while (!isDeliveryDay(day, closedDays)) day = addDays(day, 1);
  return day;
}

/** The first day that can still be served: each day closes at the cutoff (HH:MM:SS) the evening before. */
export function earliestDeliveryDay(at: Date, cutoff: string, closedDays: ReadonlySet<string>): string {
  const time = new Date(at.getTime() + IST_OFFSET_MS).toISOString().slice(11, 19);
  return nextDeliveryDay(addDays(indianDate(at), time < cutoff ? 1 : 2), closedDays);
}

/** The day the last serving arrives if one is delivered on every delivery day from `firstDay`. */
export function expectedEndDate(
  servingsLeft: number,
  firstDay: string,
  closedDays: ReadonlySet<string>,
): string | null {
  if (servingsLeft < 1) return null;
  let day = nextDeliveryDay(firstDay, closedDays);
  for (let i = 1; i < servingsLeft; i++) day = nextDeliveryDay(addDays(day, 1), closedDays);
  return day;
}
