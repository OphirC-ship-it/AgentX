import { demoAuthEnabled } from "@/lib/auth-flags";
import { safeReturnTo } from "@/lib/oauth";
import { createSessionToken, sessionCookieHeader } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!demoAuthEnabled()) {
    return Response.json({ error: "Demo Sign-In is disabled." }, { status: 403 });
  }

  let returnTo = "/";
  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const body = (await request.json().catch(() => ({}))) as { returnTo?: string };
    returnTo = safeReturnTo(body.returnTo);
  } else {
    const form = await request.formData().catch(() => null);
    returnTo = safeReturnTo(typeof form?.get("returnTo") === "string" ? String(form.get("returnTo")) : "/");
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
