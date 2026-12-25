import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm, MenuForm } from "@/app/form";
import { getCustomer } from "@/lib/admin/queries";
import { getCustomerLogin } from "@/lib/auth/customer-login";
import { requireOwner } from "@/lib/auth/session";
import { currentMondays, getCoveredItems, getDrinkWeek } from "@/lib/drinks/choices";
import { getServerEnv } from "@/lib/env";
import { formatPaise } from "@/lib/money";
import { indianDate } from "@/lib/pricing/price";
import { getExpectedEndDate } from "@/lib/schedule/schedule";
import { getPauses } from "@/lib/subscriptions/pauses";
import { pretendPayment } from "../../actions";
import { Fact, PaymentBadge, SubscriptionBadge, formatDay, problemText } from "../../labels";
import { outletPayment } from "../../payments/actions";
import { Drinks } from "./drinks";
import { CustomerLogin } from "./login";
import { Pauses } from "./pauses";

const canPay = (payment: string) => payment === "waiting" || payment === "failed";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await requireOwner();
  const id = z.uuid().safeParse((await params).id);
  const customer = id.success ? await getCustomer(db, id.data) : null;
  if (!customer) notFound();
  const pretend = getServerEnv().PAYMENTS_MODE === "fake";
  const today = indianDate(new Date());
  const loginEmail = await getCustomerLogin(db, customer.id);
  const running = new Map(
    await Promise.all(
      customer.subscriptions
        .filter((s) => s.status === "active")
        .map(async ({ id }) => {
          const [pauses, endDate, covered, ...weeks] = await Promise.all([
            getPauses(db, id),
            getExpectedEndDate(db, id),
            getCoveredItems(db),
            ...currentMondays(today).map((monday) => getDrinkWeek(db, { subscriptionId: id }, monday)),
          ]);
          const [week] = weeks.flat();
          const items = (week && covered.get(week.plan_id)) ?? [];
          return [id, { pause: { pauses, endDate }, drinks: { weeks: weeks.flat(), items } }] as const;
        }),
    ),
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{customer.name}</h1>
          <p className="text-neutral-900">
            {customer.mobile} · {customer.outlet}
            {customer.status !== "active" && ` · ${customer.status}`}
          </p>
        </div>
        {customer.status === "active" && (
          <Link className="button" href={`/admin/customers/${customer.id}/subscribe`}>
            New subscription
          </Link>
        )}
      </div>

      {customer.subscriptions.length === 0 && <p className="card">No subscriptions yet.</p>}
      {customer.subscriptions.map((s) => (
        <section key={s.id} id={`subscription-${s.id}`} className="card flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">{s.plan}</h2>
            <SubscriptionBadge status={s.status} />
          </div>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Fact name="Servings left" value={s.status === "pending_payment" ? "–" : `${s.left} of ${s.servings}`} />
            <Fact name="Starts" value={formatDay(s.startDate)} />
            <Fact name="Price" value={formatPaise(s.pricePaise)} />
            <Fact name="Discount" value={s.discountPaise ? formatPaise(s.discountPaise) : "None"} />
          </dl>
          <div className="flex flex-wrap items-center gap-3">
            <PaymentBadge state={s.payment} />
            {s.paymentId && !canPay(s.payment) && s.payment !== "lapsed" && (
              <Link className="underline underline-offset-4" href={`/admin/payments/${s.paymentId}`}>
                Payment and refund
              </Link>
            )}
          </div>
          {s.problem && <p className="font-medium text-crimson">{problemText(s.problem)}</p>}
          {running.has(s.id) && <Drinks {...running.get(s.id)!.drinks} />}
          {running.has(s.id) && <Pauses subscriptionId={s.id} today={today} {...running.get(s.id)!.pause} />}
          {/* These forms stay after paying, so that their answer can still be read. */}
          {s.payment !== "lapsed" && s.payment !== "refunded" && (
            <MenuForm action={outletPayment.bind(null, s.id)} title="Paid at the outlet">
              {canPay(s.payment) && (
                <>
                    <p>Record this only when you have all of {formatPaise(s.pricePaise)}. The subscription starts at once.</p>
                    <label className="field">
                      Paid with
                      <select name="method" defaultValue="" required>
                        <option value="" disabled>
                          Choose cash or UPI
                        </option>
                        <option value="cash">Cash</option>
                        <option value="upi">UPI</option>
                      </select>
                    </label>
                    <label className="field">
                      UPI reference number
                      <input name="reference" inputMode="numeric" autoComplete="off" />
                      <span className="text-sm font-normal text-neutral-600">
                        The 12 digits in your UPI app. Leave empty for cash. Check that the money has reached your account.
                      </span>
                    </label>
                    <button className="button">Record {formatPaise(s.pricePaise)}</button>
                </>
              )}
            </MenuForm>
          )}
          {pretend && s.payment !== "lapsed" && s.payment !== "refunded" && (
            <ActionForm action={pretendPayment.bind(null, s.id)} className="flex flex-wrap items-center gap-3">
              {canPay(s.payment) && (
                <>
                  <span className="text-sm text-neutral-600">Pretend payment:</span>
                  <button className="button" name="result" value="paid">
                    Paid
                  </button>
                  <button className="button-quiet" name="result" value="failed">
                    Failed
                  </button>
                  <button className="button-quiet" name="result" value="wrong_amount">
                    Wrong amount
                  </button>
                </>
              )}
              {s.payment === "paid" && !s.problem && (
                <>
                  <span className="text-sm text-neutral-600">Pretend payment:</span>
                  <button className="button-quiet" name="result" value="paid_again">
                    Paid twice
                  </button>
                </>
              )}
            </ActionForm>
          )}
        </section>
      ))}
      {(customer.status === "active" || loginEmail) && <CustomerLogin customerId={customer.id} email={loginEmail} />}
    </>
  );
}
