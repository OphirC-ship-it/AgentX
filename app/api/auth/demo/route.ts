import { demoAuthEnabled } from "@/lib/auth-flags";
import { assertSameOrigin, readJsonBody } from "@/lib/http-security";
import { safeReturnTo } from "@/lib/oauth";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { createSessionToken, sessionCookieHeader } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const csrf = assertSameOrigin(request);
  if (csrf) return csrf;
  const limited = rateLimit(`auth:${clientIp(request)}`, 20, 60_000);
  if (!limited.allowed) {
    return Response.json({ error: "Too many requests. Try again shortly." }, { status: 429, headers: { "Retry-After": "60" } });
  }
  if (!demoAuthEnabled()) {
    return Response.json({ error: "Demo Sign-In is disabled." }, { status: 403 });
  }

  let returnTo = "/";
  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const parsed = await readJsonBody<{ returnTo?: string }>(request);
    if (!parsed.ok) return parsed.response;
    returnTo = safeReturnTo(parsed.body.returnTo);
  } else {
    const form = await request.formData().catch(() => null);
    returnTo = safeReturnTo(typeof form?.get("returnTo") === "string" ? String(form.get("returnTo")) : "/");
  }

  try {
    const { upsertUser } = await import("@/lib/account-store");
    await upsertUser({
      id: "demo-user",
      email: "demo@agentx.local",
      name: "Demo User",
      picture: null,
    });
  } catch {
    // Demo sign-in still works if account storage is unavailable.
  }

  return new Response(JSON.stringify({ ok: true, returnTo }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Set-Cookie": sessionCookieHeader(
        createSessionToken({
          email: "demo@agentx.local",
          name: "Demo User",
          picture: null,
          sub: "demo-user",
        }),
      ),
      "Cache-Control": "no-store",
    },
  });
}
