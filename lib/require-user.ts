import { jsonError } from "@/lib/http-security";
import { getSessionFromRequest, type SessionUser } from "@/lib/session-cookie";

export function requireUser(request: Request): SessionUser | Response {
  const session = getSessionFromRequest(request);
  if (!session) return jsonError("Sign in to open your sites.", 401);
  return session;
}

export function isUser(value: SessionUser | Response): value is SessionUser {
  return !(value instanceof Response);
}
