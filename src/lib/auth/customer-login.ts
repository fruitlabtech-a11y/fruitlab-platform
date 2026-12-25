// Lets the owner give a customer a login with an email and password (prototype only; later a code sent to
// their phone). SERVER ONLY: `db` is the admin client. `actor` is the owner's login id, from the session.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { StaffLoginError, loginEmail, loginError, loginPassword } from "./staff";

const loginSchema = z.strictObject({ customerId: z.uuid(), email: loginEmail, password: loginPassword });
const passwordSchema = z.strictObject({ customerId: z.uuid(), password: loginPassword });
const linkRow = z.object({ auth_user_id: z.string().nullable(), status: z.string() });

async function readLink(db: SupabaseClient, customerId: string) {
  const { data, error } = await db.from("customers").select("auth_user_id, status").eq("id", customerId).single();
  if (error) throw new Error(`Could not read the customer: ${error.message}`);
  return linkRow.parse(data);
}

async function audit(db: SupabaseClient, actor: string, action: string, customerId: string) {
  const { error } = await db
    .from("audit_logs")
    .insert({ actor_auth_user_id: actor, action, entity: "customers", entity_id: customerId });
  if (error) throw new Error(`Could not write the audit log: ${error.message}`);
}

/** Creates the login and links it to this one customer. A customer has at most one login. */
export async function addCustomerLogin(db: SupabaseClient, actor: string, input: unknown): Promise<void> {
  const { customerId, email, password } = loginSchema.parse(input);
  const customer = await readLink(db, customerId);
  if (customer.auth_user_id) throw new StaffLoginError("This customer already has a login");
  if (customer.status !== "active") throw new StaffLoginError("Only an active customer can have a login");

  const created = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw loginError("Could not create the login", created.error);
  const { error } = await db
    .from("customers")
    .update({ auth_user_id: created.data.user.id })
    .eq("id", customerId)
    .is("auth_user_id", null) // someone else may have added one just now
    .select("id")
    .single();
  if (error) {
    // A login without a customer can do nothing. Remove it, so that the email can be used again.
    await db.auth.admin.deleteUser(created.data.user.id);
    throw new Error(`Could not save the login: ${error.message}`);
  }
  await audit(db, actor, "customer_login_added", customerId);
}

export async function setCustomerPassword(db: SupabaseClient, actor: string, input: unknown): Promise<void> {
  const { customerId, password } = passwordSchema.parse(input);
  const { auth_user_id } = await readLink(db, customerId);
  if (!auth_user_id) throw new StaffLoginError("This customer has no login yet");
  const updated = await db.auth.admin.updateUserById(auth_user_id, { password });
  if (updated.error) throw loginError("Could not change the password", updated.error);
  await audit(db, actor, "customer_password_set", customerId);
}

/** The email the customer logs in with, or null when they have no login. */
export async function getCustomerLogin(db: SupabaseClient, customerId: string): Promise<string | null> {
  const { auth_user_id } = await readLink(db, customerId);
  if (!auth_user_id) return null;
  const login = await db.auth.admin.getUserById(auth_user_id);
  if (login.error) throw loginError("Could not read a login", login.error);
  return login.data.user.email ?? "a login without an email";
}
