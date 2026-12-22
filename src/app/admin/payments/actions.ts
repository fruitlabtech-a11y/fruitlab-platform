"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth/session";
import {
  acceptFlaggedPayment,
  clearPaidTwice,
  confirmOutletRefund,
  recordOutletPayment,
  refund,
} from "@/lib/payments/payments";
import { getPaymentProvider } from "@/lib/payments/provider";
import type { FormState } from "../../form";
import { answer, explain } from "../explain";

const refresh = () => revalidatePath("/admin", "layout");

const outletResults: Record<Awaited<ReturnType<typeof recordOutletPayment>>, { message: string; ok?: boolean }> = {
  activated: { message: "Payment recorded. The subscription has started.", ok: true },
  already_paid: { message: "Nothing changed: this order already has a payment." },
  lapsed: { message: "This order ran out of time. Create a new subscription." },
  offer_used: { message: "This price no longer applies. Create a new subscription." },
};

export async function outletPayment(subscriptionId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  try {
    const method = data.get("method");
    const result = await recordOutletPayment(db, getPaymentProvider(), actor, {
      subscriptionId,
      method,
      ...(method === "upi" && { reference: data.get("reference") }),
    });
    refresh();
    return outletResults[result];
  } catch (error) {
    return explain(error);
  }
}

export async function acceptPayment(paymentId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  return answer(async () => {
    const accepted = await acceptFlaggedPayment(db, actor, { paymentId, reason: data.get("reason") });
    refresh();
    return accepted ? "Accepted. The subscription has started." : "It was already accepted.";
  });
}

const refundResults: Record<Awaited<ReturnType<typeof refund>>, string> = {
  paid_back: "Refunded. The remaining servings are cancelled.",
  already_paid_back: "It was already refunded.",
  return_by_hand: "The remaining servings are cancelled. Now return the money, then confirm it here.",
};

export async function refundPayment(paymentId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  if (data.get("confirm") !== "on") return { message: "Tick the box to confirm the refund" };
  return answer(async () => {
    try {
      return refundResults[await refund(db, getPaymentProvider(), actor, { paymentId, reason: data.get("reason") })];
    } finally {
      refresh(); // also after a failure: the refund may have been asked for and can then be tried again
    }
  });
}

export async function moneyReturned(paymentId: string, _state: FormState, _data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  return answer(async () => {
    const done = await confirmOutletRefund(db, actor, { paymentId });
    refresh();
    return done ? "Refund finished." : "It was already confirmed.";
  });
}

export async function sortedOut(paymentId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  return answer(async () => {
    const cleared = await clearPaidTwice(db, actor, { paymentId, reason: data.get("reason") });
    refresh();
    return cleared ? "Marked as sorted out." : "There was nothing to sort out.";
  });
}
