import { z } from "zod";
import { MobileInUseError } from "@/lib/customers/customers";
import { NameInUseError, PriceInThePastError } from "@/lib/pricing/plans";
import { PlanNotOnSaleError } from "@/lib/pricing/quote";
import { CustomerCannotBuyError, InvalidStartDateError } from "@/lib/subscriptions/purchase";
import type { FormState } from "../form";
import { formatDay } from "./labels";

const clear = [
  MobileInUseError,
  NameInUseError,
  PriceInThePastError,
  PlanNotOnSaleError,
  CustomerCannotBuyError,
];

/** A message the owner can act on. Unexpected errors are logged and not shown. */
export function explain(error: unknown): FormState {
  if (error instanceof z.ZodError) return { message: error.issues[0]?.message ?? "Check the details" };
  if (error instanceof InvalidStartDateError) {
    return { message: `Deliveries cannot start on that day. The earliest day is ${formatDay(error.earliest)}.` };
  }
  if (error instanceof Error && clear.some((kind) => error instanceof kind)) return { message: error.message };
  console.error(error instanceof Error ? error.message : "Unknown error");
  return { message: "Something went wrong. Check the page before trying again." };
}
