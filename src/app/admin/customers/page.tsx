import Link from "next/link";
import { LIST_LIMIT, listCustomers } from "@/lib/admin/queries";
import { requireOwner } from "@/lib/auth/session";
import { CustomerList } from "./customer-list";

export default async function CustomersPage() {
  const { db } = await requireOwner();
  const customers = await listCustomers(db);
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Customers</h1>
        <Link className="button" href="/admin/customers/new">
          Add customer
        </Link>
      </div>
      <CustomerList customers={customers} />
      {customers.length === LIST_LIMIT && <p>Only the first {LIST_LIMIT} customers are shown.</p>}
    </>
  );
}
