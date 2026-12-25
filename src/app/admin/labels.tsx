// Plain words for what the database stores.

const payments: Record<string, [string, string]> = {
  waiting: ["Waiting for payment", "bg-amber-100 text-amber-900"],
  failed: ["Payment failed, can try again", "bg-red-100 text-red-900"],
  lapsed: ["Order ran out of time", "bg-neutral-200 text-neutral-800"],
  paid: ["Paid", "bg-green-100 text-green-900"],
  being_checked: ["Needs your decision", "bg-orange-200 text-orange-950"],
  refund_open: ["Refund on its way", "bg-amber-100 text-amber-900"],
  refunded: ["Refunded", "bg-neutral-200 text-neutral-800"],
};

const subscriptions: Record<string, [string, string]> = {
  pending_payment: ["Not started", "bg-neutral-200 text-neutral-800"],
  active: ["Running", "bg-lime text-neutral-900"],
  paused: ["Paused", "bg-amber-100 text-amber-900"],
  completed: ["Completed", "bg-neutral-200 text-neutral-800"],
  expired: ["Expired", "bg-neutral-200 text-neutral-800"],
  cancelled: ["Cancelled", "bg-neutral-200 text-neutral-800"],
  refund_pending: ["Refund on its way", "bg-amber-100 text-amber-900"],
  refunded: ["Refunded", "bg-neutral-200 text-neutral-800"],
};

const deliveries: Record<string, [string, string]> = {
  scheduled: ["To prepare", "bg-neutral-200 text-neutral-800"],
  prepared: ["Prepared", "bg-amber-100 text-amber-900"],
  dispatched: ["Sent out", "bg-sky-100 text-sky-900"],
  delivered: ["Delivered", "bg-green-100 text-green-900"],
  failed: ["Failed", "bg-red-100 text-red-900"],
  skipped: ["Skipped", "bg-neutral-200 text-neutral-800"],
};

export const deliveryReasons: Record<string, string> = {
  customer_unavailable: "Customer was not available",
  late: "Too late",
  wrong_item: "Wrong item",
  spoiled: "Spoiled",
  other: "Other problem",
};

const problems: Record<string, string> = {
  amount_mismatch: "The amount received is not the amount due.",
  offer_used: "The offer no longer applied when the money arrived.",
  paid_twice: "This order was paid twice.",
};

export const problemText = (problem: string) => problems[problem] ?? problem;

/** How the money came in. A name we do not know is shown as it is. */
export const methodText = (method: string, atOutlet: boolean) => {
  const name = { cash: "Cash", upi: "UPI", card: "Card", pretend: "Pretend payment" }[method] ?? method;
  return atOutlet ? `${name} at the outlet` : name;
};

export function Fact({ name, value }: { name: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-neutral-600">{name}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

function Badge({ label }: { label: [string, string] }) {
  return <span className={`rounded-full px-3 py-1 text-sm font-semibold ${label[1]}`}>{label[0]}</span>;
}

export const PaymentBadge = ({ state }: { state: string }) => <Badge label={payments[state] ?? [state, ""]} />;
export const SubscriptionBadge = ({ status }: { status: string }) => (
  <Badge label={subscriptions[status] ?? [status, ""]} />
);

export const DeliveryBadge = ({ status }: { status: string }) => <Badge label={deliveries[status] ?? [status, ""]} />;
export const paymentLabel = (state: string) => payments[state]?.[0] ?? state;
export const subscriptionLabel = (status: string) => subscriptions[status]?.[0] ?? status;
export const deliveryLabel = (status: string) => deliveries[status]?.[0] ?? status;

/** A stored date (YYYY-MM-DD), such as "Tue, 29 Dec 2026". */
export const formatDay = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

/** When the choice of drinks for a week ends, such as "The choice closes 27 Dec 2026, 8:00 pm." */
export const closesText = (closesAt: string, now: Date = new Date()) =>
  `The choice ${new Date(closesAt) > now ? "closes" : "closed"} ${formatTime(closesAt)}.`;

/** A stored moment, in Indian time. */
export const formatTime = (moment: string) =>
  new Date(moment).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
