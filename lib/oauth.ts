import { createHash, randomBytes } from "node:crypto";
import { googleClientId, googleClientSecret } from "@/lib/auth-flags";
import { clearCookie, readCookie, safeEqual, serializeCookie, signPayload, verifyPayload } from "@/lib/signed-token";

export const OAUTH_COOKIE = "agentx_oauth";
export const OAUTH_TTL_SECONDS = 60 * 10;
export const GOOGLE_CALLBACK_PATH = "/api/auth/google/callback";

export type OAuthState = {
  state: string;
  returnTo: string;
  codeVerifier: string;
  exp: number;
};

export function createOAuthState(): string {
  return randomBytes(32).toString("base64url");
}

export function createPkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
  return { codeVerifier, codeChallenge };
}

export function safeReturnTo(value: string | null | undefined, fallback = "/"): string {
  if (!value) return fallback;
  let decoded = value.trim();
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    return fallback;
  }
  if (!decoded.startsWith("/")) return fallback;
  if (decoded.startsWith("//") || decoded.startsWith("/\\")) return fallback;
  if (decoded.includes("\\") || decoded.includes("://") || decoded.includes("\n") || decoded.includes("\r")) {
    return fallback;
  }
  try {
    const url = new URL(decoded, "https://agentx.invalid");
    if (url.origin !== "https://agentx.invalid") return fallback;
    if (!url.pathname.startsWith("/") || url.pathname.startsWith("//")) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

export function resolveAppOrigin(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    const url = new URL(configured);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error("NEXT_PUBLIC_APP_URL must be an http or https URL.");
    }
    return url.origin;
  }

  const forwardedProto = firstHeader(request.headers.get("x-forwarded-proto"));
  const forwardedHost = firstHeader(request.headers.get("x-forwarded-host"));
  if (forwardedProto && forwardedHost && isSafeProto(forwardedProto) && isSafeHost(forwardedHost)) {
    return `${forwardedProto}://${forwardedHost}`;
  }

  const requestUrl = new URL(request.url);
  const host = firstHeader(request.headers.get("host")) || requestUrl.host;
  const proto = forwardedProto && isSafeProto(forwardedProto) ? forwardedProto : requestUrl.protocol.replace(":", "");
  if (!isSafeProto(proto) || !isSafeHost(host)) {
    return requestUrl.origin;
  }
  return `${proto}://${host}`;
}

export function googleRedirectUri(request: Request): string {
  return `${resolveAppOrigin(request)}${GOOGLE_CALLBACK_PATH}`;
}

export function createOAuthCookie(state: OAuthState): string {
  return serializeCookie(OAUTH_COOKIE, signPayload(state), { maxAge: OAUTH_TTL_SECONDS });
}

export function clearOAuthCookie(): string {
  return clearCookie(OAUTH_COOKIE);
}

export function readOAuthState(request: Request, now = Math.floor(Date.now() / 1000)): OAuthState | null {
  const parsed = verifyPayload<OAuthState>(readCookie(request.headers.get("cookie"), OAUTH_COOKIE));
  if (!parsed?.state || !parsed.codeVerifier || !parsed.exp) return null;
  if (parsed.exp <= now) return null;
  return {
    state: parsed.state,
    returnTo: safeReturnTo(parsed.returnTo),
    codeVerifier: parsed.codeVerifier,
    exp: parsed.exp,
  };
}

export function verifyOAuthState(saved: OAuthState | null, incoming: string | null | undefined): boolean {
  if (!saved || !incoming) return false;
  return safeEqual(saved.state, incoming);
}

export function googleAuthorizeUrl(input: {
  request: Request;
  state: string;
  codeChallenge: string;
}): string {
  const clientId = googleClientId();
  if (!clientId) throw new Error("Google OAuth is not configured.");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", googleRedirectUri(input.request));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", input.state);
  url.searchParams.set("code_challenge", input.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("access_type", "online");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

export async function exchangeGoogleCode(input: {
  request: Request;
  code: string;
  codeVerifier: string;
}): Promise<{ email: string; name: string; picture: string | null; sub: string }> {
  const clientId = googleClientId();
  const clientSecret = googleClientSecret();
  if (!clientId || !clientSecret) {
    throw new Error("Google OAuth is not configured.");
  }

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: input.code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: googleRedirectUri(input.request),
      grant_type: "authorization_code",
      code_verifier: input.codeVerifier,
    }),
  });
  if (!tokenResponse.ok) {
    throw new Error("Google token exchange failed.");
  }
  const tokens = (await tokenResponse.json()) as { access_token?: string };
  if (!tokens.access_token) throw new Error("Google token exchange failed.");

  const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  if (!profileResponse.ok) {
    throw new Error("Google profile lookup failed.");
  }
  const profile = (await profileResponse.json()) as {
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  };
  if (!profile.sub || !profile.email || profile.email_verified === false) {
    throw new Error("Google account email is missing or unverified.");
  }
  return {
    email: profile.email,
    name: profile.name || profile.email,
    picture: profile.picture || null,
    sub: profile.sub,
  };
}

function firstHeader(value: string | null): string | null {
  const first = value?.split(",")[0]?.trim();
  return first || null;
}

function isSafeProto(value: string): value is "http" | "https" {
  return value === "http" || value === "https";
}

function isSafeHost(value: string): boolean {
  return /^[A-Za-z0-9.-]+(?::\d{1,5})?$/.test(value) || /^\[[0-9a-fA-F:.]+\](?::\d{1,5})?$/.test(value);
}
