import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/domain/auth";

/**
 * Handles email links (fallback for when the Supabase email template sends a
 * link instead of / in addition to the 6-digit code). Supports both the
 * token_hash flow and the PKCE ?code= flow.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const next = safeNextPath(searchParams.get("next"));
  const supabase = await createClient();

  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");

  let ok = false;
  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    ok = !error;
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    ok = !error;
  }

  // On failure the login page explains it and keeps the original destination for the next try.
  return NextResponse.redirect(new URL(ok ? next : `/login?error=link&next=${encodeURIComponent(next)}`, origin));
}
