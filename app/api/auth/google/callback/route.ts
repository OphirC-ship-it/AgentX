import { googleConfigured } from "@/lib/auth-flags";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import {
  clearOAuthCookie,
  exchangeGoogleCode,
  readOAuthState,
  resolveAppOrigin,
  safeReturnTo,
  verifyOAuthState,
} from "@/lib/oauth";
import { createSessionToken, sessionCookieHeader } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const limited = rateLimit(`auth:${clientIp(request)}`, 20, 60_000);
  if (!limited.allowed) {
    return Response.json({ error: "Too many requests. Try again shortly." }, { status: 429, headers: { "Retry-After": "60" } });
  }
  const url = new URL(request.url);
  const origin = resolveAppOrigin(request);
  const saved = readOAuthState(request);
  const returnTo = safeReturnTo(saved?.returnTo);
  const fail = (error: string) => {
    const signIn = new URL("/sign-in", origin);
    signIn.searchParams.set("error", error);
    signIn.searchParams.set("returnTo", returnTo);
    return new Response(null, {
      status: 302,
      headers: {
        Location: signIn.toString(),
        "Set-Cookie": clearOAuthCookie(),
        "Cache-Control": "no-store",
      },
    });
  };

  if (!googleConfigured()) return fail("google_not_configured");
  if (url.searchParams.get("error")) return fail("google_denied");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !verifyOAuthState(saved, state) || !saved) return fail("invalid_state");

  try {
    const profile = await exchangeGoogleCode({
      request,
      code,
      codeVerifier: saved.codeVerifier,
    });
    const headers = new Headers({
      Location: new URL(returnTo, origin).toString(),
      "Cache-Control": "no-store",
    });
    headers.append("Set-Cookie", sessionCookieHeader(createSessionToken(profile)));
    headers.append("Set-Cookie", clearOAuthCookie());
    try {
      const { upsertUser } = await import("@/lib/account-store");
      await upsertUser({
        id: profile.sub,
        email: profile.email,
        name: profile.name,
        picture: profile.picture,
      });
    } catch {
      // Account persistence is best-effort at sign-in; the session cookie still works.
    }
    return new Response(null, { status: 302, headers });
  } catch {
    return fail("google_failed");
  }
}
