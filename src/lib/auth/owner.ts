// Decides whether the signed-in person is the owner. SERVER ONLY: `db` is the admin client.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

const staffRow = z.object({ role: z.string(), active: z.boolean() }).nullable();

/**
 * Returns the owner's login id, or null for everyone else. `session` is the client that holds the login
 * cookie; getUser() asks the login service, so an edited or cancelled cookie does not count.
 */
export async function findOwner(session: SupabaseClient, db: SupabaseClient): Promise<string | null> {
  const { data } = await session.auth.getUser();
  if (!data.user) return null;

  const result = await db.from("staff_users").select("role, active").eq("auth_user_id", data.user.id).maybeSingle();
  if (result.error) throw new Error(`Could not read the staff list: ${result.error.message}`);
  const staff = staffRow.parse(result.data);
  return staff?.active && staff.role === "owner" ? data.user.id : null;
}
