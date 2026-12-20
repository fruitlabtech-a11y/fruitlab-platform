import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/app/form";
import { getCustomer } from "@/lib/admin/queries";
import { requireOwner } from "@/lib/auth/session";
import { getServerEnv } from "@/lib/env";
import { formatPaise } from "@/lib/money";
import { indianDate } from "@/lib/pricing/price";
import { getExpectedEndDate } from "@/lib/schedule/schedule";
import { getPauses } from "@/lib/subscriptions/pauses";
import { pretendPayment } from "../../actions";
import { PaymentBadge, SubscriptionBadge, formatDay, problemText } from "../../labels";
import { Pauses } from "./pauses";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await requireOwner();
  const id = z.uuid().safeParse((await params).id);
  const customer = id.success ? await getCustomer(db, id.data) : null;
  if (!customer) notFound();
  const pretend = getServerEnv().PAYMENTS_MODE === "fake";
  const today = indianDate(new Date());
  const running = new Map(
    await Promise.all(
      customer.subscriptions
        .filter((s) => s.status === "active")
        .map(async ({ id }) => {
          const [pauses, endDate] = await Promise.all([getPauses(db, id), getExpectedEndDate(db, id)]);
          return [id, { pauses, endDate }] as const;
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
        <section key={s.id} className="card flex flex-col gap-3">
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
          <div>
            <PaymentBadge state={s.payment} />
          </div>
          {s.problem && <p className="font-medium text-crimson">{problemText(s.problem)}</p>}
          {running.has(s.id) && <Pauses subscriptionId={s.id} today={today} {...running.get(s.id)!} />}
          {/* The form stays after paying, so that its answer can still be read. */}
          {pretend && s.payment !== "lapsed" && s.payment !== "refunded" && (
            <ActionForm action={pretendPayment.bind(null, s.id)} className="flex flex-wrap items-center gap-3">
              {(s.payment === "waiting" || s.payment === "failed") && (
                <>
                  <span className="text-sm text-neutral-600">Pretend payment:</span>
                  <button className="button" name="result" value="paid">
                    Paid
                  </button>
                  <button className="button-quiet" name="result" value="failed">
                    Failed
                  </button>
                </>
              )}
            </ActionForm>
          )}
        </section>
      ))}
    </>
  );
}

function Fact({ name, value }: { name: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-neutral-600">{name}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}
