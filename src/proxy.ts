// Renews the login cookie before an owner, staff or customer page loads, and sends people without a login to the login page.
// This is only a first filter: each page and action checks who it is itself (requireOwner, requireStaff or requireCustomer).

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { loginCookieOptions } from "./lib/auth/session";
import { getServerEnv } from "./lib/env";

export async function proxy(request: NextRequest) {
  const env = getServerEnv();
  let response = NextResponse.next({ request });
  const session = createServerClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    cookieOptions: loginCookieOptions(),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(items, headers) {
        for (const { name, value } of items) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of items) response.cookies.set(name, value, options);
        for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
      },
    },
  });

  const { data } = await session.auth.getClaims();
  return data ? response : NextResponse.redirect(new URL("/login", request.url));
}

export const config = { matcher: ["/admin", "/admin/:path*", "/staff", "/staff/:path*", "/my", "/my/:path*"] };
