// Lets the owner add outlet staff, switch them off and on, and set a new password. SERVER ONLY: `db` is
// the admin client. A person's name is kept with their login (app_metadata), which only the server can
// change. Nobody is deleted, so the delivery history keeps showing who did what.
// `actor` is the owner's login id, from the session.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

// The rules for every login, also a customer's (customer-login.ts).
export const loginEmail = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email").max(254));
export const loginPassword = z
  .string()
  .min(10, "The password needs at least 10 characters")
  .max(72, "The password is too long");
const newStaffSchema = z.strictObject({
  fullName: z.string().trim().min(1, "Enter their name").max(100, "The name is too long"),
  email: loginEmail,
  password: loginPassword,
  outletId: z.uuid("Choose an outlet"),
});

/** The login service refused the email or password. The message may be shown. */
export class StaffLoginError extends Error {}

export function loginError(what: string, error: { code?: string; status?: number }) {
  if (error.code === "email_exists") return new StaffLoginError("Someone already has a login with this email");
  if (error.code === "weak_password") return new StaffLoginError("Choose a stronger password");
  // Never pass on the service's own message: it could repeat what was typed.
  return new Error(`${what}: ${error.code ?? error.status ?? "unknown"}`);
}

async function audit(db: SupabaseClient, actor: string, action: string, staffId: string) {
  const { error } = await db
    .from("audit_logs")
    .insert({ actor_auth_user_id: actor, action, entity: "staff_users", entity_id: staffId });
  if (error) throw new Error(`Could not write the audit log: ${error.message}`);
}

/** Creates the login and links it to one outlet. */
export async function addStaff(db: SupabaseClient, actor: string, input: unknown): Promise<void> {
  const staff = newStaffSchema.parse(input);
  const created = await db.auth.admin.createUser({
    email: staff.email,
    password: staff.password,
    email_confirm: true,
    app_metadata: { full_name: staff.fullName },
  });
  if (created.error) throw loginError("Could not create the login", created.error);

  const { data, error } = await db
    .from("staff_users")
    .insert({ auth_user_id: created.data.user.id, role: "outlet_staff", outlet_id: staff.outletId })
    .select("id")
    .single();
  if (error) {
    // The new login can do nothing without a staff row. Remove it, so that the email can be used again.
    await db.auth.admin.deleteUser(created.data.user.id);
    throw new Error(`Could not save the staff member: ${error.message}`);
  }
  await audit(db, actor, "staff_added", z.object({ id: z.string() }).parse(data).id);
}

/** Works from their next tap, because every page and action looks this up. Never touches an owner. */
export async function setStaffActive(db: SupabaseClient, actor: string, input: unknown): Promise<void> {
  const { staffId, active } = z.strictObject({ staffId: z.uuid(), active: z.boolean() }).parse(input);
  const { error } = await db
    .from("staff_users")
    .update({ active })
    .eq("id", staffId)
    .eq("role", "outlet_staff")
    .select("id")
    .single();
  if (error) throw new Error(`Could not change the staff member: ${error.message}`);
  await audit(db, actor, active ? "staff_switched_on" : "staff_switched_off", staffId);
}

export async function setStaffPassword(db: SupabaseClient, actor: string, input: unknown): Promise<void> {
  const change = z.strictObject({ staffId: z.uuid(), password: loginPassword }).parse(input);
  const { data, error } = await db
    .from("staff_users")
    .select("auth_user_id")
    .eq("id", change.staffId)
    .eq("role", "outlet_staff")
    .single();
  if (error) throw new Error(`Could not find the staff member: ${error.message}`);
  const { auth_user_id } = z.object({ auth_user_id: z.string() }).parse(data);
  const updated = await db.auth.admin.updateUserById(auth_user_id, { password: change.password });
  if (updated.error) throw loginError("Could not change the password", updated.error);
  await audit(db, actor, "staff_password_set", change.staffId);
}

const staffRows = z.array(
  z.object({
    id: z.string(),
    auth_user_id: z.string(),
    active: z.boolean(),
    outlets: z.object({ name: z.string() }),
  }),
);

/** All outlet staff, also those who were switched off, by outlet and name. */
export async function listStaff(db: SupabaseClient) {
  const { data, error } = await db
    .from("staff_users")
    .select("id, auth_user_id, active, outlets(name)")
    .eq("role", "outlet_staff");
  if (error) throw new Error(`Could not read the staff list: ${error.message}`);

  const staff = await Promise.all(
    staffRows.parse(data).map(async (row) => {
      const login = await db.auth.admin.getUserById(row.auth_user_id);
      if (login.error) throw loginError("Could not read a login", login.error);
      const { email, app_metadata } = login.data.user;
      return {
        id: row.id,
        actor: row.auth_user_id,
        name: z.string().catch(email ?? "No name").parse(app_metadata.full_name),
        email: email ?? "",
        outlet: row.outlets.name,
        active: row.active,
      };
    }),
  );
  return staff.sort((a, b) => a.outlet.localeCompare(b.outlet) || a.name.localeCompare(b.name));
}
