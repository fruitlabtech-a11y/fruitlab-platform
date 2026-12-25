"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth/session";
import { undoDelivery, updateDelivery } from "@/lib/deliveries/workflow";
import { setDeliveryDrink } from "@/lib/drinks/choices";
import { makeDailyList } from "@/lib/schedule/schedule";
import type { FormState } from "../../form";
import { answer } from "../explain";
import { deliveryLabel } from "../labels";

const PATH = "/admin/deliveries";

export async function makeList(outletId: string, date: string, _state: FormState, _data: FormData): Promise<FormState> {
  const { db } = await requireOwner();
  return answer(async () => {
    const added = await makeDailyList(db, outletId, date);
    revalidatePath(PATH);
    return added === 0 ? "Nobody new to add to this list." : `Added to the list: ${added}.`;
  });
}

/** Prepared, sent out or delivered. */
export async function moveDelivery(deliveryId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  const to = String(data.get("to"));
  return answer(async () => {
    const changed = await updateDelivery(db, actor, { deliveryId, to });
    revalidatePath(PATH);
    return changed ? `Saved: ${deliveryLabel(to)}.` : "This was already saved.";
  });
}

/** The first drink of a delivery, or another one with a reason. */
export async function changeDrink(deliveryId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  return answer(async () => {
    const changed = await setDeliveryDrink(db, actor, {
      deliveryId,
      itemId: data.get("item"),
      reason: data.get("reason") ?? undefined,
    });
    revalidatePath(PATH);
    return changed ? "Drink saved." : "It already had this drink.";
  });
}

/** Failed, skipped, or delivered although the customer was not available. */
export async function reportProblem(deliveryId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  const what = String(data.get("what"));
  const note = String(data.get("note") ?? "").trim() || undefined;
  if (!note && (what === "skipped" || what === "other")) return { message: "Write a short note that explains it." };
  return answer(async () => {
    const step =
      what === "skipped"
        ? { to: "skipped", note }
        : { to: what === "customer_unavailable" ? "delivered" : "failed", reasonCode: what, note };
    await updateDelivery(db, actor, { deliveryId, ...step });
    revalidatePath(PATH);
    return "Saved.";
  });
}

export async function undo(deliveryId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  const reason = String(data.get("reason") ?? "").trim();
  if (!reason) return { message: "Write why you are undoing it." };
  return answer(async () => {
    await undoDelivery(db, actor, { deliveryId, reason });
    revalidatePath(PATH);
    return "Undone. The serving was given back.";
  });
}
