import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/app/form";
import { getCustomer } from "@/lib/admin/queries";
import { requireOwner } from "@/lib/auth/session";
import { formatPaise } from "@/lib/money";
import { purchaseOptions } from "@/lib/subscriptions/purchase";
import { addSubscription } from "../../../actions";
import { formatDay } from "../../../labels";

export default async function SubscribePage({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await requireOwner();
  const id = z.uuid().safeParse((await params).id);
  const customer = id.success ? await getCustomer(db, id.data) : null;
  if (!customer || customer.status !== "active") notFound();
  const { earliest, quotes } = await purchaseOptions(db, customer.id);

  return (
    <>
      <div>
        <Link className="underline underline-offset-4" href={`/admin/customers/${customer.id}`}>
          Back to {customer.name}
        </Link>
        <h1 className="text-2xl font-bold">New subscription</h1>
      </div>
      <ActionForm action={addSubscription.bind(null, customer.id)} className="card flex flex-col gap-4">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 font-semibold">Plan, at this customer&apos;s price</legend>
          {quotes.map((quote) => (
            <label key={quote.planId} className="flex items-center gap-3 rounded border border-neutral-300 p-3 has-checked:border-crimson">
              <input type="radio" name="planId" value={quote.planId} required />
              <span className="grow">
                <span className="block font-semibold">{quote.planName}</span>
                <span className="text-sm text-neutral-600">{quote.servings} servings</span>
              </span>
              <span className="text-right">
                {quote.discountPaise > 0 && (
                  <s className="block text-sm text-neutral-600">{formatPaise(quote.listPaise)}</s>
                )}
                <span className="font-semibold">{formatPaise(quote.finalPaise)}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <label className="field">
          First delivery day
          <input name="startDate" type="date" min={earliest} defaultValue={earliest} required />
          <span className="text-sm font-normal text-neutral-600">
            The earliest is {formatDay(earliest)}. No deliveries on Sundays or closed days.
          </span>
        </label>
        <button className="button">Create subscription</button>
        <p className="text-sm text-neutral-600">
          It starts only after payment. An unpaid order runs out after a short time, normally 30 minutes.
        </p>
      </ActionForm>
    </>
  );
}
