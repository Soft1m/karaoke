import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "./database.types";
import { getSupabaseEnv } from "./env";

const AUTH_REQUIRED_PREFIXES = ["/me", "/admin"];

/**
 * Refreshes the Supabase session cookie on every request and redirects
 * unauthenticated visitors away from protected areas. Role checks for /admin
 * happen server-side in the admin layout (DB-backed), not here.
 */
export async function updateSession(request: NextRequest) {
  // Admin pages use a plain, data-first look; the live stage (/admin/stage) keeps the player hardware styling.
  const p = request.nextUrl.pathname;
  const plain = (p === "/admin" || p.startsWith("/admin/") || p.startsWith("/design-preview/admin")) && !(p === "/admin/stage" || p.startsWith("/admin/stage/"));
  if (plain) request.headers.set("x-plain-ui", "1");
  else request.headers.delete("x-plain-ui");

  let response = NextResponse.next({ request });
  const { url, key } = getSupabaseEnv();

  const supabase = createServerClient<Database>(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Validates the JWT with Supabase Auth (do not replace with getSession()).
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  if (!user && process.env.NODE_ENV !== "development" && AUTH_REQUIRED_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = `?next=${encodeURIComponent(path)}`;
    return NextResponse.redirect(loginUrl);
  }

  return response;
}
