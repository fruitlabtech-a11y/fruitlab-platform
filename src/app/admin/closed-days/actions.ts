"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/auth/session";
import { closeDay, reopenDay } from "@/lib/schedule/schedule";
import type { FormState } from "../../form";
import { answer } from "../explain";
import { formatDay } from "../labels";

const PATH = "/admin/closed-days";
const outletChoice = z.union([z.literal("all").transform(() => null), z.uuid()], "Choose an outlet");

export async function close(_state: FormState, data: FormData): Promise<FormState> {
  const { db, actor } = await requireOwner();
  return answer(async () => {
    const outletId = outletChoice.parse(data.get("outlet"));
    const date = String(data.get("date"));
    const skipped = await closeDay(db, outletId, date, String(data.get("reason") ?? ""), actor);
    revalidatePath(PATH);
    return `${formatDay(date)} is closed. Deliveries skipped: ${skipped}.`;
  });
}

export async function reopen(
  outletId: string | null,
  date: string,
  _state: FormState,
  _data: FormData,
): Promise<FormState> {
  const { db, actor } = await requireOwner();
  return answer(async () => {
    await reopenDay(db, outletId, date, actor);
    revalidatePath(PATH);
    return "Reopened.";
  });
}
