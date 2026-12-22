import { googleConfigured } from "@/lib/auth-flags";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import {
  createOAuthCookie,
  createOAuthState,
  createPkcePair,
  googleAuthorizeUrl,
  OAUTH_TTL_SECONDS,
  resolveAppOrigin,
  safeReturnTo,
} from "@/lib/oauth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const limited = rateLimit(`auth:${clientIp(request)}`, 20, 60_000);
  if (!limited.allowed) {
    return Response.json({ error: "Too many requests. Try again shortly." }, { status: 429, headers: { "Retry-After": "60" } });
  }
  const url = new URL(request.url);
  const returnTo = safeReturnTo(url.searchParams.get("returnTo") || url.searchParams.get("callbackUrl"));
  if (!googleConfigured()) {
    const signIn = new URL("/sign-in", resolveAppOrigin(request));
    signIn.searchParams.set("error", "google_not_configured");
    signIn.searchParams.set("returnTo", returnTo);
    return Response.redirect(signIn, 302);
  }

  const state = createOAuthState();
  const { codeVerifier, codeChallenge } = createPkcePair();
  const authorize = googleAuthorizeUrl({ request, state, codeChallenge });
  return new Response(null, {
    status: 302,
    headers: {
      Location: authorize,
      "Set-Cookie": createOAuthCookie({
        state,
        returnTo,
        codeVerifier,
        exp: Math.floor(Date.now() / 1000) + OAUTH_TTL_SECONDS,
      }),
      "Cache-Control": "no-store",
    },
  });
}
