"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth/session";
import { addStaff, setStaffActive, setStaffPassword } from "@/lib/auth/staff";
import type { FormState } from "../../form";
import { answer } from "../explain";

const refresh = () => revalidatePath("/admin/staff");

export async function add(_state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  return answer(async () => {
    await addStaff(db, actor, {
      fullName: data.get("fullName"),
      email: data.get("email"),
      outletId: data.get("outletId"),
      password: data.get("password"),
    });
    refresh();
    return "Added. They can log in now.";
  });
}

export async function switchStaff(
  staffId: string,
  active: boolean,
  _state: FormState,
  _data: FormData,
): Promise<FormState> {
  const { db, actor } = await requireOwner();
  return answer(async () => {
    await setStaffActive(db, actor, { staffId, active });
    refresh();
    return active ? "Switched on." : "Switched off. They can no longer see or change anything.";
  });
}

export async function changePassword(staffId: string, _state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  return answer(async () => {
    await setStaffPassword(db, actor, { staffId, password: data.get("password") });
    return "New password saved.";
  });
}
