import { MenuForm } from "@/app/form";
import { DrinkSelect, NO_DRINK } from "@/app/drinks";
import type { CoveredItem, DrinkWeek } from "@/lib/drinks/choices";
import { closesText, deliveryLabel, formatDay } from "../../labels";
import { chooseWeek } from "../actions";
import { SameDrink } from "./same-drink";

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

function dayText(d: DrinkWeek["days"][number]) {
  if (d.state === "off") return "No delivery";
  const status = d.status && deliveryLabel(d.status);
  return [d.item ?? NO_DRINK, status || (d.state === "repeat" && "same as last time")].filter(Boolean).join(" · ");
}

function Week({ week, items, title }: { week: DrinkWeek; items: CoveredItem[]; title: string }) {
  const open = week.days.filter((d) => d.can_change).length;
  const missing = week.days.filter((d) => d.state === "missing").length;
  return (
    <section className="group flex flex-col gap-1">
      <h3 className="font-semibold">
        {title}
        {missing > 0 && <span className="text-crimson"> · {missing} to choose</span>}
      </h3>
      {/* While the menu is open, the menu shows the days. */}
      <ul className="grid gap-x-3 gap-y-1 group-has-[details[open]]:hidden sm:grid-cols-2">
        {week.days.map((d) => (
          <li key={d.date}>
            <span className="text-sm text-neutral-600">{formatDay(d.date)}: </span>
            <span className={d.state === "missing" ? "text-crimson" : ""}>{dayText(d)}</span>
          </li>
        ))}
      </ul>
      <MenuForm
        action={chooseWeek.bind(null, week.subscription_id)}
        title={missing > 0 ? "Choose the drinks" : "Change the drinks"}
        titleClass="py-2 text-sm font-semibold"
      >
        {open > 0 && (
          <>
            <p className="text-sm text-neutral-600">
              {closesText(week.closes_at)} After that you can fill only the days without a drink.
            </p>
            {open > 1 && (
              <SameDrink>
                <DrinkSelect name="every-day" items={items} empty="Choose a drink to fill every day" />
              </SameDrink>
            )}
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
                    <p className="text-neutral-700">{dayText(d)}</p>
                  </div>
                ),
              )}
            </div>
            <button className="button">Save drinks</button>
          </>
        )}
      </MenuForm>
    </section>
  );
}
