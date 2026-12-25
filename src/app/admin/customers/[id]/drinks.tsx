import { ActionForm } from "@/app/form";
import { DrinkSelect, NO_DRINK } from "@/app/drinks";
import type { CoveredItem, DrinkWeek } from "@/lib/drinks/choices";
import { closesText, deliveryLabel, formatDay } from "../../labels";
import { chooseWeek } from "../actions";

/** This week and next week of one running subscription. The database checks the closing time when saving. */
export function Drinks({ weeks, items }: { weeks: DrinkWeek[]; items: CoveredItem[] }) {
  return (
    <div className="flex flex-col gap-2 border-t border-neutral-200 pt-3">
      {weeks.map((week, i) => (
        <Week key={week.days[0]?.date} week={week} items={items} title={i === 0 ? "Drinks this week" : "Drinks next week"} />
      ))}
    </div>
  );
}

function Week({ week, items, title }: { week: DrinkWeek; items: CoveredItem[]; title: string }) {
  const open = week.days.some((d) => d.can_change);
  const missing = week.days.filter((d) => d.state === "missing").length;
  return (
    <details>
      <summary className="cursor-pointer py-2 font-semibold">
        {title}
        {missing > 0 && <span className="text-crimson"> · {missing} to choose</span>}
      </summary>
      <ActionForm action={chooseWeek.bind(null, week.subscription_id)} className="flex flex-col gap-3">
        <p className="text-sm text-neutral-600">
          {closesText(week.closes_at)} After that you can fill only the days without a drink.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {week.days.map((d) =>
            d.can_change ? (
              <label key={d.date} className="field">
                {formatDay(d.date)}
                <DrinkSelect
                  name={d.date}
                  items={items}
                  chosen={d.state === "chosen" ? d.item_id : null}
                  empty={d.state === "repeat" ? `Same as last time: ${d.item}` : "Choose a drink"}
                />
              </label>
            ) : (
              <div key={d.date}>
                <p className="font-semibold">{formatDay(d.date)}</p>
                <p className="text-neutral-700">
                  {d.state === "off"
                    ? "No delivery"
                    : [d.item ?? NO_DRINK, d.status && deliveryLabel(d.status)].filter(Boolean).join(" · ")}
                </p>
              </div>
            ),
          )}
        </div>
        {open && <button className="button">Save drinks</button>}
      </ActionForm>
    </details>
  );
}
