import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/app/form";
import { getPayment } from "@/lib/admin/queries";
import { requireOwner } from "@/lib/auth/session";
import { formatPaise } from "@/lib/money";
import { Fact, PaymentBadge, formatTime, methodText, problemText } from "../../labels";
import { acceptPayment, moneyReturned, refundPayment, sortedOut } from "../actions";

export default async function PaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await requireOwner();
  const id = z.uuid().safeParse((await params).id);
  const payment = id.success ? await getPayment(db, id.data) : null;
  if (!payment) notFound();
  const flagged = payment.state === "being_checked";
  const received = formatPaise(payment.receivedPaise ?? 0);

  return (
    <>
      <div>
        <Link className="underline underline-offset-4" href="/admin/payments">
          Back to payments
        </Link>
        <h1 className="text-2xl font-bold">{payment.customer}</h1>
        <p>
          {payment.plan} ·{" "}
          <Link className="underline underline-offset-4" href={`/admin/customers/${payment.customerId}`}>
            Open customer
          </Link>
        </p>
      </div>

      <section className="card flex flex-col gap-3">
        <div>
          <PaymentBadge state={payment.state} />
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Fact name="Amount due" value={formatPaise(payment.duePaise)} />
          <Fact name="Amount received" value={payment.receivedPaise === null ? "Nothing yet" : received} />
          <Fact name="Paid with" value={payment.method ? methodText(payment.method, payment.atOutlet) : "–"} />
          {payment.upiReference && <Fact name="UPI reference number" value={payment.upiReference} />}
          <Fact
            name={payment.paidAt ? "Received" : "Ordered"}
            value={formatTime(payment.paidAt ?? payment.orderedAt)}
          />
        </dl>
        {payment.problem && <p className="font-medium text-crimson">{problemText(payment.problem)}</p>}
        {payment.refund && (
          <p>
            <span className="text-sm text-neutral-600">Reason for the refund: </span>
            {payment.refund.reason}
          </p>
        )}
      </section>

      {flagged && (
        <ActionForm action={acceptPayment.bind(null, payment.id)} className="card flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Accept {received}</h2>
          <p>The subscription starts with all its servings, for the amount that was received.</p>
          <label className="field">
            Why you accept it
            <input name="reason" maxLength={500} autoComplete="off" required />
          </label>
          <button className="button">Accept and start</button>
        </ActionForm>
      )}

      {payment.problem === "paid_twice" && !flagged && (
        <ActionForm action={sortedOut.bind(null, payment.id)} className="card flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Sort out the second payment</h2>
          <p>
            Return the second payment in the payment company&apos;s own dashboard first. This button only records that you
            did. A refund on this page returns the first payment, not the second.
          </p>
          <label className="field">
            What you did
            <input name="reason" maxLength={500} autoComplete="off" required />
          </label>
          <button className="button">Mark as sorted out</button>
        </ActionForm>
      )}

      {payment.state === "refund_open" &&
        payment.refund &&
        (payment.atOutlet ? (
          <ActionForm action={moneyReturned.bind(null, payment.id)} className="card flex flex-col gap-3">
            <h2 className="text-lg font-semibold">Return {formatPaise(payment.refund.amountPaise)} to the customer</h2>
            <p>This was paid at the outlet, so the app cannot send it back. Press the button after you returned it.</p>
            <button className="button">I have returned the money</button>
          </ActionForm>
        ) : (
          <ActionForm action={refundPayment.bind(null, payment.id)} className="card flex flex-col gap-3">
            <h2 className="text-lg font-semibold">The refund is not finished</h2>
            <p>The payment company has not confirmed it. Trying again cannot pay the money back twice.</p>
            <input type="hidden" name="reason" value={payment.refund.reason} />
            <input type="hidden" name="confirm" value="on" />
            <button className="button">Try the refund again</button>
          </ActionForm>
        ))}

      {(flagged || (payment.state === "paid" && ["active", "cancelled"].includes(payment.subscriptionStatus))) && (
        <details className="card">
          <summary className="cursor-pointer font-semibold">Refund {received}</summary>
          <ActionForm action={refundPayment.bind(null, payment.id)} className="mt-3 flex flex-col gap-3">
            <p>
              {flagged
                ? "The full amount goes back and the subscription does not start."
                : "The full amount goes back, also for servings already delivered. The remaining servings and open deliveries are cancelled."}
              {payment.atOutlet && " You return the money yourself."}
            </p>
            <label className="field">
              Reason
              <input name="reason" maxLength={500} autoComplete="off" required />
            </label>
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" name="confirm" required />I understand that this cannot be undone
            </label>
            <button className="button">Refund {received}</button>
          </ActionForm>
        </details>
      )}
      {payment.state === "paid" && !["active", "cancelled"].includes(payment.subscriptionStatus) && (
        <p>This subscription has finished, so it cannot be refunded here.</p>
      )}
    </>
  );
}
