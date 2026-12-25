"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { findCustomer, findOwner, findStaff } from "@/lib/auth/owner";
import { createAdminClient, createSessionClient } from "@/lib/auth/session";
import type { FormState } from "../form";

const loginSchema = z.object({ email: z.email().max(254), password: z.string().min(1).max(200) });

export async function login(_state: FormState, data: FormData): Promise<FormState> {
  const input = loginSchema.safeParse({ email: data.get("email"), password: data.get("password") });
  if (!input.success) return { message: "Enter your email and password" };

  const session = await createSessionClient();
  const { error } = await session.auth.signInWithPassword(input.data);
  if (error) {
    // The same answer for a wrong email and a wrong password, so nobody can find out who has a login.
    if (error.status === 400) return { message: "The email or password is not right" };
    // Never log error.message here: it can contain the key.
    const cause =
      error.status !== 0
        ? (error.code ?? error.status)
        : error.message === "fetch failed"
          ? "no answer from the address in SUPABASE_URL"
          : "no usable answer; check SUPABASE_URL and SUPABASE_ANON_KEY";
    console.error("Login failed:", cause);
    return { message: "Login is not working right now. Wait a minute and try again." };
  }
  const db = createAdminClient();
  if (await findOwner(session, db)) redirect("/admin/customers");
  if (await findStaff(session, db)) redirect("/staff");
  if (await findCustomer(session)) redirect("/my");
  await session.auth.signOut({ scope: "local" });
  return { message: "This login has no access. Ask the owner." };
}

export async function logout(): Promise<void> {
  const session = await createSessionClient();
  await session.auth.signOut({ scope: "local" });
  redirect("/login");
}
