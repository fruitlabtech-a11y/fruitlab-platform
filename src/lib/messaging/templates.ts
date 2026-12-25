// The words of every message to a customer. The database stores only the facts (migration 0012).
// All are in English and about the customer's own order (no advertising). None has been submitted to WhatsApp yet.

import { z } from "zod";
import { formatPaise } from "../money";

const deliveryFacts = z.object({
  day: z.iso.date(),
  drink: z.string().nullable(), // null when nobody chose one
  left: z.int().nonnegative(),
});

/** Which message it is, with the facts it needs. A missing fact is an error, never a gap in the text. */
export const messageSchema = z.discriminatedUnion("event", [
  z.object({
    event: z.literal("payment_received"),
    facts: z.object({
      plan: z.string(),
      servings: z.int().positive(),
      amount_paise: z.int().positive(),
      first_day: z.iso.date().nullable(),
    }),
  }),
  z.object({ event: z.literal("delivered"), facts: deliveryFacts }),
  z.object({ event: z.literal("not_available"), facts: deliveryFacts }),
  z.object({ event: z.literal("delivery_undone"), facts: deliveryFacts }),
]);
export type Message = z.infer<typeof messageSchema>;

/** The text the customer would read. `at` is the moment the message was made. */
export function messageText(message: Message, customerName: string, at: Date): string {
  const hello = `Hi ${customerName.trim().split(/\s+/)[0]},`;
  if (message.event === "payment_received") {
    const { plan, servings, amount_paise, first_day } = message.facts;
    const start = first_day ? `, starting ${shortDay(first_day)}` : "";
    return `${hello} we received ${formatPaise(amount_paise).replace(/\.00$/, "")} for ${plan}. ${count(servings)}${start}.`;
  }

  const { day, drink, left } = message.facts;
  // The outlet may finish its list a day later, so "today" is said only when it is true.
  const today = day === at.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  switch (message.event) {
    case "delivered":
      return `${hello} your ${drink ?? "order"}${today ? "" : ` of ${shortDay(day)}`} was delivered. ${count(left)} left.`;
    case "not_available":
      return `${hello} we came ${today ? "today" : `on ${shortDay(day)}`} but could not reach you. This used one serving. ${count(left)} left.`;
    case "delivery_undone":
      return `${hello} ${today ? "today's delivery" : `the delivery of ${shortDay(day)}`} was marked by mistake. Your serving is back. ${count(left)} left.`;
  }
}

const count = (servings: number) => `${servings} ${servings === 1 ? "serving" : "servings"}`;

/** Such as "Mon 28 Dec". */
const shortDay = (date: string) =>
  new Date(`${date}T00:00:00Z`)
    .toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" })
    .replace(",", "");
