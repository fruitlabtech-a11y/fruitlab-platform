import { ActionForm } from "@/app/form";
import { listOutlets } from "@/lib/admin/queries";
import { requireOwner } from "@/lib/auth/session";
import { listStaff } from "@/lib/auth/staff";
import { add, changePassword, switchStaff } from "./actions";

export default async function StaffPage() {
  const { db } = await requireOwner();
  const [staff, outlets] = await Promise.all([listStaff(db), listOutlets(db)]);
  return (
    <>
      <h1 className="text-2xl font-bold">Staff</h1>
      {staff.length === 0 && <p className="card">There are no staff yet.</p>}
      {staff.map((person) => (
        <section key={person.id} className="card flex flex-col gap-3">
          <div>
            <h2 className="text-lg font-semibold">
              {person.name}
              {!person.active && <span className="font-normal text-neutral-600"> · switched off</span>}
            </h2>
            <p className="text-sm text-neutral-600">
              {person.outlet} · {person.email}
            </p>
          </div>
          <ActionForm
            action={switchStaff.bind(null, person.id, !person.active)}
            className="flex flex-wrap items-center gap-3"
          >
            <button className="button-quiet">{person.active ? "Switch off" : "Switch on again"}</button>
          </ActionForm>
          <details>
            <summary className="cursor-pointer py-2 text-sm font-semibold">Set a new password</summary>
            <ActionForm action={changePassword.bind(null, person.id)} className="flex flex-col gap-3">
              <PasswordField />
              <button className="button-quiet">Save password</button>
            </ActionForm>
          </details>
        </section>
      ))}

      <ActionForm action={add} className="card flex flex-col gap-4">
        <h2 className="text-lg font-semibold">Add a staff member</h2>
        <p className="text-sm text-neutral-600">
          Give each person their own login. They see only the deliveries of their outlet, for today and tomorrow.
        </p>
        <label className="field">
          Name
          <input name="fullName" maxLength={100} autoComplete="off" required />
        </label>
        <label className="field">
          Email
          <input name="email" type="email" maxLength={254} autoComplete="off" required />
        </label>
        <label className="field">
          Outlet
          <select name="outletId" defaultValue="" required>
            <option value="" disabled>
              Choose an outlet
            </option>
            {outlets.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        <PasswordField />
        <button className="button">Add staff member</button>
      </ActionForm>
    </>
  );
}

function PasswordField() {
  return (
    <label className="field">
      Password
      <input name="password" type="password" minLength={10} maxLength={72} autoComplete="new-password" required />
      <span className="text-sm font-normal text-neutral-600">At least 10 characters. Tell it to them in person.</span>
    </label>
  );
}
