import { describe, expect, it } from "vitest";
import { type Message, messageSchema, messageText } from "./templates";

const at = new Date("2026-12-28T10:00:00+05:30");
const say = (message: Message, name = "Asha Rao") => messageText(message, name, at);
const facts = { day: "2026-12-28", drink: "Feel Good", left: 23 };

describe("messageText", () => {
  it("confirms a payment with the plan, the servings and the first day", () => {
    const paid = { plan: "Drink Monthly", servings: 24, amount_paise: 381600, first_day: "2026-12-28" };
    expect(say({ event: "payment_received", facts: paid })).toBe(
      "Hi Asha, we received ₹3,816 for Drink Monthly. 24 servings, starting Mon 28 Dec.",
    );
    expect(say({ event: "payment_received", facts: { ...paid, amount_paise: 381650, first_day: null } })).toBe(
      "Hi Asha, we received ₹3,816.50 for Drink Monthly. 24 servings.",
    );
  });

  it("tells about a delivery, a customer who was away, and a mistake", () => {
    expect(say({ event: "delivered", facts })).toBe("Hi Asha, your Feel Good was delivered. 23 servings left.");
    expect(say({ event: "not_available", facts })).toBe(
      "Hi Asha, we came today but could not reach you. This used one serving. 23 servings left.",
    );
    expect(say({ event: "delivery_undone", facts: { ...facts, left: 24 } })).toBe(
      "Hi Asha, today's delivery was marked by mistake. Your serving is back. 24 servings left.",
    );
  });

  it("names the day when it is not today", () => {
    const earlier = { ...facts, day: "2026-12-26" };
    expect(say({ event: "delivered", facts: earlier })).toContain("your Feel Good of Sat 26 Dec was delivered.");
    expect(say({ event: "not_available", facts: earlier })).toContain("we came on Sat 26 Dec but");
    expect(say({ event: "delivery_undone", facts: earlier })).toContain("the delivery of Sat 26 Dec was marked");
  });

  it("uses the Indian date just after midnight", () => {
    const night = new Date("2026-12-28T00:30:00+05:30");
    expect(messageText({ event: "not_available", facts }, "Asha", night)).toContain("we came today");
  });

  it("reads well without a drink, with one serving and with none", () => {
    expect(say({ event: "delivered", facts: { ...facts, drink: null, left: 1 } }, " Asha ")).toBe(
      "Hi Asha, your order was delivered. 1 serving left.",
    );
    expect(say({ event: "delivered", facts: { ...facts, left: 0 } })).toContain("0 servings left.");
  });
});

describe("messageSchema", () => {
  it("refuses a message with a missing fact and an unknown message", () => {
    expect(messageSchema.safeParse({ event: "delivered", facts }).success).toBe(true);
    expect(messageSchema.safeParse({ event: "delivered", facts: { day: "2026-12-28", drink: null } }).success).toBe(false);
    expect(messageSchema.safeParse({ event: "payment_received", facts }).success).toBe(false);
    expect(messageSchema.safeParse({ event: "offer", facts }).success).toBe(false);
  });
});
