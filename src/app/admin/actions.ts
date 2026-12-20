"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "@/lib/auth/session";
import { MobileInUseError, createCustomer } from "@/lib/customers/customers";
import { createOrder } from "@/lib/payments/payments";
import { getPaymentProvider } from "@/lib/payments/provider";
import { simulatePayment } from "@/lib/payments/simulate";
import { PlanNotOnSaleError } from "@/lib/pricing/quote";
import { CustomerCannotBuyError, InvalidStartDateError, createSubscription } from "@/lib/subscriptions/purchase";
import type { FormState } from "../form";
import { formatDay } from "./labels";

/** A message the owner can act on. Unexpected errors are logged and not shown. */
function explain(error: unknown): FormState {
  if (error instanceof z.ZodError) return { message: error.issues[0]?.message ?? "Check the details" };
  if (error instanceof InvalidStartDateError) {
    return { message: `Deliveries cannot start on that day. The earliest day is ${formatDay(error.earliest)}.` };
  }
  if (
    error instanceof MobileInUseError ||
    error instanceof PlanNotOnSaleError ||
    error instanceof CustomerCannotBuyError
  ) {
    return { message: error.message };
  }
  console.error(error instanceof Error ? error.message : "Unknown error");
  return { message: "Something went wrong. Check the page before trying again." };
}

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
