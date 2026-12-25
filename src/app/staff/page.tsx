import Link from "next/link";
import { requireStaff } from "@/lib/auth/session";
import { indianDate } from "@/lib/pricing/price";
import { addDays, isDeliveryDay } from "@/lib/schedule/calendar";
import { getClosedDays, getDeliveryList } from "@/lib/schedule/schedule";
import { DeliveryBadge, deliveryLabel, deliveryReasons, formatDay } from "../admin/labels";
import { AutoRefresh } from "../auto-refresh";
import { NO_DRINK, StillToMake } from "../drinks";
import { ActionForm } from "../form";
import { move, report } from "./actions";

type Delivery = Awaited<ReturnType<typeof getDeliveryList>>[number];

const steps: Record<string, string[]> = {
  scheduled: ["prepared", "dispatched", "delivered"],
  prepared: ["dispatched", "delivered"],
  dispatched: ["delivered"],
};

export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { db, staff } = await requireStaff();
  const tomorrow = (await searchParams).day === "tomorrow";
  const today = indianDate(new Date());
  const date = tomorrow ? addDays(today, 1) : today;
  const [list, closedDays] = await Promise.all([
    getDeliveryList(db, staff.outlet.id, date),
    getClosedDays(db, staff.outlet.id, date),
  ]);
  const open = list.filter((d) => d.status in steps);
  const finished = list.filter((d) => !(d.status in steps));

  return (
    <>
      <AutoRefresh />
      <div>
        <h1 className="text-2xl font-bold">{staff.outlet.name}</h1>
        <p className="font-semibold">{formatDay(date)}</p>
      </div>
      <nav className="grid grid-cols-2 gap-3">
        <Link className={tomorrow ? "button-quiet" : "button"} href="/staff" aria-current={tomorrow ? undefined : "page"}>
          Today
        </Link>
        <Link
          className={tomorrow ? "button" : "button-quiet"}
          href="/staff?day=tomorrow"
          aria-current={tomorrow ? "page" : undefined}
        >
          Tomorrow
        </Link>
      </nav>

      <p className="card font-semibold">
        {list.length > 0
          ? `${open.length} to do · ${finished.length} finished`
          : !isDeliveryDay(date, closedDays)
            ? "No deliveries: this is a Sunday or a closed day."
            : tomorrow
              ? "Tomorrow's list is not ready yet. It is made after 8 PM."
              : "Nobody is on today's list yet."}
      </p>
      <StillToMake list={list} />
      {[...open, ...finished].map((delivery) => (
        <DeliveryCard key={delivery.deliveryId} delivery={delivery} tomorrow={tomorrow} />
      ))}
    </>
  );
}

/** Tomorrow's deliveries can only be prepared. */
function DeliveryCard({ delivery: d, tomorrow }: { delivery: Delivery; tomorrow: boolean }) {
  const next = (steps[d.status] ?? []).filter((step) => !tomorrow || step === "prepared");
  return (
    <section className="card flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{d.customerName}</h2>
          <p className={`text-lg font-semibold ${d.itemName ? "" : "text-crimson"}`}>{d.itemName ?? NO_DRINK}</p>
          <p className="text-sm text-neutral-600">{d.planName}</p>
        </div>
        <DeliveryBadge status={d.status} />
      </div>
      {d.drinkNote && <p className="text-sm">{d.drinkNote}</p>}
      <p>{d.address || "No address saved"}</p>
      {(d.reasonCode || d.note) && (
        <p className="text-sm">
          {[d.reasonCode && (deliveryReasons[d.reasonCode] ?? d.reasonCode), d.note].filter(Boolean).join(": ")}
        </p>
      )}
      {d.status in steps && (
        <a className="button-quiet" href={`tel:${d.mobile}`}>
          Call {d.mobile}
        </a>
      )}

      {/* The form stays after the last step, so that its answer can still be read. */}
      <ActionForm action={move.bind(null, d.deliveryId)} className="flex flex-col gap-3">
        {next.map((step) => (
          <button key={step} className={`${step === "delivered" ? "button" : "button-quiet"} min-h-14 text-lg`} name="to" value={step}>
            {deliveryLabel(step)}
          </button>
        ))}
      </ActionForm>

      {d.status in steps && !tomorrow && (
        <details>
          <summary className="cursor-pointer py-3 font-semibold">Something went wrong</summary>
          <ActionForm action={report.bind(null, d.deliveryId)} className="flex flex-col gap-3">
            <label className="field">
              What happened
              <select name="what" defaultValue="" required>
                <option value="" disabled>
                  Choose
                </option>
                <option value="customer_unavailable">Customer was not available (uses a serving)</option>
                <option value="late">Our fault: too late</option>
                <option value="wrong_item">Our fault: wrong item</option>
                <option value="spoiled">Our fault: spoiled</option>
                <option value="other">Our fault: something else</option>
              </select>
            </label>
            <label className="field">
              Note
              <input name="note" maxLength={500} autoComplete="off" />
            </label>
            <button className="button-quiet">Save</button>
          </ActionForm>
        </details>
      )}
    </section>
  );
}
