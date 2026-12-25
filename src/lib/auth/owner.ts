// Finds out who the signed-in person is: the owner, outlet staff, a customer, or nobody we know. SERVER ONLY: `db` is the
// admin client. `session` is the client that holds the login cookie; getUser() asks the login service, so
// an edited or cancelled cookie does not count.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

const staffRow = z
  .object({
    role: z.string(),
    active: z.boolean(),
    outlets: z.object({ id: z.string(), name: z.string() }).nullish(),
  })
  .nullable();

async function findActive(session: SupabaseClient, db: SupabaseClient) {
  const { data } = await session.auth.getUser();
  if (!data.user) return null;

  const result = await db
    .from("staff_users")
    .select("role, active, outlets(id, name)")
    .eq("auth_user_id", data.user.id)
    .maybeSingle();
  if (result.error) throw new Error(`Could not read the staff list: ${result.error.message}`);
  const staff = staffRow.parse(result.data);
  return staff?.active ? { actor: data.user.id, role: staff.role, outlet: staff.outlets ?? null } : null;
}

/** Returns the owner's login id, or null for everyone else. */
export async function findOwner(session: SupabaseClient, db: SupabaseClient): Promise<string | null> {
  const person = await findActive(session, db);
  return person?.role === "owner" ? person.actor : null;
}

/** Returns the login id and the one outlet of an outlet staff member, or null for everyone else. */
export async function findStaff(session: SupabaseClient, db: SupabaseClient) {
  const person = await findActive(session, db);
  if (person?.role !== "outlet_staff" || !person.outlet) return null;
  return { actor: person.actor, outlet: person.outlet };
}

const customerRow = z.object({ id: z.string(), full_name: z.string(), status: z.string() }).nullable();

/** Returns the customer this login belongs to, or null for everyone else. Reads with the person's own login. */
export async function findCustomer(session: SupabaseClient) {
  const { data } = await session.auth.getUser();
  if (!data.user) return null;
  const result = await session
    .from("customers")
    .select("id, full_name, status")
    .eq("auth_user_id", data.user.id)
    .maybeSingle();
  if (result.error) throw new Error(`Could not read the customer: ${result.error.message}`);
  const customer = customerRow.parse(result.data);
  return customer?.status === "active" ? { id: customer.id, name: customer.full_name } : null;
}
