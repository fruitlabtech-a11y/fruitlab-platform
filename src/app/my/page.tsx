import { requireCustomer } from "@/lib/auth/session";
import { OWN_DELIVERIES, getOwnSubscriptions } from "@/lib/customers/own";
import { indianDate } from "@/lib/pricing/price";
import { Fact, SubscriptionBadge, formatDay } from "../admin/labels";

type Subscription = Awaited<ReturnType<typeof getOwnSubscriptions>>[number];

/** The customer's own page. It only shows; nothing can be changed here. */
export default async function MyPage() {
  const { mine, db, customer } = await requireCustomer();
  const subscriptions = await getOwnSubscriptions(mine, db, customer.id);
  const today = indianDate(new Date());
  const shown = subscriptions.reduce((n, s) => n + s.deliveries.length, 0);
  return (
    <>
      <h1 className="text-2xl font-bold">{customer.name}</h1>
      {subscriptions.length === 0 && <p className="card">You have no subscription yet.</p>}
      {subscriptions.map((s) => (
        <section key={s.id} className="card flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">{s.plan}</h2>
            <SubscriptionBadge status={s.status} />
          </div>
          <p>
            <span className="text-3xl font-bold">{s.left}</span> of {s.servings} servings left
          </p>
          <dl className="grid grid-cols-2 gap-3">
            <Fact name={s.startDate > today ? "Starts" : "Started"} value={formatDay(s.startDate)} />
            {s.running && (
              <Fact name="Last delivery expected" value={s.lastDay ? formatDay(s.lastDay) : "Not known yet"} />
            )}
          </dl>
          {s.pauses.map((p) => (
            <p key={p.startDate} className="rounded-md border border-neutral-300 p-3 font-semibold">
              {p.startDate > today ? "Pause from " : "Paused since "}
              {formatDay(p.startDate)}
              {p.returnDate ? `, deliveries again from ${formatDay(p.returnDate)}` : ", until you want to start again"}
            </p>
          ))}
          {s.running ? (
            <div className="border-t border-neutral-200 pt-3">
              <h3 className="font-semibold">Deliveries</h3>
              <Deliveries list={s.deliveries} />
            </div>
          ) : (
            <details className="border-t border-neutral-200 pt-1">
              <summary className="cursor-pointer py-2 font-semibold">Deliveries</summary>
              <Deliveries list={s.deliveries} />
            </details>
          )}
        </section>
      ))}
      {shown === OWN_DELIVERIES && <p>Only your latest {OWN_DELIVERIES} deliveries are shown.</p>}
    </>
  );
}

function Deliveries({ list }: { list: Subscription["deliveries"] }) {
  if (list.length === 0) return <p className="py-2">There are no deliveries yet.</p>;
  return (
    <ul className="divide-y divide-neutral-200">
      {list.map((d) => (
        <li key={d.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3">
          <span>
            <span className="block font-semibold">{formatDay(d.date)}</span>
            {d.drink && <span className="text-sm text-neutral-600">{d.drink}</span>}
          </span>
          <span className="text-right">
            <span className="block font-semibold">{d.title}</span>
            {d.note && <span className="text-sm text-neutral-600">{d.note}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
