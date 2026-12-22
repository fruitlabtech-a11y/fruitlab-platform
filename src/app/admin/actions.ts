"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "@/lib/auth/session";
import { createCustomer } from "@/lib/customers/customers";
import { createOrder } from "@/lib/payments/payments";
import { getPaymentProvider } from "@/lib/payments/provider";
import { simulatePayment } from "@/lib/payments/simulate";
import { createSubscription } from "@/lib/subscriptions/purchase";
import type { FormState } from "../form";
import { explain } from "./explain";

export async function addCustomer(_state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  let id: string;
  try {
    id = await createCustomer(db, actor, {
      fullName: data.get("fullName"),
      mobile: data.get("mobile"),
      outletId: data.get("outletId"),
    });
  } catch (error) {
    return explain(error);
  }
  redirect(`/admin/customers/${id}`);
}

export async function addSubscription(customerId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  try {
    const { subscriptionId } = await createSubscription(
      db,
      { customerId: z.uuid().parse(customerId), source: "admin" },
      { planId: data.get("planId"), startDate: data.get("startDate") },
    );
    await createOrder(db, getPaymentProvider(), actor, { subscriptionId });
  } catch (error) {
    return explain(error);
  }
  redirect(`/admin/customers/${customerId}`);
}

const results: Record<Awaited<ReturnType<typeof simulatePayment>>, { message: string; ok?: boolean }> = {
  activated: { message: "Paid. The subscription has started.", ok: true },
  failed: { message: "The payment failed. The subscription has not started." },
  flagged: { message: "The money arrived but something does not match. It needs your decision." },
  ignored: { message: "Nothing changed: this was already recorded.", ok: true },
  duplicate: { message: "Nothing changed: this was already recorded.", ok: true },
  already_paid: { message: "Nothing changed: this is already paid.", ok: true },
  lapsed: { message: "This order ran out of time. Create a new subscription." },
  offer_used: { message: "This price no longer applies. Create a new subscription." },
  unknown_order: { message: "This order is not known." },
  not_paid_yet: { message: "This order must be paid and accepted first." },
  no_online_order: { message: "This order was never opened for online payment, so it cannot be paid twice." },
};

export async function pretendPayment(subscriptionId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  try {
    const result = await simulatePayment(db, actor, { subscriptionId, result: data.get("result") });
    revalidatePath("/admin", "layout");
    return results[result];
  } catch (error) {
    return explain(error);
  }
}
