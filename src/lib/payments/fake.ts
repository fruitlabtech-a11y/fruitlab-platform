// A pretend payment provider for the prototype: no real money and no keys. SERVER ONLY.
// It signs its messages like a real gateway, so the same checks run. The secret is made up each time the
// server starts, so a message must be signed and handled by the same running server (the admin button in
// session 1.9 does both in one step).

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { InvalidSignatureError, type PaymentEvent, type PaymentProvider } from "./provider";

const eventSchema = z.strictObject({
  eventId: z.string().min(1),
  type: z.enum(["paid", "failed"]),
  orderId: z.string().min(1),
  paymentId: z.string().min(1).nullable(),
  amountPaise: z.int().positive().nullable(),
  method: z.string().nullable(),
});

export function createFakeProvider(): PaymentProvider & {
  sign(event: PaymentEvent): { body: string; signature: string };
} {
  const secret = randomBytes(32);
  const signatureOf = (body: string) => createHmac("sha256", secret).update(body).digest("hex");

  return {
    name: "fake",
    createOrder: async ({ reference }) => `fake_order_${reference}`,
    refund: async ({ reference }) => `fake_refund_${reference}`,
    readWebhook(rawBody, signature) {
      const expected = Buffer.from(signatureOf(rawBody));
      const received = Buffer.from(signature ?? "");
      if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
        throw new InvalidSignatureError();
      }
      return eventSchema.parse(JSON.parse(rawBody));
    },
    /** Makes the message a gateway would send. */
    sign(event) {
      const body = JSON.stringify(event);
      return { body, signature: signatureOf(body) };
    },
  };
}
