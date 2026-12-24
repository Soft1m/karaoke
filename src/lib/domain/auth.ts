/** Profiles start with an auto-generated name like "Singer-3FA9C" (see private.handle_new_user). */
export function isDefaultDisplayName(name: string): boolean {
  return /^Singer-[0-9A-F]{5}$/.test(name);
}

/** Only allow same-site relative redirects (prevents open redirects via ?next=). */
export function safeNextPath(next: string | null | undefined, fallback = "/"): string {
  if (!next || typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  // Browsers drop tabs and line breaks inside URLs, so "/<tab>/evil.com" would become "//evil.com".
  if (/[\u0000-\u001f]/.test(next)) return fallback;
  return next;
}
