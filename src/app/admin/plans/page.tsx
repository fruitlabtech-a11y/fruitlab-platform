import Link from "next/link";
import { ActionForm } from "@/app/form";
import { listGroups } from "@/lib/admin/queries";
import { requireOwner } from "@/lib/auth/session";
import { formatPaise } from "@/lib/money";
import { addGroup } from "./actions";

export default async function PlansPage() {
  const { db } = await requireOwner();
  const groups = await listGroups(db);
  return (
    <>
      <h1 className="text-2xl font-bold">Plans and prices</h1>
      {groups.map((group) => (
        <section key={group.id} className="card flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">
              {group.name}
              {!group.onSale && <span className="font-normal text-neutral-600"> · not on sale</span>}
            </h2>
            <Link className="button-quiet" href={`/admin/plans/${group.id}`}>
              Change
            </Link>
          </div>
          {group.plans.length === 0 && <p className="text-neutral-600">No plans yet.</p>}
          <ul className="flex flex-col gap-2">
            {group.plans.map((plan) => (
              <li key={plan.id} className="flex justify-between gap-4">
                <span>
                  {plan.name}
                  <span className="text-sm text-neutral-600">
                    {" "}
                    · {plan.servings} servings{!plan.onSale && " · not on sale"}
                  </span>
                </span>
                <span className="font-semibold">{plan.current === null ? "No price" : formatPaise(plan.current)}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <ActionForm action={addGroup} className="card flex flex-col gap-4">
        <h2 className="text-lg font-semibold">New subscription group</h2>
        <label className="field">
          Name
          <input name="name" maxLength={80} placeholder="Detox" autoComplete="off" required />
        </label>
        <button className="button">Create group</button>
        <p className="text-sm text-neutral-600">Next you choose its menu items and add its plans and prices.</p>
      </ActionForm>
    </>
  );
}
