"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth/session";
import { updateOwnDelivery } from "@/lib/deliveries/staff";
import { answer } from "../admin/explain";
import { deliveryLabel } from "../admin/labels";
import type { FormState } from "../form";

/** Prepared, sent out or delivered. */
export async function move(deliveryId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, staff } = await requireStaff();
  const to = String(data.get("to"));
  return answer(async () => {
    const changed = await updateOwnDelivery(db, staff, { deliveryId, to });
    revalidatePath("/staff");
    return changed ? `Saved: ${deliveryLabel(to)}.` : "This was already saved.";
  });
}

/** Failed, or delivered although the customer was not available. */
export async function report(deliveryId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, staff } = await requireStaff();
  const reasonCode = String(data.get("what"));
  const note = String(data.get("note") ?? "").trim() || undefined;
  if (reasonCode === "other" && !note) return { message: "Write a short note that explains it." };
  return answer(async () => {
    const to = reasonCode === "customer_unavailable" ? "delivered" : "failed";
    await updateOwnDelivery(db, staff, { deliveryId, to, reasonCode, note });
    revalidatePath("/staff");
    return "Saved.";
  });
}
