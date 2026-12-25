import { stillToMake, type CoveredItem } from "@/lib/drinks/choices";

export const NO_DRINK = "Drink not chosen";

/** The kitchen total above a delivery list. */
export function StillToMake({ list }: { list: Parameters<typeof stillToMake>[0] }) {
  const drinks = stillToMake(list);
  if (drinks.length === 0) return null;
  return (
    <section className="card">
      <h2 className="font-semibold">Still to make</h2>
      <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1">
        {drinks.map(({ name, count }) => (
          <li key={name ?? ""} className={name ? "" : "font-semibold text-crimson"}>
            {name ?? NO_DRINK}: <span className="font-semibold">{count}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The drinks a plan covers, by menu category. `empty` is what no choice means. */
export function DrinkSelect({
  name,
  items,
  chosen,
  empty,
  required,
}: {
  name: string;
  items: CoveredItem[];
  chosen?: string | null;
  empty: string;
  required?: boolean;
}) {
  const categories = [...new Set(items.map((item) => item.category))];
  return (
    <select name={name} defaultValue={chosen ?? ""} required={required}>
      {!chosen && <option value="">{empty}</option>}
      {categories.map((category) => (
        <optgroup key={category} label={category}>
          {items
            .filter((item) => item.category === category)
            .map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}
