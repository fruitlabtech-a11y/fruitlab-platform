import Link from "next/link";
import { LIST_LIMIT, listPayments } from "@/lib/admin/queries";
import { requireOwner } from "@/lib/auth/session";
import { formatPaise } from "@/lib/money";
import { PaymentBadge, formatTime, problemText } from "../labels";

export default async function PaymentsPage() {
  const { db } = await requireOwner();
  const payments = await listPayments(db);
  return (
    <>
      <h1 className="text-2xl font-bold">Payments</h1>
      <section className="card">
        {payments.length === 0 && <p>There are no payments yet.</p>}
        <ul className="divide-y divide-neutral-200">
          {payments.map((p) => (
            <li key={p.id}>
              <Link
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 hover:bg-neutral-50"
                href={`/admin/customers/${p.customerId}`}
              >
                <span>
                  <span className="block font-semibold">{p.customer}</span>
                  <span className="text-sm text-neutral-600">
                    {p.plan} · {formatTime(p.when)}
                  </span>
                  {p.problem && <span className="block text-sm font-medium text-crimson">{problemText(p.problem)}</span>}
                </span>
                <span className="flex items-center gap-3">
                  <PaymentBadge state={p.state} />
                  <span className="font-semibold">{formatPaise(p.amountPaise)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {payments.length === LIST_LIMIT && <p>Only the latest {LIST_LIMIT} payments are shown.</p>}
    </>
  );
}
