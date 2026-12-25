// The four files the owner can download, and their totals. SERVER ONLY: `db` is the admin client.
// The page and the file use the same rows, so their totals cannot differ. Mobile numbers and addresses
// are only in the customers file.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { openProblem, paymentRow, upiReference } from "@/lib/admin/queries";
import type { Cell } from "@/lib/csv";
import { deliveredServings, ledgerRows, servingsLeft } from "@/lib/ledger/store";
import { formatPaise } from "@/lib/money";
import { paymentState } from "@/lib/payments/payments";
import { indianDate } from "@/lib/pricing/price";
import { deliveryLabel, deliveryReasons, methodText, paymentLabel, problemText, subscriptionLabel } from "../labels";

const day = z.iso.date("Choose both dates");

/** What the page's form sends. Without dates: this month so far. */
export function parseFilter(query: Record<string, unknown>, at: Date = new Date()) {
  const today = indianDate(at);
  return z
    .object({
      outlet: z.union([z.literal("").transform(() => null), z.uuid()], "Choose an outlet").default(null),
      from: day.default(`${today.slice(0, 7)}-01`),
      to: day.default(today),
    })
    .refine((filter) => filter.from <= filter.to, "The first day cannot be after the last day")
    .safeParse(query);
}
export type Filter = NonNullable<ReturnType<typeof parseFilter>["data"]>;

const PAGE = 1000;

/**
 * Every row, however many. The database answers with a limited number of rows at a time, so this asks
 * again from the last one until nothing is left. Any error stops the whole file.
 */
async function readAll<T extends { id: string }>(
  db: SupabaseClient,
  table: string,
  columns: string,
  shape: z.ZodType<T>,
  filter: Filter,
  dayColumn?: string,
): Promise<T[]> {
  const rows: T[] = [];
  for (let after = "00000000-0000-0000-0000-000000000000"; ; ) {
    let query = db.from(table).select(columns).gt("id", after).order("id").limit(PAGE);
    if (filter.outlet) query = query.eq("outlet_id", filter.outlet);
    if (dayColumn) query = query.gte(dayColumn, filter.from).lte(dayColumn, filter.to);
    const { data, error } = await query;
    if (error) throw new Error(`Could not read the ${table}: ${error.message}`);
    const page = z.array(shape).parse(data);
    const last = page.at(-1);
    if (!last) return rows;
    rows.push(...page);
    after = last.id;
  }
}

const id = z.string();
const text = z.string().nullable();
const named = z.object({ name: z.string() });
const person = z.object({ full_name: z.string() });

const customerRow = z.object({
  id,
  full_name: z.string(),
  mobile: z.string(),
  status: z.string(),
  address_line: text,
  area: text,
  landmark: text,
  pincode: text,
  registered_at: z.string(),
  outlets: named.nullable(),
});
const subscriptionRow = z.object({
  id,
  status: z.string(),
  total_servings: z.int(),
  list_price_paise: z.int(),
  discount_paise: z.int(),
  price_paid_paise: z.int(),
  start_date: z.string(),
  customers: person,
  outlets: named,
  plans: named,
  subscription_ledger: ledgerRows,
});
const deliveryRow = z.object({
  id,
  scheduled_date: z.string(),
  status: z.string(),
  reason_code: text,
  status_reason: text,
  menu_items: named.nullable(),
  outlets: named,
  subscriptions: z.object({ customers: person, plans: named }),
});
const paymentFileRow = paymentRow.extend({
  id,
  amount_paise: z.int(),
  amount_received_paise: z.int().nullable(),
  method: text,
  gateway_payment_id: text,
  taken_at_outlet: z.boolean(),
  created_at: z.string(),
  customers: person,
  outlets: named,
  subscriptions: z.object({ plans: named }),
  refunds: z.object({ status: z.enum(["requested", "done"]), amount_paise: z.int() }).nullable(),
});

const rupees = (paise: number | null) => (paise === null ? null : paise / 100);
const sum = (numbers: (number | null)[]) => numbers.reduce<number>((total, n) => total + (n ?? 0), 0);
const byText = (key: (row: Cell[]) => string) => (a: Cell[], b: Cell[]) => key(a).localeCompare(key(b));

type File = { header: string[]; rows: Cell[][]; totals: [string, string][] };

async function customers(db: SupabaseClient, filter: Filter): Promise<File> {
  const all = await readAll(
    db,
    "customers",
    "id, full_name, mobile, status, address_line, area, landmark, pincode, registered_at, outlets(name)",
    customerRow,
    filter,
  );
  return {
    header: ["Name", "Mobile", "Outlet", "Status", "Address", "Area", "Landmark", "Pincode", "Date added"],
    rows: all
      .map((c) => [
        c.full_name,
        c.mobile.replace(/^\+91/, ""), // Excel would turn +91… into a formula
        c.outlets?.name ?? "No outlet",
        c.status,
        c.address_line,
        c.area,
        c.landmark,
        c.pincode,
        indianDate(new Date(c.registered_at)),
      ])
      .sort(byText((row) => `${row[0]} ${row[1]}`)),
    totals: [["Customers", String(all.length)]],
  };
}

