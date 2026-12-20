import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/app/form";
import { listGroups, listMenuItems } from "@/lib/admin/queries";
import { requireOwner } from "@/lib/auth/session";
import { formatPaise } from "@/lib/money";
import { indianDate } from "@/lib/pricing/price";
import { formatDay } from "../../labels";
import { addPlan, changeOnSale, changePrice, saveItems } from "../actions";

export default async function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await requireOwner();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const [groups, menu] = await Promise.all([listGroups(db), listMenuItems(db)]);
  const group = groups.find((g) => g.id === id.data);
  if (!group) notFound();

  const today = indianDate(new Date());
  const covered = new Set(group.itemIds);
  const categories = [...new Set(menu.map((item) => item.category))].map((name) => ({
    name,
    items: menu.filter((item) => item.category === name),
  }));

  return (
    <>
      <div>
        <Link className="underline underline-offset-4" href="/admin/plans">
          Back to plans and prices
        </Link>
        <h1 className="text-2xl font-bold">{group.name}</h1>
      </div>

      <section className="card flex flex-col gap-2">
        <p>
          {group.onSale
            ? "This group is on sale. Stopping it hides all its plans from new buyers. Running subscriptions carry on."
            : "This group is not on sale. Nobody can buy its plans."}
        </p>
        {covered.size === 0 && (
          <p className="font-medium text-crimson">It has no menu items yet. Choose them at the bottom of this page.</p>
        )}
        <OnSaleButton kind="group" id={group.id} onSale={group.onSale} />
      </section>

      {group.plans.map((plan) => (
        <section key={plan.id} className="card flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">
              {plan.name}
              {!plan.onSale && <span className="font-normal text-neutral-600"> · not on sale</span>}
            </h2>
            <span className="text-lg font-semibold">
              {plan.current === null ? "No price yet" : formatPaise(plan.current)}
            </span>
          </div>
          <p className="text-sm text-neutral-600">
            {plan.servings} servings ·{" "}
            {plan.itemLimitPaise === null ? "any item in the group" : `items up to ${formatPaise(plan.itemLimitPaise)}`}
          </p>
          {plan.upcoming.map((next) => (
            <p key={next.date} className="font-medium">
              {formatPaise(next.pricePaise)} from {formatDay(next.date)}
            </p>
          ))}
          <ActionForm action={changePrice.bind(null, plan.id)} className="flex flex-wrap items-end gap-3">
            <label className="field">
              New price (₹)
              <input name="price" inputMode="decimal" autoComplete="off" required />
            </label>
            <label className="field">
              From
              <input name="startDate" type="date" min={today} defaultValue={today} required />
            </label>
            <button className="button">Save price</button>
          </ActionForm>
          <OnSaleButton kind="plan" id={plan.id} onSale={plan.onSale} />
        </section>
      ))}
      {group.plans.length > 0 && (
        <p className="text-sm text-neutral-900">
          A price from today starts as soon as you save it. People who already bought keep the price they paid.
        </p>
      )}

      <ActionForm action={addPlan.bind(null, group.id)} className="card flex flex-col gap-4">
        <h2 className="text-lg font-semibold">Add a plan</h2>
        <label className="field">
          Name
          <input name="name" maxLength={80} placeholder={`${group.name} Monthly`} autoComplete="off" required />
        </label>
        <label className="field">
          Length
          <select name="duration" defaultValue="" required>
            <option value="" disabled>
              Choose a length
            </option>
            <option value="weekly">Weekly</option>
            <option value="half_monthly">Half monthly</option>
            <option value="monthly">Monthly</option>
          </select>
        </label>
        <label className="field">
          Number of servings
          <input name="servings" type="number" min={1} max={366} required />
        </label>
        <label className="field">
          Price for the whole plan (₹)
          <input name="price" inputMode="decimal" autoComplete="off" required />
        </label>
        <label className="field">
          Highest menu price of an item (₹), if there is a limit
          <input name="itemLimit" inputMode="decimal" autoComplete="off" />
          <span className="text-sm font-normal text-neutral-600">Leave empty to allow every item in the group.</span>
        </label>
        <button className="button">Add plan</button>
        <p className="text-sm text-neutral-600">
          It goes on sale at once. The name, length, servings and limit cannot be changed here later.
        </p>
      </ActionForm>

      <ActionForm action={saveItems.bind(null, group.id)} className="card flex flex-col gap-4">
        <h2 className="text-lg font-semibold">Menu items in this group ({covered.size})</h2>
        {categories.map(({ name, items }) => (
          <details key={name} open={items.some((item) => covered.has(item.id))}>
            <summary className="cursor-pointer py-2 font-semibold">{name}</summary>
            <div className="grid gap-x-4 sm:grid-cols-2">
              {items.map((item) => (
                <label key={item.id} className="flex min-h-11 items-center gap-3">
                  <input type="checkbox" name="item" value={item.id} defaultChecked={covered.has(item.id)} />
                  <span className="grow">
                    {item.name}
                    {!item.active && " (off the menu)"}
                  </span>
                  <span className="text-sm text-neutral-600">{formatPaise(item.price_paise)}</span>
                </label>
              ))}
            </div>
          </details>
        ))}
        <button className="button">Save menu items</button>
      </ActionForm>
    </>
  );
}

function OnSaleButton({ kind, id, onSale }: { kind: "group" | "plan"; id: string; onSale: boolean }) {
  return (
    <ActionForm action={changeOnSale.bind(null, kind, id, !onSale)} className="flex flex-wrap items-center gap-3">
      <button className="button-quiet">
        {onSale ? "Stop selling" : "Sell again"} {kind === "group" ? "this group" : "this plan"}
      </button>
    </ActionForm>
  );
}
