// Adds a customer for the owner. SERVER ONLY: `db` is the admin client.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

/** One format for every way of typing an Indian mobile: +919876543210. Null if it is not one. */
export function normaliseMobile(text: string): string | null {
  const match = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(text.replace(/[\s()-]/g, ""));
  return match ? `+91${match[1]}` : null;
}

const customerSchema = z.strictObject({
  fullName: z.string().trim().min(1, "Enter the customer's name").max(100, "The name is too long"),
  mobile: z.string().transform((text, ctx) => {
    const mobile = normaliseMobile(text);
    if (!mobile) ctx.addIssue({ code: "custom", message: "Enter a 10-digit Indian mobile number" });
    return mobile ?? z.NEVER;
  }),
  outletId: z.uuid("Choose an outlet"),
});

export class MobileInUseError extends Error {
  constructor() {
    super("A customer with this mobile number already exists");
  }
}

/** Returns the new customer's id. `actor` is the owner's login id, from the session. */
export async function createCustomer(db: SupabaseClient, actor: string, input: unknown): Promise<string> {
  const customer = customerSchema.parse(input);
  const { data, error } = await db
    .from("customers")
    .insert({
      full_name: customer.fullName,
      mobile: customer.mobile,
      outlet_id: customer.outletId,
      source: "admin",
    })
    .select("id")
    .single();
  if (error?.code === "23505") throw new MobileInUseError();
  if (error) throw new Error(`Could not save the customer: ${error.message}`);
  const { id } = z.object({ id: z.string() }).parse(data);

  // No personal data in the audit log.
  const audit = await db
    .from("audit_logs")
    .insert({ actor_auth_user_id: actor, action: "customer_created", entity: "customers", entity_id: id });
  if (audit.error) throw new Error(`Could not write the audit log: ${audit.error.message}`);
  return id;
}
