import { ActionForm } from "@/app/form";
import { listOutlets } from "@/lib/admin/queries";
import { requireOwner } from "@/lib/auth/session";
import { addCustomer } from "../../actions";

export default async function NewCustomerPage() {
  const { db } = await requireOwner();
  const outlets = await listOutlets(db);
  return (
    <>
      <h1 className="text-2xl font-bold">Add customer</h1>
      <ActionForm action={addCustomer} className="card flex flex-col gap-4">
        <p className="rounded bg-amber-100 p-3 text-sm text-amber-900">
          This is the practice system. Use made-up names and numbers only.
        </p>
        <label className="field">
          Name
          <input name="fullName" maxLength={100} autoComplete="off" required />
        </label>
        <label className="field">
          Mobile number
          <input name="mobile" type="tel" placeholder="90000 00001" autoComplete="off" required />
        </label>
        <label className="field">
          Outlet
          <select name="outletId" defaultValue="" required>
            <option value="" disabled>
              Choose an outlet
            </option>
            {outlets.map((outlet) => (
              <option key={outlet.id} value={outlet.id}>
                {outlet.name}
              </option>
            ))}
          </select>
        </label>
        <button className="button">Save customer</button>
      </ActionForm>
    </>
  );
}