async function subscriptions(db: SupabaseClient, filter: Filter): Promise<File> {
  const read = await readAll(
    db,
    "subscriptions",
    "id, status, total_servings, list_price_paise, discount_paise, price_paid_paise, start_date, " +
      "customers(full_name), outlets(name), plans(name), subscription_ledger(entry_type, quantity)",
    subscriptionRow,
    filter,
  );
  const all = read.map((s) => ({
    ...s,
    left: servingsLeft(s.subscription_ledger),
    delivered: deliveredServings(s.subscription_ledger),
  }));
  return {
    header: [
      "Customer",
      "Outlet",
      "Plan",
      "Status",
      "Start date",
      "Servings in plan",
      "Servings delivered",
      "Servings left",
      "Full price (Rs)",
      "Discount (Rs)",
      "Price (Rs)",
    ],
    rows: all
      .map((s) => [
        s.customers.full_name,
        s.outlets.name,
        s.plans.name,
        subscriptionLabel(s.status),
        s.start_date,
        s.total_servings,
        s.delivered,
        s.left,
        rupees(s.list_price_paise),
        rupees(s.discount_paise),
        rupees(s.price_paid_paise),
      ])
      .sort(byText((row) => `${row[0]} ${row[4]}`)),
    totals: [
      ["Subscriptions", String(all.length)],
      ["Running", String(all.filter((s) => s.status === "active").length)],
      ["Servings delivered", String(sum(all.map((s) => s.delivered)))],
      ["Servings left", String(sum(all.map((s) => s.left)))],
    ],
  };
}

async function deliveries(db: SupabaseClient, filter: Filter): Promise<File> {
  const all = await readAll(
    db,
    "deliveries",
    "id, scheduled_date, status, reason_code, status_reason, menu_items(name), outlets(name), " +
      "subscriptions!subscription_id(customers(full_name), plans(name))",
    deliveryRow,
    filter,
    "scheduled_date",
  );
  const count = (status: string) => String(all.filter((d) => d.status === status).length);
  return {
    header: ["Day", "Outlet", "Customer", "Plan", "Drink", "Status", "Reason", "Note"],
    rows: all
      .map((d) => [
        d.scheduled_date,
        d.outlets.name,
        d.subscriptions.customers.full_name,
        d.subscriptions.plans.name,
        d.menu_items?.name ?? null,
        deliveryLabel(d.status),
        d.reason_code && (deliveryReasons[d.reason_code] ?? d.reason_code),
        d.status_reason,
      ])
      .sort(byText((row) => `${row[0]} ${row[1]} ${row[2]}`)),
    totals: [
      ["Deliveries", String(all.length)],
      ["Delivered", count("delivered")],
      ["Failed", count("failed")],
      ["Skipped", count("skipped")],
    ],
  };
}

async function payments(db: SupabaseClient, filter: Filter, at: Date): Promise<File> {
  const read = await readAll(
    db,
    "payments",
    "id, amount_paise, amount_received_paise, method, gateway_payment_id, taken_at_outlet, status, problem, expires_at, paid_at, created_at, " +
      "customers(full_name), outlets(name), subscriptions(plans(name)), refunds(status, amount_paise)",
    paymentFileRow,
    filter,
  );
  // The same day as on the Payments screen: when it was paid, or ordered if it was not paid.
  const all = read
    .map((p) => ({ ...p, day: indianDate(new Date(p.paid_at ?? p.created_at)) }))
    .filter((p) => p.day >= filter.from && p.day <= filter.to);
  return {
    header: [
      "Date",
      "Customer",
      "Outlet",
      "Plan",
      "Amount due (Rs)",
      "Amount received (Rs)",
      "Method",
      "UPI reference",
      "Status",
      "Refund (Rs)",
      "Needs attention",
    ],
    rows: all
      .map((p) => {
        const problem = openProblem(p);
        const upi = upiReference(p);
        return [
          p.day,
          p.customers.full_name,
          p.outlets.name,
          p.subscriptions.plans.name,
          rupees(p.amount_paise),
          rupees(p.amount_received_paise),
          p.method && methodText(p.method, p.taken_at_outlet),
          upi && `UPI ${upi}`, // as a bare number, Excel would show 4.1E+11 and drop a first 0
          paymentLabel(paymentState(p, at)),
          rupees(p.refunds?.amount_paise ?? null),
          problem && problemText(problem),
        ];
      })
      .sort(byText((row) => `${row[0]} ${row[1]}`)),
    totals: [
      ["Orders", String(all.length)],
      ["Received", formatPaise(sum(all.map((p) => p.amount_received_paise)))],
      ["Refunds, also those on their way", formatPaise(sum(all.map((p) => p.refunds?.amount_paise ?? null)))],
    ],
  };
}

export const FILES = {
  customers: { title: "Customers", about: "Every customer, with mobile number and address.", read: customers },
  subscriptions: { title: "Subscriptions", about: "Every subscription, with servings left today.", read: subscriptions },
  deliveries: { title: "Deliveries", about: "One row for each delivery between the two dates.", read: deliveries },
  payments: { title: "Payments", about: "One row for each order between the two dates, also unpaid ones.", read: payments },
};
export type FileName = keyof typeof FILES;
export const isFileName = (name: string): name is FileName => Object.hasOwn(FILES, name);

export const readFile = (db: SupabaseClient, name: FileName, filter: Filter, at: Date = new Date()) =>
  FILES[name].read(db, filter, at);

/** Notes who took which file. No customer details. */
export async function recordDownload(db: SupabaseClient, actor: string, name: FileName, filter: Filter, rows: number) {
  const { error } = await db.from("audit_logs").insert({
    actor_auth_user_id: actor,
    action: "file_downloaded",
    entity: name,
    after_data: { ...filter, rows },
  });
  if (error) throw new Error(`Could not write the audit log: ${error.message}`);
}
