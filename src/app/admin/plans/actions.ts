"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwner } from "@/lib/auth/session";
import { createGroup, createPlan, setGroupItems, setOnSale, setPlanPrice } from "@/lib/pricing/plans";
import type { FormState } from "../../form";
import { explain } from "../explain";

/** Does the work, then shows the new state of the plans screens. */
async function save(work: () => Promise<void>, message: string): Promise<FormState> {
  try {
    await work();
  } catch (error) {
    return explain(error);
  }
  revalidatePath("/admin/plans", "layout");
  return { message, ok: true };
}

export async function addGroup(_state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  let id: string;
  try {
    id = await createGroup(db, actor, { name: data.get("name") });
  } catch (error) {
    return explain(error);
  }
  redirect(`/admin/plans/${id}`);
}

export async function saveItems(groupId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  return save(() => setGroupItems(db, actor, { groupId, itemIds: data.getAll("item") }), "Menu items saved.");
}

export async function addPlan(groupId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  const plan = {
    groupId,
    name: data.get("name"),
    duration: data.get("duration"),
    servings: data.get("servings"),
    price: data.get("price"),
    itemLimit: data.get("itemLimit"),
  };
  return save(() => createPlan(db, actor, plan), "Plan added.");
}

export async function changePrice(planId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  const price = { planId, price: data.get("price"), startDate: data.get("startDate") };
  return save(() => setPlanPrice(db, actor, price), "Price saved.");
}

export async function changeOnSale(
  kind: "group" | "plan",
  id: string,
  onSale: boolean,
  _state: FormState,
  _data: FormData,
): Promise<FormState> {
  const { db, actor } = await requireOwner();
  return save(() => setOnSale(db, actor, { kind, id, onSale }), onSale ? "Now on sale." : "No longer on sale.");
}
