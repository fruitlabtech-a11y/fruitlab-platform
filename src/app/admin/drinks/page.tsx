import Link from "next/link";
import { NO_DRINK } from "@/app/drinks";
import { listOutlets } from "@/lib/admin/queries";
import { requireOwner } from "@/lib/auth/session";
import { currentMondays, getDrinkWeek, weekState, type DrinkWeek } from "@/lib/drinks/choices";
import { indianDate } from "@/lib/pricing/price";
import { closesText, formatDay } from "../labels";

const groups = [
  ["needed", "You need to choose"],
  ["repeats", "Same as last time, unless they choose"],
  ["chosen", "Chosen"],
  ["none", "No deliveries to choose for"],
] as const;

export default async function DrinksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { db } = await requireOwner();
  const [query, outlets] = await Promise.all([searchParams, listOutlets(db)]);
  const outlet = outlets.find((o) => o.id === query.outlet) ?? outlets[0];
  if (!outlet) return <p className="card">There are no outlets yet.</p>;
  const mondays = currentMondays(indianDate(new Date()));
  const weeks = await Promise.all(mondays.map((monday) => getDrinkWeek(db, { outletId: outlet.id }, monday)));
  const shown = query.week === "this" ? 0 : 1;
  const week = weeks[shown] ?? [];

  return (
    <>
      <h1 className="text-2xl font-bold">Drinks</h1>
      <nav className="flex flex-wrap gap-3">
        {outlets.map((o) => (
          <Link
            key={o.id}
            className={o.id === outlet.id ? "button" : "button-quiet"}
            aria-current={o.id === outlet.id ? "page" : undefined}
            href={`/admin/drinks?outlet=${o.id}&week=${shown === 0 ? "this" : "next"}`}
          >
            {o.name}
          </Link>
        ))}
      </nav>
      <nav className="grid grid-cols-2 gap-3">
        {["This week", "Next week"].map((title, i) => {
          const needed = (weeks[i] ?? []).filter((w) => weekState(w) === "needed").length;
          return (
            <Link
              key={title}
              className={i === shown ? "button" : "button-quiet"}
              aria-current={i === shown ? "page" : undefined}
              href={`/admin/drinks?outlet=${outlet.id}&week=${i === 0 ? "this" : "next"}`}
            >
              {title}
              {needed > 0 && ` · ${needed} to choose`}
            </Link>
          );
        })}
      </nav>
      <p className="card">
        <span className="font-semibold">
          {outlet.name}, week of {formatDay(mondays[shown] ?? mondays[0])}.
        </span>{" "}
        {week[0] ? closesText(week[0].closes_at) : "Nobody has a running subscription here."}
      </p>

      {groups.map(([state, title]) => {
        const rows = week.filter((w) => weekState(w) === state);
        return (
          rows.length > 0 && (
            <section key={state} className="card flex flex-col gap-4">
              <h2 className="text-lg font-semibold">
                {title}: {rows.length}
              </h2>
              {rows.map((row) => (
                <Row key={row.subscription_id} row={row} />
              ))}
            </section>
          )
        );
      })}
    </>
  );
}

function Row({ row }: { row: DrinkWeek }) {
  return (
    <div className="border-t border-neutral-200 pt-3">
      <Link
        className="font-semibold underline underline-offset-4"
        href={`/admin/customers/${row.customer_id}#subscription-${row.subscription_id}`}
      >
        {row.customer}
      </Link>
      <span className="text-sm text-neutral-600"> · {row.plan}</span>
      <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 text-sm sm:grid-cols-3">
        {row.days.map((d) => (
          <div key={d.date}>
            <dt className="inline text-neutral-600">{formatDay(d.date).slice(0, 3)}: </dt>
            <dd className={`inline ${d.state !== "off" && !d.item ? "font-semibold text-crimson" : ""}`}>
              {d.state === "off" ? "–" : (d.item ?? NO_DRINK)}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
