import { NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_MAX_AGE, guestToken, guestUntil, safeEqual, safeNext, sessionToken } from "@/lib/auth";

export async function POST(request: Request) {
  const expected = process.env.DASHBOARD_PASSWORD;
  if (!expected) return NextResponse.json({ error: "Login is not configured on the server." }, { status: 503 });

  const body = await request.json().catch(() => ({}));
  const password = typeof body.password === "string" ? body.password : "";

  // A small fixed delay makes password guessing slow without hurting a real login.
  await new Promise((r) => setTimeout(r, 350));

  const [given, wanted] = await Promise.all([sessionToken(password), sessionToken(expected)]);
  let cookie = wanted;
  let maxAge = SESSION_MAX_AGE;

  if (!safeEqual(given, wanted)) {
    // Not the owner password: try the temporary guest password.
    const guest = process.env.GUEST_PASSWORD;
    const until = guestUntil();
    const isGuest = !!guest && safeEqual(given, await sessionToken(guest));
    if (!isGuest || until === null) {
      return NextResponse.json({ error: "That password isn't right. Check it and try again." }, { status: 401 });
    }
    if (Date.now() >= until) {
      return NextResponse.json({ error: "This guest password has expired." }, { status: 403 });
    }
    cookie = await guestToken(until);
    maxAge = Math.min(SESSION_MAX_AGE, Math.floor((until - Date.now()) / 1000));
  }

  const response = NextResponse.json({ ok: true, next: safeNext(body.next) });
  response.cookies.set(SESSION_COOKIE, cookie, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
  return response;
}
