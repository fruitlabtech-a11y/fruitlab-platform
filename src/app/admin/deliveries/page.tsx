import Link from "next/link";
import { z } from "zod";
import { AutoRefresh } from "@/app/auto-refresh";
import { DrinkSelect, NO_DRINK, StillToMake } from "@/app/drinks";
import { ActionForm } from "@/app/form";
import { listOutlets } from "@/lib/admin/queries";
import { requireOwner } from "@/lib/auth/session";
import { listStaff } from "@/lib/auth/staff";
import { getCoveredItems, type CoveredItem } from "@/lib/drinks/choices";
import { indianDate } from "@/lib/pricing/price";
import { isDeliveryDay } from "@/lib/schedule/calendar";
import { getClosedDays, getDeliveryList } from "@/lib/schedule/schedule";
import { DeliveryBadge, deliveryLabel, deliveryReasons, formatDay, formatTime } from "../labels";
import { changeDrink, makeList, moveDelivery, reportProblem, undo } from "./actions";

type Delivery = Awaited<ReturnType<typeof getDeliveryList>>[number];

const nextSteps: Record<string, string[]> = {
  scheduled: ["prepared", "dispatched", "delivered"],
  prepared: ["dispatched", "delivered"],
  dispatched: ["delivered"],
};

export default async function DeliveriesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { db, actor } = await requireOwner();
  const [query, outlets, staff] = await Promise.all([searchParams, listOutlets(db), listStaff(db)]);
  const names = new Map([...staff.map((s) => [s.actor, s.name] as const), [actor, "you"] as const]);
  const outlet = outlets.find((o) => o.id === query.outlet) ?? outlets[0];
  if (!outlet) return <p className="card">There are no outlets yet.</p>;
  const today = indianDate(new Date());
  const date = z.iso.date().safeParse(query.date).data ?? today;
  const [list, closedDays, covered] = await Promise.all([
    getDeliveryList(db, outlet.id, date),
    getClosedDays(db, outlet.id, date),
    getCoveredItems(db),
  ]);
  const open = isDeliveryDay(date, closedDays);
  const counts = new Map<string, number>();
  for (const { status } of list) counts.set(status, (counts.get(status) ?? 0) + 1);

  return (
    <>
      <AutoRefresh />
      <h1 className="text-2xl font-bold">Deliveries</h1>
      <form className="card flex flex-wrap items-end gap-3">
        <label className="field">
          Outlet
          <select name="outlet" defaultValue={outlet.id}>
            {outlets.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Day
          <input name="date" type="date" defaultValue={date} required />
        </label>
        <button className="button-quiet">Show</button>
      </form>

      <section className="card flex flex-col gap-3">
        <h2 className="text-lg font-semibold">
          {outlet.name}, {formatDay(date)}
        </h2>
        {!open && <p className="font-medium text-crimson">No deliveries: this is a Sunday or a closed day.</p>}
        <p>
          {list.length === 0
            ? "Nobody is on this list yet."
            : [...counts].map(([status, n]) => `${deliveryLabel(status)}: ${n}`).join(" · ")}
        </p>
        {open && date >= today && (
          <ActionForm
            key={`${outlet.id} ${date}`}
            action={makeList.bind(null, outlet.id, date)}
            className="flex flex-wrap items-center gap-3"
          >
            <button className="button">{list.length === 0 ? "Make the list" : "Check for missing people"}</button>
            <span className="text-sm text-neutral-600">Possible once orders for this day have closed.</span>
          </ActionForm>
        )}
      </section>

      <StillToMake list={list} />
      {list.map((delivery) => (
        <DeliveryCard
          key={delivery.deliveryId}
          delivery={delivery}
          later={date > today}
          names={names}
          items={covered.get(delivery.planId) ?? []}
        />
      ))}
    </>
  );
}

