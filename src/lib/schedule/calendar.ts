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

/** Paused from startDate up to, but not including, returnDate. No returnDate = until changed. */
export type Pause = { startDate: string; returnDate: string | null };

/** The first delivery day from `from` that is not paused, or null if a pause has no return date. */
function nextServedDay(from: string, closedDays: ReadonlySet<string>, pauses: readonly Pause[]): string | null {
  let day = nextDeliveryDay(from, closedDays);
  for (;;) {
    const pause = pauses.find((p) => p.startDate <= day && (p.returnDate === null || day < p.returnDate));
    if (!pause) return day;
    if (pause.returnDate === null) return null;
    day = nextDeliveryDay(pause.returnDate, closedDays);
  }
}

/** The day the last serving arrives if one is delivered on every unpaused delivery day from `firstDay`. */
export function expectedEndDate(
  servingsLeft: number,
  firstDay: string,
  closedDays: ReadonlySet<string>,
  pauses: readonly Pause[] = [],
): string | null {
  if (servingsLeft < 1) return null;
  let day = nextServedDay(firstDay, closedDays, pauses);
  for (let i = 1; day && i < servingsLeft; i++) day = nextServedDay(addDays(day, 1), closedDays, pauses);
  return day;
}
