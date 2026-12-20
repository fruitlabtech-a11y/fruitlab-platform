// What every payment company must be able to do for us. The rest of the app uses only payments.ts,
// so a provider can be added or swapped here. Razorpay comes later, after Gate 1.

import { getServerEnv } from "../env";
import { createFakeProvider } from "./fake";

/** A gateway message about one payment, after its signature was verified. */
export interface PaymentEvent {
  eventId: string;
  type: "paid" | "failed";
  orderId: string;
  paymentId: string | null;
  amountPaise: number | null;
  method: string | null;
}

export interface PaymentProvider {
  readonly name: "fake" | "razorpay";
  /** `reference` is our payment id. Returns the gateway's order number. */
  createOrder(order: { reference: string; amountPaise: number }): Promise<string>;
  /** Checks the signature on the raw text BEFORE reading it. Throws InvalidSignatureError. */
  readWebhook(rawBody: string, signature: string | null): PaymentEvent;
  /** `reference` is our refund id, so asking twice pays back once. Returns the gateway's refund number. */
  refund(refund: { reference: string; gatewayPaymentId: string; amountPaise: number }): Promise<string>;
}

export class InvalidSignatureError extends Error {
  constructor() {
    super("The payment message has an invalid signature");
  }
}

let fake: ReturnType<typeof createFakeProvider> | undefined;

/** The pretend provider. Only for PAYMENTS_MODE=fake, which env.ts never allows in production. */
export function getFakeProvider() {
  if (getServerEnv().PAYMENTS_MODE !== "fake") throw new Error("The pretend payment provider is switched off");
  return (fake ??= createFakeProvider());
}

export function getPaymentProvider(): PaymentProvider {
  if (getServerEnv().PAYMENTS_MODE === "fake") return getFakeProvider();
  throw new Error("Razorpay is not built yet; only PAYMENTS_MODE=fake works");
}