/** A delivery for a later day can be prepared or skipped, but not yet delivered or failed. */
function DeliveryCard({
  delivery: d,
  later,
  names,
  items,
}: {
  delivery: Delivery;
  later: boolean;
  names: Map<string, string>;
  items: CoveredItem[];
}) {
  const steps = (nextSteps[d.status] ?? []).filter((step) => !(later && step === "delivered"));
  const canSkip = d.status === "scheduled" || d.status === "prepared";
  return (
    <section className="card flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">
            <Link className="underline underline-offset-4" href={`/admin/customers/${d.customerId}`}>
              {d.customerName}
            </Link>
          </h3>
          <p className={d.itemName ? "font-semibold" : "font-semibold text-crimson"}>{d.itemName ?? NO_DRINK}</p>
          <p className="text-sm text-neutral-600">
            {[d.planName, d.mobile, d.address].filter(Boolean).join(" · ")}
          </p>
        </div>
        <DeliveryBadge status={d.status} />
      </div>
      {(d.reasonCode || d.note) && (
        <p className="text-sm">
          {[d.reasonCode && (deliveryReasons[d.reasonCode] ?? d.reasonCode), d.note].filter(Boolean).join(": ")}
        </p>
      )}

      {d.drinkNote && <p className="text-sm">{d.drinkNote}</p>}

      {d.lastStep && (
        <p className="text-sm text-neutral-600">
          Last change by {names.get(d.lastStep.actor ?? "") ?? "someone else"}, {formatTime(d.lastStep.at)}
        </p>
      )}

      {steps.length > 0 && (
        <ActionForm action={moveDelivery.bind(null, d.deliveryId)} className="flex flex-wrap items-center gap-3">
          {steps.map((step) => (
            <button key={step} className={step === "delivered" ? "button" : "button-quiet"} name="to" value={step}>
              {deliveryLabel(step)}
            </button>
          ))}
        </ActionForm>
      )}

      {d.status === "scheduled" && (
        <details>
          <summary className="cursor-pointer py-2 text-sm font-semibold">
            {d.itemId ? "Change the drink" : "Choose the drink"}
          </summary>
          <ActionForm action={changeDrink.bind(null, d.deliveryId)} className="flex flex-col gap-3">
            <label className="field">
              Drink
              <DrinkSelect name="item" items={items} empty="Choose a drink" required />
            </label>
            {d.itemId && (
              <label className="field">
                Why
                <input name="reason" maxLength={200} autoComplete="off" required />
                <span className="text-sm font-normal text-neutral-600">
                  Only for this day. The outlet sees this note.
                </span>
              </label>
            )}
            <button className="button-quiet">Save drink</button>
          </ActionForm>
        </details>
      )}

      {(steps.length > 0 || canSkip) && (
        <details>
          <summary className="cursor-pointer py-2 text-sm font-semibold">Something went wrong</summary>
          <ActionForm action={reportProblem.bind(null, d.deliveryId)} className="flex flex-col gap-3">
            <label className="field">
              What happened
              <select name="what" defaultValue="" required>
                <option value="" disabled>
                  Choose
                </option>
                {!later && (
                  <>
                    <option value="customer_unavailable">Customer was not available (uses a serving)</option>
                    <option value="late">Our fault: too late</option>
                    <option value="wrong_item">Our fault: wrong item</option>
                    <option value="spoiled">Our fault: spoiled</option>
                    <option value="other">Our fault: something else</option>
                  </>
                )}
                {canSkip && <option value="skipped">Skip this delivery</option>}
              </select>
              <span className="text-sm font-normal text-neutral-600">
                Our fault and skipped deliveries use no serving.
              </span>
            </label>
            <label className="field">
              Note
              <input name="note" maxLength={500} autoComplete="off" />
            </label>
            <button className="button-quiet">Save</button>
          </ActionForm>
        </details>
      )}

      {d.status === "delivered" && (
        <details>
          <summary className="cursor-pointer py-2 text-sm font-semibold">Undo</summary>
          <ActionForm action={undo.bind(null, d.deliveryId)} className="flex flex-col gap-3">
            <p className="text-sm">
              The serving is given back and this delivery becomes skipped. It cannot be marked delivered again for this
              day.
            </p>
            <label className="field">
              Why
              <input name="reason" maxLength={500} autoComplete="off" required />
            </label>
            <button className="button-quiet">Undo this delivery</button>
          </ActionForm>
        </details>
      )}
    </section>
  );
}
