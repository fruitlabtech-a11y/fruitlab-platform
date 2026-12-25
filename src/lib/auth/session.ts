// The database and login clients for pages and actions. SERVER ONLY.

import { createServerClient, type CookieOptionsWithName } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getServerEnv } from "../env";
import { findOwner, findStaff } from "./owner";

/** The login cookie cannot be read by scripts in the browser. */
export function loginCookieOptions(): CookieOptionsWithName {
  return { httpOnly: true, sameSite: "lax", path: "/", secure: getServerEnv().APP_ENV !== "local" };
}

/** Full access to the database. Use only after requireOwner() or requireStaff(). */
export function createAdminClient() {
  const env = getServerEnv();
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Acts as the signed-in person. Used only for logging in and out and for finding out who it is. */
export async function createSessionClient() {
  const store = await cookies(); // first, so that the build never runs these pages without a visitor
  const env = getServerEnv();
  return createServerClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    cookieOptions: loginCookieOptions(),
    cookies: {
      getAll: () => store.getAll(),
      setAll(items) {
        try {
          for (const { name, value, options } of items) store.set(name, value, options);
        } catch {
          // Pages cannot write cookies; src/proxy.ts has already renewed the login.
        }
      },
    },
  });
}

/** Call first in every admin page and action. Anyone else is sent to the login page. */
export const requireOwner = cache(async () => {
  const session = await createSessionClient();
  const db = createAdminClient();
  const actor = await findOwner(session, db);
  if (!actor) redirect("/login");
  return { db, actor };
});

/** Call first in every staff page and action. `outlet` is the only outlet this person may see or change. */
export const requireStaff = cache(async () => {
  const session = await createSessionClient();
  const db = createAdminClient();
  const staff = await findStaff(session, db);
  if (!staff) redirect("/login");
  return { db, staff };
});
