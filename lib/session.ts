import { cookies } from "next/headers";
import { readSessionToken, SESSION_COOKIE, type SessionUser } from "@/lib/session-cookie";

export {
  clearSessionCookieHeader,
  createSessionToken,
  getSessionFromRequest,
  readSessionToken,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  sessionCookieHeader,
  type SessionUser,
} from "@/lib/session-cookie";

export async function getSession(): Promise<SessionUser | null> {
  const store = await cookies();
  return readSessionToken(store.get(SESSION_COOKIE)?.value);
}
