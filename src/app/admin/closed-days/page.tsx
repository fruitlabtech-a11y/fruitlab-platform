import { ActionForm } from "@/app/form";
import { listClosedDays, listOutlets } from "@/lib/admin/queries";
import { requireOwner } from "@/lib/auth/session";
import { indianDate } from "@/lib/pricing/price";
import { formatDay } from "../labels";
import { close, reopen } from "./actions";

export default async function ClosedDaysPage() {
  const { db } = await requireOwner();
  const today = indianDate(new Date());
  const [outlets, days] = await Promise.all([listOutlets(db), listClosedDays(db, today)]);
  return (
    <>
      <h1 className="text-2xl font-bold">Closed days</h1>
      <ActionForm action={close} className="card flex flex-col gap-4">
        <h2 className="text-lg font-semibold">Close a day</h2>
        <label className="field">
          Day
          <input name="date" type="date" min={today} required />
        </label>
        <label className="field">
          Outlet
          <select name="outlet" defaultValue="" required>
            <option value="" disabled>
              Choose
            </option>
            <option value="all">All outlets</option>
            {outlets.map((outlet) => (
              <option key={outlet.id} value={outlet.id}>
                {outlet.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Reason
          <input name="reason" maxLength={200} autoComplete="off" required />
        </label>
        <button className="button">Close this day</button>
        <p className="text-sm text-neutral-600">
          Deliveries that have not left yet are skipped and use no serving. Sundays are always closed.
        </p>
      </ActionForm>

      {days.length === 0 && <p className="card">No closed days from today on, except Sundays.</p>}
      {days.map((day) => (
        <section key={day.id} className="card flex flex-col gap-3">
          <div>
            <h2 className="font-semibold">
              {formatDay(day.date)} · {day.outlet}
            </h2>
            <p>{day.reason}</p>
          </div>
          <ActionForm action={reopen.bind(null, day.outletId, day.date)} className="flex flex-wrap items-center gap-3">
            <button className="button-quiet">Reopen</button>
            <span className="text-sm text-neutral-600">
              Skipped deliveries go back on the list, except for people who have paused or have no servings left.
            </span>
          </ActionForm>
        </section>
      ))}
    </>
  );
}
