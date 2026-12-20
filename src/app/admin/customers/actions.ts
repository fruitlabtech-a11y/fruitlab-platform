"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth/session";
import { cancelPause, changeReturnDate, pauseSubscription } from "@/lib/subscriptions/pauses";
import type { FormState } from "../../form";
import { answer } from "../explain";

const refresh = () => revalidatePath("/admin/customers/[id]", "page");
/** An empty date means paused until the customer chooses to restart. */
const returnDay = (data: FormData) => data.get("returnDate") || null;

export async function pause(subscriptionId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  return answer(async () => {
    await pauseSubscription(db, actor, {
      subscriptionId,
      startDate: data.get("startDate"),
      returnDate: returnDay(data),
      reason: data.get("reason") || undefined,
    });
    refresh();
    return "Paused.";
  });
}

export async function changePause(pauseId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  return answer(async () => {
    const changed = await changeReturnDate(db, actor, { pauseId, returnDate: returnDay(data) });
    refresh();
    return changed ? "Return date saved." : "It already had this return date.";
  });
}

export async function removePause(pauseId: string, _state: FormState, _data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  return answer(async () => {
    await cancelPause(db, actor, { pauseId });
    refresh();
    return "Pause cancelled.";
  });
}
