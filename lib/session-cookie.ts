import { clearCookie, readCookie, serializeCookie, signPayload, verifyPayload } from "@/lib/signed-token";

export const SESSION_COOKIE = "agentx_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export type SessionUser = {
  email: string;
  name: string;
  picture: string | null;
  sub: string;
  exp: number;
};

export function createSessionToken(
  user: Omit<SessionUser, "exp"> & { exp?: number },
  now = Math.floor(Date.now() / 1000),
): string {
  const session: SessionUser = {
    email: user.email,
    name: user.name,
    picture: user.picture,
    sub: user.sub,
    exp: user.exp ?? now + SESSION_TTL_SECONDS,
  };
  return signPayload(session);
}

export function readSessionToken(token: string | null | undefined, now = Math.floor(Date.now() / 1000)): SessionUser | null {
  const session = verifyPayload<SessionUser>(token);
  if (!session?.email || !session.sub || !session.exp) return null;
  if (session.exp <= now) return null;
  return {
    email: session.email,
    name: session.name || session.email,
    picture: session.picture ?? null,
    sub: session.sub,
    exp: session.exp,
  };
}

export function getSessionFromRequest(request: Request): SessionUser | null {
  return readSessionToken(readCookie(request.headers.get("cookie"), SESSION_COOKIE));
}

export function sessionCookieHeader(token: string): string {
  return serializeCookie(SESSION_COOKIE, token, { maxAge: SESSION_TTL_SECONDS });
}

export function clearSessionCookieHeader(): string {
  return clearCookie(SESSION_COOKIE);
}
