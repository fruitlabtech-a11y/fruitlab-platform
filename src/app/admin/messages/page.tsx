import Link from "next/link";
import { LIST_LIMIT, listMessages } from "@/lib/admin/queries";
import { requireOwner } from "@/lib/auth/session";
import { formatTime } from "../labels";

export default async function MessagesPage() {
  const { db } = await requireOwner();
  const messages = await listMessages(db);
  return (
    <>
      <h1 className="text-2xl font-bold">Messages</h1>
      <p>This is practice. The list shows what customers would get on WhatsApp or SMS. Nothing is sent to anyone.</p>
      <section className="card">
        <h2 className="text-lg font-semibold">Latest messages</h2>
        {messages.length === 0 && (
          <p>There are no messages yet. One appears here when a payment is received or a delivery is marked.</p>
        )}
        <ul className="divide-y divide-neutral-200">
          {messages.map((m) => (
            <li key={m.id} className="flex flex-col gap-1 py-3">
              <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <Link className="py-1 font-semibold underline-offset-4 hover:underline" href={`/admin/customers/${m.customerId}`}>
                  {m.customer}
                </Link>
                <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-900">
                  Practice: not sent
                </span>
              </span>
              <span>{m.text}</span>
              <span className="text-sm text-neutral-600">{formatTime(m.when)}</span>
            </li>
          ))}
        </ul>
      </section>
      {messages.length === LIST_LIMIT && <p>Only the latest {LIST_LIMIT} messages are shown.</p>}
    </>
  );
}
