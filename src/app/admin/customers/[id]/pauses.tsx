import { ActionForm } from "@/app/form";
import { addDays } from "@/lib/schedule/calendar";
import type { getPauses } from "@/lib/subscriptions/pauses";
import { formatDay } from "../../labels";
import { changePause, pause, removePause } from "../actions";

/** The pauses of one running subscription. The database checks the 8 PM rule when something is saved. */
export function Pauses({
  subscriptionId,
  pauses,
  endDate,
  today,
}: {
  subscriptionId: string;
  pauses: Awaited<ReturnType<typeof getPauses>>;
  endDate: string | null;
  today: string;
}) {
  const tomorrow = addDays(today, 1);
  const current = pauses.filter((p) => p.returnDate === null || p.returnDate > today);
  return (
    <div className="flex flex-col gap-3 border-t border-neutral-200 pt-3">
      <p>
        <span className="text-sm text-neutral-600">Last delivery expected: </span>
        <span className="font-semibold">{endDate ? formatDay(endDate) : "not known yet"}</span>
      </p>

      {current.map((p) => (
        <div key={p.id} className="flex flex-col gap-2 rounded-md border border-neutral-300 p-3">
          <p className="font-semibold">
            {p.startDate > today ? "Will pause from " : "Paused since "}
            {formatDay(p.startDate)}
            {p.returnDate ? `, deliveries again from ${formatDay(p.returnDate)}` : ", until they choose to restart"}
          </p>
          <ActionForm action={changePause.bind(null, p.id)} className="flex flex-wrap items-end gap-3">
            <label className="field">
              Deliveries again from
              <input name="returnDate" type="date" min={tomorrow} defaultValue={p.returnDate ?? ""} />
            </label>
            <button className="button-quiet">Save</button>
          </ActionForm>
          {p.startDate > today && (
            <ActionForm action={removePause.bind(null, p.id)}>
              <button className="button-quiet">Cancel this pause</button>
            </ActionForm>
          )}
        </div>
      ))}

      <details>
        <summary className="cursor-pointer py-2 font-semibold">Pause deliveries</summary>
        <ActionForm action={pause.bind(null, subscriptionId)} className="flex flex-col gap-3">
          <label className="field">
            First day without a delivery
            <input name="startDate" type="date" min={tomorrow} required />
          </label>
          <label className="field">
            Deliveries again from
            <input name="returnDate" type="date" min={addDays(tomorrow, 1)} />
            <span className="text-sm font-normal text-neutral-600">
              Leave empty to pause until they choose to restart.
            </span>
          </label>
          <label className="field">
            Reason, if you want to note one
            <input name="reason" maxLength={200} autoComplete="off" />
          </label>
          <button className="button">Pause</button>
          <p className="text-sm text-neutral-600">
            A day can be paused until orders for it close the evening before. After that, skip the delivery on the
            Deliveries page.
          </p>
        </ActionForm>
      </details>
    </div>
  );
}
