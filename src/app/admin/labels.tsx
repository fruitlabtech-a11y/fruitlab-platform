// Plain words for what the database stores.

const payments: Record<string, [string, string]> = {
  waiting: ["Waiting for payment", "bg-amber-100 text-amber-900"],
  failed: ["Payment failed, can try again", "bg-red-100 text-red-900"],
  lapsed: ["Order ran out of time", "bg-neutral-200 text-neutral-800"],
  paid: ["Paid", "bg-green-100 text-green-900"],
  being_checked: ["Needs your decision", "bg-orange-200 text-orange-950"],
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

const problems: Record<string, string> = {
  amount_mismatch: "The amount received is not the amount due.",
  offer_used: "The offer no longer applied when the money arrived.",
  paid_twice: "This order was paid twice.",
};

export const problemText = (problem: string) => problems[problem] ?? problem;

function Badge({ label }: { label: [string, string] }) {
  return <span className={`rounded-full px-3 py-1 text-sm font-semibold ${label[1]}`}>{label[0]}</span>;
}

export const PaymentBadge = ({ state }: { state: string }) => <Badge label={payments[state] ?? [state, ""]} />;
export const SubscriptionBadge = ({ status }: { status: string }) => (
  <Badge label={subscriptions[status] ?? [status, ""]} />
);

/** A stored date (YYYY-MM-DD), such as "Tue, 29 Dec 2026". */
export const formatDay = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

/** A stored moment, in Indian time. */
export const formatTime = (moment: string) =>
  new Date(moment).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
