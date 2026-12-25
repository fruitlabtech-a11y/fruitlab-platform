"use server";

import { revalidatePath } from "next/cache";
import { addCustomerLogin, setCustomerPassword } from "@/lib/auth/customer-login";
import { requireOwner } from "@/lib/auth/session";
import { chooseDrinks } from "@/lib/drinks/choices";
import { cancelPause, changeReturnDate, pauseSubscription } from "@/lib/subscriptions/pauses";
import type { FormState } from "../../form";
import { answer } from "../explain";

const refresh = () => revalidatePath("/admin/customers/[id]", "page");
/** An empty date means paused until the customer chooses to restart. */
const returnDay = (data: FormData) => data.get("returnDate") || null;

export async function addLogin(customerId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  return answer(async () => {
    await addCustomerLogin(db, actor, { customerId, email: data.get("email"), password: data.get("password") });
    refresh();
    return "Login made. They can log in now.";
  });
}

export async function changeLoginPassword(customerId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  return answer(async () => {
    await setCustomerPassword(db, actor, { customerId, password: data.get("password") });
    return "New password saved.";
  });
}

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

/** Each day is a field with its date as the name. A day left empty stays as it is. */
export async function chooseWeek(subscriptionId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  const choices = Object.fromEntries([...data].filter(([day, item]) => /^\d{4}-/.test(day) && item !== ""));
  return answer(async () => {
    try {
      const changed = await chooseDrinks(db, actor, { subscriptionId, choices });
      return changed === 0 ? "This was already saved." : `Saved for ${changed} ${changed === 1 ? "day" : "days"}.`;
    } finally {
      refresh(); // also after a refusal: a day may have been closed or paused since the page was opened
    }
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
