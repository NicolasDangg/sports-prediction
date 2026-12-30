// One shared password (DASHBOARD_PASSWORD env var) guards the whole site.
// After login the browser holds a cookie containing a SHA-256 of the password, so the
// password itself is never stored client-side, and changing it signs everyone out.
export const SESSION_COOKIE = "sp_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

async function sha256Hex(text: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sessionToken(password: string): Promise<string> {
  return sha256Hex(`sports-prediction:v1:${password}`);
}

// Temporary guest access: a second password (GUEST_PASSWORD) that only works until GUEST_UNTIL
// (an ISO date-time, e.g. 2027-01-06T23:59:59+07:00). Remove either env var to switch guests off.
// The guest cookie is "g.<expiry ms>.<hash>"; the hash also covers DASHBOARD_PASSWORD, so knowing
// the guest password isn't enough to forge a longer-lived cookie.
export const GUEST_PREFIX = "g.";

/** When guest access ends (ms since epoch), or null if it isn't configured. */
export function guestUntil(): number | null {
  const until = Date.parse(process.env.GUEST_UNTIL ?? "");
  return process.env.GUEST_PASSWORD && Number.isFinite(until) ? until : null;
}

export async function guestToken(expires: number): Promise<string> {
  const hash = await sha256Hex(
    `sports-prediction:guest:v1:${expires}:${process.env.GUEST_PASSWORD}:${process.env.DASHBOARD_PASSWORD}`,
  );
  return `${GUEST_PREFIX}${expires}.${hash}`;
}

/** A guest cookie is valid while guest access is still configured and before its expiry. */
export async function validGuest(cookie: string): Promise<boolean> {
  if (!cookie.startsWith(GUEST_PREFIX)) return false;
  const until = guestUntil();
  const expires = Number(cookie.slice(GUEST_PREFIX.length).split(".")[0]);
  if (until === null || !Number.isFinite(expires) || expires > until || Date.now() >= expires) return false;
  return safeEqual(cookie, await guestToken(expires));
}

/** Constant-time string comparison, so response timing leaks nothing about the secret. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Only allow redirects back to our own pages (never to another site). */
export function safeNext(next: unknown): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}
